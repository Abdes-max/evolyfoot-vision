"""API de l'application, et ses pages web.

Sans code d'installation, il n'y a pas de comptes : le serveur ne doit alors écouter que sur la machine locale
(vérifié dans cli.py). Avec, le code sert une seule fois, à créer le premier compte, qui est administrateur.
"""

import asyncio
import hmac
import io
import logging
import random
import secrets
import shutil
import uuid
import wave
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from importlib.resources import files
from pathlib import Path
from typing import Annotated, Literal

import av
import cv2
import numpy as np
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import AfterValidator, BaseModel, Field, StringConstraints

from .advice import CATEGORIES, MEASURES, advise, blocking_alerts, build_request, compare, confidence
from .audio import make_beep
from .auth import (
    CONFIRMATION,
    MIN_LENGTH,
    RESET,
    SESSION_DAYS,
    Attempts,
    Guard,
    check_password,
    cookie_name,
    hash_password,
    new_link,
    new_session,
    temporary_password,
    token_hash,
)
from .backup import LATE_DAYS, is_due, last_backup, make_backup, prune
from .endurance import MOST, rate_endurance
from .evolyfoot import CATEGORY, UnknownCode, Unreachable, fetch_team
from .exercises import BY_CATEGORY, CONE_COUNTS, EXERCISES, FILMED, read_result
from .jobs import MEASURE, RENDER, Jobs
from .langue import chosen, translate, translate_advice
from .mailer import Mailer
from .render import write_annotated
from .scores import measured, profile
from .sprint import ConesNotFound
from .store import Store
from .video import VideoError, read_frames

# Le bip sonne près du téléphone, à 14 m de la ligne et face au plot 7,5 m : le son met 46 ms à atteindre le départ.
BEEP_DISTANCE_M = 15.9
MAX_BYTES, MAX_SECONDS = 500 * 1024 * 1024, 60
LONG_SECONDS = {"sprints": 180}  # six sprints et leurs repos
FREE_BYTES = 10 * 1024**3  # disque partagé avec les autres sites du serveur : jamais rempli par des vidéos
CLEANING_S = 3600
BACKUP_CHECK_S = 300
SIGN_UPS_PER_DAY = 30  # si le code d'invitation circule trop
PHOTO_MAX_BYTES, PHOTO_SIDE = 15 * 1024 * 1024, 256
LOCAL = {"id": "", "email": None, "admin": 0}  # usage local, sans compte
log = logging.getLogger(__name__)


def _coach(request: Request) -> dict:
    return getattr(request.state, "educateur", LOCAL)


def _admin(request: Request) -> dict:
    coach = _coach(request)
    return coach if coach["admin"] else _refuse(403, "Réservé à l'administrateur.")


Coach = Annotated[dict, Depends(_coach)]


def _language(request: Request) -> str:
    return chosen(request.headers.get("accept-language"))


Language = Annotated[str, Depends(_language)]
Admin = Annotated[dict, Depends(_admin)]
Email = Annotated[str, StringConstraints(strip_whitespace=True, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"),
                  AfterValidator(str.lower)]
Password = Annotated[str, StringConstraints(max_length=200)]
NewPassword = Annotated[str, StringConstraints(min_length=MIN_LENGTH, max_length=200)]
Share = Annotated[float, Field(ge=0, le=1)]


class NewPlayer(BaseModel):
    surnom: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]
    categorie: Literal[tuple(CATEGORIES)]
    equipe_id: Annotated[str, StringConstraints(max_length=32)] = ""


class Team(BaseModel):
    nom: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]
    categorie: Literal[tuple(CATEGORIES)]
    joueurs: Annotated[list[Annotated[str, StringConstraints(max_length=32)]], Field(max_length=200)] = []


class TeamCode(BaseModel):
    code: Annotated[str, StringConstraints(max_length=20)]


class Shuttles(BaseModel):
    joueur_id: str = Field(max_length=64)
    navettes: int = Field(ge=1, le=MOST)


class Endurance(BaseModel):
    seance: str = Field(pattern=r"^[0-9a-f]{32}$")  # tirée au sort par l'application : un envoi répété n'enregistre rien de plus
    resultats: list[Shuttles] = Field(min_length=1, max_length=60)


class Login(BaseModel):
    email: Email
    mot_de_passe: Password
    rester: bool = True


class Setup(BaseModel):
    code: Password
    email: Email
    mot_de_passe: NewPassword


class NewCoach(BaseModel):
    email: Email


class Link(BaseModel):
    jeton: Password


class PasswordReset(Link):
    mot_de_passe: NewPassword


class PasswordChange(BaseModel):
    actuel: Password
    nouveau: NewPassword


class Cones(BaseModel):
    plots: Annotated[list[tuple[float, float]], Field(min_length=4, max_length=5)]
    distance_bip_m: Annotated[float, Field(ge=0, le=50)] = BEEP_DISTANCE_M


def beep_wav() -> bytes:
    """Bip de départ après une attente aléatoire de 4 à 6 s, dont le décompte 3, 2, 1."""
    target = io.BytesIO()
    with wave.open(target, "wb") as output:
        output.setparams((1, 2, 48000, 0, "NONE", ""))
        output.writeframes((make_beep(random.uniform(4, 6)) * 32767).astype(np.int16).tobytes())
    return target.getvalue()


def _first_frame(video: Path, target: Path, limit: int = MAX_SECONDS) -> tuple[int, int]:
    try:
        with av.open(str(video)) as container:
            seconds = (container.duration or 0) / av.time_base
    except av.error.FFmpegError as error:
        raise VideoError("Ce fichier n'est pas une vidéo lisible.") from error
    if seconds > limit:
        raise VideoError(f"Vidéo trop longue ({seconds:.0f} s) : un seul passage, {limit} s au plus.")
    frame = next(read_frames(video), None)
    if frame is None:
        raise VideoError("La vidéo ne contient aucune image.")
    cv2.imwrite(str(target), frame[1], [cv2.IMWRITE_JPEG_QUALITY, 90])
    return frame[1].shape[1], frame[1].shape[0]


def _square_photo(data: bytes) -> bytes:
    """Carré centré et réduit. Réencoder l'image retire aussi ses données cachées, comme le lieu de la prise de vue."""
    try:
        image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    except cv2.error:
        image = None
    if image is None:
        raise HTTPException(422, "Cette image n'est pas lisible. Choisis une photo JPEG ou PNG.")
    height, width = image.shape[:2]
    side = min(height, width)
    top, left = (height - side) // 2, (width - side) // 2
    image = cv2.resize(image[top:top + side, left:left + side], (PHOTO_SIDE, PHOTO_SIDE), interpolation=cv2.INTER_AREA)
    return cv2.imencode(".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, 88])[1].tobytes()


def _reliable(test: dict) -> bool:
    """Un test compte s'il est « sûr », ou « à vérifier » et validé par l'éducateur. Jamais s'il est « à refaire »."""
    level = _confidence(test)
    return level == "sur" or (level == "a_verifier" and bool(test["valide"]))


def _confidence(test: dict) -> str | None:
    return confidence(read_result(test)) if test["etape"] == "termine" else None


# Mesures sans lesquelles un test ne peut pas compter.
NEEDED = {"sprint": ("vitesse_max_m_s", "temps_15m_s"), "aller-retour": ("temps_total_s",), "slalom": ("slalom_s",),
          "jonglage": ("touches",), "passes": ("passes",), "parcours": ("parcours_s",),
          "saut": ("hauteur_cm",), "saut-longueur": ("longueur_cm",),
          "sprints": ("sprint_moyen_s", "perte_pct"), "endurance": ("navettes",)}


def _counted(test: dict):
    """Résultat d'un test qui compte : les avertissements levés par l'éducateur ne bloquent plus le conseil."""
    result = read_result(test)
    return replace(result, alertes=[]) if test["valide"] else result


def _measures(test: dict, history: list[dict]) -> list[dict]:
    """Valeurs du test, évolution depuis le précédent et part du meilleur résultat du joueur."""
    current = read_result(test)
    trusted = _reliable(test)
    earlier = [read_result(other) for other in history if _reliable(other)] if trusted else []
    rows = {row["mesure"]: row for row in compare(current, earlier[-1] if earlier else None)}
    output = []
    for key, (label, unit, lower_is_better, _) in MEASURES.items():
        if not hasattr(current, key):
            continue
        value = getattr(current, key)
        values = [v for v in [value, *(getattr(result, key) for result in earlier)] if v is not None]
        best = (min if lower_is_better else max)(values) if values else None
        share = None
        if earlier and value and best:
            share = best / value if lower_is_better else value / best
        row = rows.get(label, {})
        output.append({"cle": key, "famille": current.familles.get(key, current.famille),
                       "libelle": label, "unite": unit, "valeur": value,
                       "evolution": row.get("evolution"), "ecart": row.get("ecart"), "meilleur": best, "part_du_meilleur": share})
    return output


def create_app(folder: Path, setup_code: str | None = None, mailer: Mailer | None = None) -> FastAPI:
    store = Store(folder)
    imports = Attempts()
    store.purge_abandoned()
    store.purge_unrendered()
    store.purge_orphans()

    async def clean() -> None:
        """La vidéo d'un test sans résultat est effacée après 24 h, même si personne ne se sert de l'application."""
        while True:
            await asyncio.sleep(CLEANING_S)
            try:
                await run_in_threadpool(store.purge_abandoned)
                if mailer:
                    await run_in_threadpool(store.purge_unconfirmed)
            except Exception:
                log.exception("Nettoyage des vidéos")

    def save() -> None:
        if is_due(folder):
            place = make_backup(folder)
            # Journal d'uvicorn : le seul visible à ce niveau dans les journaux du serveur.
            logging.getLogger("uvicorn.error").info("Sauvegarde faite : %s", place.name)
        prune(folder)

    async def save_every_night() -> None:
        while True:
            await asyncio.sleep(BACKUP_CHECK_S)
            try:
                await run_in_threadpool(save)
            except Exception:
                log.exception("Sauvegarde")

    def backup_state(coach: dict) -> dict | None:
        """Pour l'administrateur : date de la dernière copie, et retard à signaler."""
        if not coach["admin"]:
            return None
        last = last_backup(folder)
        since = last or datetime.fromisoformat(coach["cree_le"])
        return {"le": last.isoformat() if last else None, "en_retard": datetime.now(UTC) - since > timedelta(days=LATE_DAYS)}

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        tasks = [asyncio.create_task(clean()), asyncio.create_task(save_every_night())]
        yield
        for task in tasks:
            task.cancel()

    app = FastAPI(title="EvolyFoot Vision", docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None,
                  lifespan=lifespan)
    if setup_code:
        if len(setup_code) < MIN_LENGTH:
            raise ValueError(f"code d'installation trop court, {MIN_LENGTH} caractères au moins")
        app.add_middleware(Guard, store=store)
    attempts = Attempts()
    jobs = app.state.jobs = Jobs()

    @app.exception_handler(HTTPException)
    async def refused(request: Request, error: HTTPException) -> JSONResponse:
        return JSONResponse({"detail": translate(error.detail, _language(request))}, error.status_code, error.headers)

    def known_player(player_id: str, coach: dict) -> dict:
        player = store.player(player_id)
        return player if player and player["educateur_id"] == coach["id"] else _refuse(404, "Joueur introuvable.")

    def sure_tests(player_id: str) -> list[tuple]:
        return [(test["cree_le"], test["exercice"], read_result(test)) for test in store.tests(player_id) if _reliable(test)]

    def known_test(test_id: str, coach: dict) -> dict:
        test = store.test(test_id)
        mine = test and store.player(test["joueur_id"])["educateur_id"] == coach["id"]
        return test if mine else _refuse(404, "Test introuvable.")

    def open_session(request: Request, coach: dict, stay: bool = True) -> Response:
        """Cookie pour le navigateur ; jeton dans la réponse pour l'application mobile, comme dans EvolyFoot.
        Sans « Rester connecté », le cookie disparaît avec le navigateur et la session dure un jour."""
        token = new_session(store, coach["id"], stay)
        if request.headers.get("x-client-platform") == "mobile":
            return JSONResponse({"jeton": token}, headers={"Cache-Control": "no-store"})
        scheme, response = request.url.scheme, Response(status_code=204)
        response.set_cookie(cookie_name(scheme), token, max_age=SESSION_DAYS * 24 * 3600 if stay else None,
                            httponly=True, secure=scheme == "https", samesite="strict")
        return response

    def attempt(request: Request, target: str, verify) -> None:
        key = (request.client.host if request.client else "", target)
        if attempts.blocked(key):
            _refuse(429, "Trop d'essais. Réessaie dans 15 minutes.")
        if not verify():
            attempts.failed(key)
            _refuse(403, "Code d'installation incorrect." if target == "installation" else "E-mail ou mot de passe incorrect.")
        attempts.succeeded(key)

    def photo_version(coach: dict) -> str | None:
        """Change à chaque nouvelle photo, pour que les écrans ne gardent pas l'ancienne."""
        path = store.photo(coach["id"])
        return str(path.stat().st_mtime_ns) if path.exists() else None

    def send_confirmation(coach: dict, language: str) -> None:
        if mailer and (token := new_link(store, coach["id"], CONFIRMATION)):
            mailer.send(coach["email"], mailer.confirmation(token, language))

    def signup_open() -> bool:
        return bool(mailer and store.invitation())

    def may_record(coach: dict) -> None:
        """Un compte créé avec le code d'invitation n'enregistre rien avant d'avoir confirmé son adresse."""
        if mailer and coach.get("inscrit") and not coach["confirme"]:
            _refuse(403, "Confirme d'abord ton adresse e-mail : ouvre le lien reçu, ou demandes-en un autre dans « Mon compte ».")

    def known_team(team_id: str, coach: dict) -> dict:
        found = (team for team in store.teams(coach["id"]) if team["id"] == team_id)
        return next(found, None) or _refuse(404, "Équipe introuvable.")

    def before(test: dict) -> list[dict]:
        """Tests plus anciens du joueur, tous exercices confondus."""
        tests = store.tests(test["joueur_id"])
        return tests[: [t["id"] for t in tests].index(test["id"])]

    def same_before(test: dict) -> list[dict]:
        return [other for other in before(test) if other["exercice"] == test["exercice"]]

    def summary(test: dict) -> dict:
        measures = test["mesures"] or {}
        return {"id": test["id"], "exercice": test["exercice"], "cree_le": test["cree_le"],
                "etape": test["etape"], "fiable": _reliable(test), "confiance": _confidence(test),
                "valide": bool(test["valide"]),
                **{key: measures.get(key) for key in ("temps_15m_s", "vitesse_max_m_s", "temps_total_s", "demi_tour_s",
                                                      "slalom_s", "plots_deplaces", "touches", "serie_max", "passes",
                                                      "points", "tirs_cadres", "vitesse_tir_m_s", "parcours_s",
                                                      "hauteur_cm", "longueur_cm", "sprint_moyen_s", "perte_pct",
                                                      "navettes", "palier")}}

    def video_state(test_id: str) -> str:
        """Le résultat est donné avant la vidéo annotée, qui demande plus de temps."""
        place = store.test_folder(test_id)
        # Dans cet ordre : la vidéo d'origine n'est effacée qu'une fois la vidéo annotée en place.
        waiting = (place / "video").exists()
        return "prete" if (place / "annotee.mp4").exists() else "preparation" if waiting else "absente"

    def can_validate(test: dict) -> bool:
        """« À vérifier », avec un résultat complet et une vidéo annotée à contrôler."""
        needed = NEEDED.get(test["exercice"], ("points",))
        return (_confidence(test) == "a_verifier" and all(test["mesures"].get(key) is not None for key in needed)
                and video_state(test["id"]) == "prete")

    def advice_for(test: dict, result, category: str) -> dict:
        history = [other for other in before(test) if _reliable(other)]
        same = [other for other in history if other["exercice"] == test["exercice"]]
        done = [e["id"] for other in history if other["conseil"] for e in other["conseil"]["exercices"]]
        return advise(build_request(result, _counted(same[-1]) if same else None, category), done)

    def view(test: dict, language: str) -> dict:
        output = {key: test[key] for key in ("id", "joueur_id", "exercice", "cree_le", "etape")}
        output |= {"erreur": test["erreur"] and translate(test["erreur"], language),
                   "conseil": translate_advice(test["conseil"], language)}
        output["joueur"] = store.player(test["joueur_id"])["surnom"]
        image = store.test_folder(test["id"]) / "image.jpg"
        if test["etape"] in ("plots", "echec") and CONE_COUNTS[test["exercice"]] and image.exists():
            height, width = cv2.imread(str(image)).shape[:2]
            output["taille_image"] = [width, height]
        if test["etape"] == "termine":
            measures = [row | {key: translate(row[key], language) for key in ("famille", "libelle")}
                        for row in _measures(test, same_before(test))]
            output |= {"alertes": [translate(alert, language) for alert in read_result(test).alertes], "mesures": measures,
                       "fiable": _reliable(test), "confiance": _confidence(test), "video": video_state(test["id"]),
                       "valide": bool(test["valide"]), "validable": can_validate(test)}
            if tries := (test["mesures"] or {}).get("tirs"):
                output["tirs"] = tries
            if jumps := (test["mesures"] or {}).get("sauts"):
                output["sauts"] = jumps
            if lengths := (test["mesures"] or {}).get("longueurs"):
                output["longueurs"] = lengths
            if dashes := (test["mesures"] or {}).get("temps_sprints_s"):
                output["sprints"] = dashes
            if (passed := (test["mesures"] or {}).get("passe_reussie")) is not None:
                output["passe_reussie"] = passed
        return output

    def analyse(test_id: str, cones: list[tuple[float, float]] | None, beep_distance: float,
                placed: list[tuple[float, float]] | None = None, language: str = "fr") -> None:
        place = store.test_folder(test_id)
        try:
            if (test := store.test(test_id)) is None:  # supprimé avant l'analyse
                return
            run = EXERCISES[test["exercice"]][1]
            category = store.player(test["joueur_id"])["categorie"]
            options = {"category": category} if test["exercice"] in BY_CATEGORY else {}
            result, track, calibration = run(place / "video", cones, beep_distance, placed, **options)
            test = store.test(test_id)
            if test is None:  # supprimé pendant l'analyse
                shutil.rmtree(place, ignore_errors=True)
                return
            advice = None
            if not blocking_alerts(result):
                advice = advice_for(test, result, category)
            store.finish(test_id, result.to_dict(), advice)
            (place / "image.jpg").unlink(missing_ok=True)
            jobs.submit(RENDER, annotate, test_id, track, calibration, result, language)
        except ConesNotFound:
            store.ask_cones(test_id)
        except (VideoError, ValueError) as error:
            store.fail(test_id, str(error))
        except Exception:
            log.exception("Analyse du test %s", test_id)
            store.fail(test_id, "L'analyse a échoué. Relancer, ou filmer un nouveau passage.")

    def annotate(test_id: str, track, calibration, result, language: str) -> None:
        place = store.test_folder(test_id)
        draft = place / "annotee.tmp.mp4"
        try:
            if store.test(test_id):
                write_annotated(place / "video", draft, track, calibration, result, language)
                draft.replace(place / "annotee.mp4")
        except Exception:
            if store.test(test_id):  # sinon, supprimé entre-temps
                log.exception("Vidéo annotée du test %s", test_id)
        finally:
            # La vidéo brute ne sert plus : on ne garde que la vidéo annotée.
            for path in (place / "video", draft):
                path.unlink(missing_ok=True)
            if store.test(test_id) is None:
                shutil.rmtree(place, ignore_errors=True)

    @app.get("/api/sante")
    def health():
        return {"statut": "ok"}

    @app.get("/api/session")
    def session(coach: Coach):
        """État de l'accès : « local » (sans compte), « installation », « deconnecte » ou « connecte »."""
        if not setup_code:
            return {"etat": "local"}
        if coach:
            return {"etat": "connecte", "email": coach["email"], "admin": bool(coach["admin"]),
                    "a_confirmer": bool(mailer) and not coach["confirme"], "photo": photo_version(coach),
                    "sauvegarde": backup_state(coach)}
        if not store.coaches():
            return {"etat": "installation"}
        return {"etat": "deconnecte", "emails": bool(mailer), "inscription": signup_open()}

    if setup_code:
        @app.post("/api/installation", status_code=204)
        def setup(body: Setup, request: Request, language: Language):
            if store.coaches():
                _refuse(409, "L'application est déjà installée. Connecte-toi.")
            attempt(request, "installation", lambda: hmac.compare_digest(body.code.strip().encode(), setup_code.encode()))
            coach = store.add_first_admin(body.email, hash_password(body.mot_de_passe))
            if coach is None:
                _refuse(409, "L'application est déjà installée. Connecte-toi.")
            send_confirmation(coach, language)
            return open_session(request, coach)

        @app.post("/api/connexion", status_code=204)
        def login(body: Login, request: Request):
            coach = store.coach_by_email(body.email)
            attempt(request, body.email, lambda: check_password(body.mot_de_passe, coach and coach["empreinte"]))
            return open_session(request, coach, body.rester)

        @app.post("/api/inscription", status_code=204)
        def sign_up(body: Setup, request: Request, language: Language):
            """Compte créé par l'éducateur, avec le code de l'administrateur. Le code est trop long pour être deviné."""
            if not signup_open():
                _refuse(403, "Les inscriptions sont fermées. Demande un compte à l'administrateur.")
            if not hmac.compare_digest(body.code.strip().lower().encode(), store.invitation().encode()):
                _refuse(403, "Code d'invitation incorrect.")
            if store.recent_sign_ups() >= SIGN_UPS_PER_DAY:
                _refuse(429, "Trop d'inscriptions aujourd'hui. Réessaie demain.")
            coach = store.sign_up(body.email, hash_password(body.mot_de_passe))
            if coach is None:
                _refuse(409, "Cette adresse a déjà un compte. Connecte-toi.")
            send_confirmation(coach, language)
            return open_session(request, coach)

        @app.get("/api/invitation")
        def get_invitation(_: Admin):
            """`possible` : sans e-mails, une adresse ne peut pas être confirmée, donc pas d'inscription."""
            return {"code": store.invitation(), "possible": bool(mailer)}

        @app.post("/api/invitation")
        def new_invitation(_: Admin):
            """L'ancien code ne sert plus. Les comptes déjà créés restent."""
            store.set_invitation(temporary_password()[:14])
            return get_invitation(_)

        @app.delete("/api/invitation", status_code=204)
        def close_signup(_: Admin):
            store.set_invitation(None)

        @app.post("/api/mot-de-passe-oublie", status_code=204)
        def forgotten_password(body: NewCoach, language: Language):
            """Même réponse que le compte existe ou non, pour ne pas révéler les adresses inscrites."""
            if mailer is None:
                _refuse(503, "L'envoi d'e-mails n'est pas activé. Demande un nouveau mot de passe à l'administrateur.")
            coach = store.coach_by_email(body.email)
            if coach and (token := new_link(store, coach["id"], RESET)):
                mailer.send(coach["email"], mailer.password_reset(token, language))

        @app.post("/api/nouveau-mot-de-passe", status_code=204)
        def reset_from_link(body: PasswordReset, request: Request):
            coach = store.use_link(token_hash(body.jeton), RESET)
            if coach is None:
                _refuse(410, "Ce lien n'est plus valable. Demande-en un nouveau.")
            store.set_password(coach["id"], hash_password(body.mot_de_passe))
            store.confirm_email(coach["id"])  # le lien a été reçu à cette adresse
            attempts.succeeded((request.client.host if request.client else "", coach["email"]))

        @app.post("/api/confirmation", status_code=204)
        def confirm(body: Link):
            coach = store.use_link(token_hash(body.jeton), CONFIRMATION)
            if coach is None:
                _refuse(410, "Ce lien n'est plus valable. Demande-en un nouveau dans « Mon compte ».")
            store.confirm_email(coach["id"])

        @app.post("/api/compte/confirmation", status_code=204)
        def resend_confirmation(coach: Coach, language: Language):
            if not coach["confirme"]:
                send_confirmation(coach, language)

        @app.post("/api/compte/photo")
        async def set_photo(request: Request, coach: Coach):
            """Le corps de la requête est l'image elle-même."""
            data = bytearray()
            async for chunk in request.stream():
                data += chunk
                if len(data) > PHOTO_MAX_BYTES:
                    raise HTTPException(413, "Photo trop lourde : 15 Mo au plus.")

            def save() -> dict:
                path = store.photo(coach["id"])
                photo = _square_photo(bytes(data))
                path.parent.mkdir(exist_ok=True)
                partial = path.with_suffix(f".{uuid.uuid4().hex}")
                partial.write_bytes(photo)
                partial.replace(path)
                return {"photo": photo_version(coach)}

            return await run_in_threadpool(save)

        @app.get("/api/compte/photo")
        def get_photo(coach: Coach):
            path = store.photo(coach["id"])
            if not path.exists():
                _refuse(404, "Aucune photo.")
            return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})

        @app.delete("/api/compte/photo", status_code=204)
        def delete_photo(coach: Coach):
            store.photo(coach["id"]).unlink(missing_ok=True)

        @app.delete("/api/session", status_code=204)
        def logout(request: Request, response: Response):
            if request.state.jeton:
                store.delete_session(token_hash(request.state.jeton))
            scheme = request.url.scheme
            response.delete_cookie(cookie_name(scheme), secure=scheme == "https", httponly=True, samesite="strict")

        @app.put("/api/compte/mot-de-passe", status_code=204)
        def change_password(body: PasswordChange, coach: Coach, request: Request):
            if not check_password(body.actuel, coach["empreinte"]):
                _refuse(403, "Mot de passe actuel incorrect.")
            store.set_password(coach["id"], hash_password(body.nouveau))
            return open_session(request, coach, bool(coach["rester"]))

        @app.get("/api/educateurs")
        def list_coaches(_: Admin):
            return [coach | {"admin": bool(coach["admin"]), "confirme": bool(coach["confirme"])} for coach in store.coaches()]

        @app.post("/api/educateurs", status_code=201)
        def add_coach(body: NewCoach, _: Admin, language: Language):
            """Le mot de passe provisoire n'est donné qu'ici : seule son empreinte est gardée."""
            password = temporary_password()
            coach = store.add_coach(body.email, hash_password(password)) or _refuse(409, "Cette adresse a déjà un compte.")
            send_confirmation(coach, language)
            return {"id": coach["id"], "email": coach["email"], "mot_de_passe": password}

        def other_coach(coach_id: str, admin: dict) -> dict:
            if coach_id == admin["id"]:
                _refuse(409, "Impossible sur ton propre compte.")
            return store.coach(coach_id) or _refuse(404, "Éducateur introuvable.")

        @app.post("/api/educateurs/{coach_id}/mot-de-passe")
        def reset_password(coach_id: str, admin: Admin):
            coach, password = other_coach(coach_id, admin), temporary_password()
            store.set_password(coach_id, hash_password(password))
            return {"id": coach["id"], "email": coach["email"], "mot_de_passe": password}

        @app.delete("/api/educateurs/{coach_id}", status_code=204)
        def delete_coach(coach_id: str, admin: Admin):
            other_coach(coach_id, admin)
            store.delete_coach(coach_id)

    @app.get("/api/joueurs")
    def list_players(coach: Coach):
        output = []
        for player in store.players(coach["id"]):
            rows = store.tests(player["id"])
            tests = [summary(test) for test in rows]
            done = [test for test in tests if test["etape"] == "termine"]
            sure = [read_result(test) for test in rows if test["exercice"] == "sprint" and _reliable(test)]
            trend = {row["mesure"]: row.get("evolution") for row in compare(sure[-1], sure[-2])} if len(sure) > 1 else {}
            output.append(player | {"dernier_test": done[-1] if done else None, "tests": tests,
                                    "evolution": trend.get(MEASURES["vitesse_max_m_s"][0])})
        return output

    @app.post("/api/joueurs", status_code=201)
    def add_player(player: NewPlayer, coach: Coach):
        may_record(coach)
        if player.equipe_id:
            known_team(player.equipe_id, coach)
        return store.add_player(player.surnom, player.categorie, coach["id"], player.equipe_id)

    @app.get("/api/equipes")
    def list_teams(coach: Coach):
        return store.teams(coach["id"])

    @app.post("/api/equipes", status_code=201)
    def add_team(team: Team, coach: Coach):
        may_record(coach)
        team_id = uuid.uuid4().hex
        store.save_team(team_id, coach["id"], team.nom, team.categorie, team.joueurs)
        return known_team(team_id, coach)

    @app.post("/api/equipes/import", status_code=201)
    def import_team(body: TeamCode, coach: Coach):
        may_record(coach)
        key = ("import", coach["id"])
        if imports.blocked(key):
            _refuse(429, "Trop d'essais. Réessaie dans 15 minutes.")
        try:
            team = fetch_team(body.code, ratings_key := secrets.token_urlsafe(32))
        except UnknownCode:
            imports.failed(key)
            _refuse(404, "Code inconnu, déjà utilisé ou expiré. Crées-en un autre dans EvolyFoot Coach.")
        except Unreachable:
            _refuse(502, "EvolyFoot ne répond pas. Réessaie dans quelques minutes.")
        players = [{"source": player.id, "prenom": player.firstName, "nom": player.lastName,
                    "surnom": f"{player.firstName} {player.lastName}".strip(), "poste": player.position or "",
                    "numero": player.jerseyNumber or "", "pied": player.preferredFoot or ""} for player in team.players]
        shared = {"source": team.id, "nom": team.name, "categorie": CATEGORY[team.ageGroup]}
        done = store.import_team(coach["id"], shared, players)
        if store.coach(coach["id"]):  # usage local, sans compte : rien à partager
            store.allow_reading(token_hash(ratings_key), coach["id"], team.id)
        return done

    @app.get("/api/partage/notes/{source}")
    def shared_notes(source: str, request: Request):
        """Lu par le serveur d'EvolyFoot Coach, sans session : la clé donnée à l'import fait foi."""
        scheme, _, key = request.headers.get("authorization", "").partition(" ")
        if scheme.lower() != "bearer" or not store.may_read(token_hash(key)):
            _refuse(401, "Connexion nécessaire.")
        player = store.shared_player(token_hash(key), source)
        if not player:
            _refuse(404, "Joueur introuvable.")
        notes = measured(sure_tests(player["id"]), player["categorie"])
        return JSONResponse({"notes": notes}, headers={"Cache-Control": "no-store"})

    @app.put("/api/equipes/{team_id}")
    def change_team(team_id: str, team: Team, coach: Coach):
        """`joueurs` remplace tout l'effectif. Un joueur pris dans une autre équipe la quitte."""
        known_team(team_id, coach)
        store.save_team(team_id, coach["id"], team.nom, team.categorie, team.joueurs)
        return known_team(team_id, coach)

    @app.delete("/api/equipes/{team_id}", status_code=204)
    def delete_team(team_id: str, coach: Coach, joueurs: bool = False):
        """`joueurs` : efface aussi les joueurs de l'équipe, leurs tests et leurs vidéos."""
        known_team(team_id, coach)
        store.delete_team(team_id, joueurs)

    @app.get("/api/joueurs/{player_id}")
    def get_player(player_id: str, coach: Coach, language: Language):
        player, tests = known_player(player_id, coach), store.tests(player_id)
        scores = profile(sure_tests(player_id), player["categorie"])
        for axis in scores["axes"]:
            axis["libelle"] = translate(axis["libelle"], language)
        if priority := scores["priorite"]:
            priority |= {"conseil": translate(priority["conseil"], language),
                         "exercices": [translate(title, language) for title in priority["exercices"]]}
        return player | {"tests": [summary(test) for test in tests], "profil": scores}

    @app.delete("/api/joueurs/{player_id}", status_code=204)
    def delete_player(player_id: str, coach: Coach):
        known_player(player_id, coach)
        store.delete_player(player_id)

    @app.post("/api/joueurs/{player_id}/tests", status_code=201)
    async def add_test(player_id: str, request: Request, coach: Coach, language: Language,
                       exercice: Literal[FILMED] = "sprint",
                       plots: Annotated[list[Share] | None, Query(min_length=8, max_length=10)] = None):
        """Le corps de la requête est le fichier vidéo lui-même. `plots` : x puis y des plots posés sur la caméra,
        dans le sens de course, en part de la largeur et de la hauteur de l'image."""
        may_record(coach)
        await run_in_threadpool(known_player, player_id, coach)
        if plots and len(plots) != 2 * CONE_COUNTS[exercice]:
            _refuse(422, f"Il faut {CONE_COUNTS[exercice]} plots pour cet exercice."
                    if CONE_COUNTS[exercice] else "Cet exercice se fait sans plots.")
        await run_in_threadpool(store.purge_abandoned)
        if shutil.disk_usage(folder).free < FREE_BYTES:
            log.error("Envoi refusé : moins de %d Go libres", FREE_BYTES // 1024**3)
            _refuse(507, "Le serveur manque de place : réessaie plus tard.")
        test_id = uuid.uuid4().hex
        place = store.test_folder(test_id)
        place.mkdir(parents=True)
        try:
            size = 0
            with open(place / "video", "wb") as target:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > MAX_BYTES:
                        raise HTTPException(413, "Vidéo trop lourde : 500 Mo au plus.")
                    await run_in_threadpool(target.write, chunk)
            width, height = await run_in_threadpool(_first_frame, place / "video", place / "image.jpg",
                                                    LONG_SECONDS.get(exercice, MAX_SECONDS))
            placed = [(x * width, y * height) for x, y in zip(plots[::2], plots[1::2], strict=True)] if plots else None
            await run_in_threadpool(store.add_test, test_id, player_id, exercice)
        except BaseException as error:  # y compris un envoi coupé en route
            shutil.rmtree(place, ignore_errors=True)
            if isinstance(error, VideoError):
                raise HTTPException(422, str(error)) from error
            raise
        # Les plots sont repérés tout seuls ; en cas d'échec, l'éducateur les place à la main.
        await run_in_threadpool(store.start_analysis, test_id)
        jobs.submit(MEASURE, analyse, test_id, None, BEEP_DISTANCE_M, placed, language)
        return await run_in_threadpool(lambda: view(store.test(test_id), language))

    @app.post("/api/endurance", status_code=201)
    def add_endurance(body: Endurance, coach: Coach, language: Language) -> list[str]:
        """Résultats d'un groupe : tous sont contrôlés avant d'en enregistrer un."""
        may_record(coach)
        players = [known_player(one.joueur_id, coach) for one in body.resultats]
        if any(player["categorie"] == "u8" for player in players):
            _refuse(422, "Ce test se fait à partir de la catégorie U10-U11.")
        saved = []
        for one, player in zip(body.resultats, players, strict=True):
            test_id = uuid.uuid5(uuid.UUID(body.seance), player["id"]).hex
            saved.append(test_id)
            if store.test(test_id):
                continue
            result = rate_endurance(one.navettes)
            test = store.add_test(test_id, player["id"], "endurance")
            store.finish(test_id, result.to_dict(), advice_for(test, result, player["categorie"]))
        return saved

    @app.get("/api/analyses")
    def list_analyses(coach: Coach) -> list[str]:
        """Tests en cours d'analyse : les applications annoncent le résultat quand l'un d'eux n'y est plus."""
        return store.analyses(coach["id"])

    @app.get("/api/tests/{test_id}")
    def get_test(test_id: str, coach: Coach, language: Language):
        return view(known_test(test_id, coach), language)

    @app.delete("/api/tests/{test_id}", status_code=204)
    def delete_test(test_id: str, coach: Coach):
        known_test(test_id, coach)
        store.delete_test(test_id)

    @app.put("/api/tests/{test_id}/validation")
    def validate_test(test_id: str, coach: Coach, language: Language):
        """L'éducateur a contrôlé la vidéo annotée : le test compte dans les notes, la progression et le conseil."""
        test = known_test(test_id, coach)
        if not can_validate(test):
            _refuse(409, "Seul un test « à vérifier », avec sa vidéo annotée, peut être validé.")
        advice = advice_for(test, _counted(test | {"valide": 1}), store.player(test["joueur_id"])["categorie"])
        store.validate(test_id, True, advice)
        return view(known_test(test_id, coach), language)

    @app.delete("/api/tests/{test_id}/validation")
    def unvalidate_test(test_id: str, coach: Coach, language: Language):
        if known_test(test_id, coach)["valide"]:
            store.validate(test_id, False, None)
        return view(known_test(test_id, coach), language)

    @app.post("/api/tests/{test_id}/analyse", status_code=202)
    def start_analysis(test_id: str, cones: Cones, coach: Coach, language: Language):
        count = CONE_COUNTS[known_test(test_id, coach)["exercice"]]
        if not count:
            _refuse(422, "Cet exercice se fait sans plots : filme un nouveau passage.")
        if len(cones.plots) != count:
            _refuse(422, f"Il faut {count} plots pour cet exercice.")
        if not store.start_analysis(test_id):
            raise HTTPException(409, "Ce test est déjà analysé ou en cours d'analyse.")
        jobs.submit(MEASURE, analyse, test_id, cones.plots, cones.distance_bip_m, None, language)
        return view(known_test(test_id, coach), language)

    def stored_file(test_id: str, coach: dict, name: str, media_type: str) -> FileResponse:
        known_test(test_id, coach)
        path = store.test_folder(test_id) / name
        if not path.exists():
            _refuse(404, "Fichier supprimé ou pas encore prêt.")
        return FileResponse(path, media_type=media_type)

    @app.get("/api/tests/{test_id}/image")
    def get_image(test_id: str, coach: Coach):
        return stored_file(test_id, coach, "image.jpg", "image/jpeg")

    @app.get("/api/tests/{test_id}/video")
    def get_video(test_id: str, coach: Coach):
        return stored_file(test_id, coach, "annotee.mp4", "video/mp4")

    @app.get("/api/bip.wav")
    def get_beep():
        return Response(beep_wav(), media_type="audio/wav", headers={"Cache-Control": "no-store"})

    pages = Path(str(files(__package__).joinpath("static")))
    if (pages / "index.html").exists():
        app.mount("/", StaticFiles(directory=pages, html=True))
    return app


def _refuse(status: int, message: str):
    raise HTTPException(status, message)
