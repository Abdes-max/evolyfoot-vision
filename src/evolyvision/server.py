"""API de l'application, et ses pages web.

Sans mot de passe, le serveur ne doit écouter que sur la machine locale (vérifié dans cli.py).
"""

import io
import logging
import random
import shutil
import uuid
import wave
from concurrent.futures import ThreadPoolExecutor
from importlib.resources import files
from pathlib import Path
from typing import Annotated, Literal

import av
import cv2
import numpy as np
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, StringConstraints

from .advice import MEASURES, advise, blocking_alerts, build_request, compare
from .audio import make_beep
from .auth import SESSION_SECONDS, Access, Guard, cookie_name
from .render import write_annotated
from .sprint import SprintResult, analyse_sprint
from .store import Store
from .video import VideoError, read_frames

MAX_BYTES, MAX_SECONDS = 500 * 1024 * 1024, 60
FAMILIES = {"reaction_s": "Agilité"}  # le reste relève de la vitesse
log = logging.getLogger(__name__)


class NewPlayer(BaseModel):
    surnom: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]
    categorie: Literal["u10", "u12"]


class Login(BaseModel):
    mot_de_passe: Annotated[str, StringConstraints(max_length=200)]


class Cones(BaseModel):
    plots: Annotated[list[tuple[float, float]], Field(min_length=4, max_length=4)]
    distance_bip_m: Annotated[float, Field(ge=0, le=50)] = 0


def beep_wav() -> bytes:
    """Bip de départ après une attente aléatoire de 3 à 6 s."""
    target = io.BytesIO()
    with wave.open(target, "wb") as output:
        output.setparams((1, 2, 48000, 0, "NONE", ""))
        output.writeframes((make_beep(random.uniform(3, 6)) * 32767).astype(np.int16).tobytes())
    return target.getvalue()


def _first_frame(video: Path, target: Path) -> None:
    try:
        with av.open(str(video)) as container:
            seconds = (container.duration or 0) / av.time_base
    except av.error.FFmpegError as error:
        raise VideoError("Ce fichier n'est pas une vidéo lisible.") from error
    if seconds > MAX_SECONDS:
        raise VideoError(f"Vidéo trop longue ({seconds:.0f} s) : un seul sprint, {MAX_SECONDS} s au plus.")
    frame = next(read_frames(video), None)
    if frame is None:
        raise VideoError("La vidéo ne contient aucune image.")
    cv2.imwrite(str(target), frame[1], [cv2.IMWRITE_JPEG_QUALITY, 90])


def _reliable(test: dict) -> bool:
    return test["etape"] == "termine" and not blocking_alerts(SprintResult(**test["mesures"]))


def _measures(test: dict, history: list[dict]) -> list[dict]:
    """Valeurs du test, évolution depuis le précédent et part du meilleur résultat du joueur."""
    current = SprintResult(**test["mesures"])
    trusted = _reliable(test)
    earlier = [SprintResult(**other["mesures"]) for other in history if _reliable(other)] if trusted else []
    rows = {row["mesure"]: row for row in compare(current, earlier[-1] if earlier else None)}
    output = []
    for key, (label, unit, lower_is_better, _) in MEASURES.items():
        value = getattr(current, key)
        values = [v for v in [value, *(getattr(result, key) for result in earlier)] if v is not None]
        best = (min if lower_is_better else max)(values) if values else None
        share = None
        if earlier and value and best:
            share = best / value if lower_is_better else value / best
        row = rows.get(label, {})
        output.append({"cle": key, "famille": FAMILIES.get(key, "Vitesse"), "libelle": label, "unite": unit, "valeur": value,
                       "evolution": row.get("evolution"), "ecart": row.get("ecart"), "meilleur": best, "part_du_meilleur": share})
    return output


def create_app(folder: Path, password: str | None = None) -> FastAPI:
    app, store = FastAPI(title="EvolyFoot Vision", docs_url="/api/docs", openapi_url="/api/openapi.json"), Store(folder)
    store.purge_abandoned()
    access = Access(password, folder) if password else None
    if access:
        app.add_middleware(Guard, access=access)
    # Une analyse à la fois : elle occupe déjà plusieurs cœurs.
    worker = ThreadPoolExecutor(max_workers=1)

    def known_player(player_id: str) -> dict:
        return store.player(player_id) or _missing("Joueur introuvable.")

    def known_test(test_id: str) -> dict:
        return store.test(test_id) or _missing("Test introuvable.")

    def before(test: dict) -> list[dict]:
        tests = store.tests(test["joueur_id"])
        return tests[: [t["id"] for t in tests].index(test["id"])]

    def view(test: dict) -> dict:
        output = {key: test[key] for key in ("id", "joueur_id", "cree_le", "etape", "erreur", "conseil")}
        output["joueur"] = store.player(test["joueur_id"])["surnom"]
        if test["etape"] == "termine":
            output |= {"alertes": test["mesures"]["alertes"], "mesures": _measures(test, before(test)),
                       "fiable": _reliable(test)}
        return output

    def analyse(test_id: str, cones: list[tuple[float, float]], beep_distance: float) -> None:
        place = store.test_folder(test_id)
        try:
            result, track, calibration = analyse_sprint(place / "video", cones, beep_distance)
            write_annotated(place / "video", place / "annotee.mp4", track, calibration, result)
            test = store.test(test_id)
            if test is None:  # supprimé pendant l'analyse
                shutil.rmtree(place, ignore_errors=True)
                return
            advice = None
            if not blocking_alerts(result):
                history = [other for other in before(test) if _reliable(other)]
                previous = SprintResult(**history[-1]["mesures"]) if history else None
                done = [e["id"] for other in history if other["conseil"] for e in other["conseil"]["exercices"]]
                advice = advise(build_request(result, previous, store.player(test["joueur_id"])["categorie"]), done)
            store.finish(test_id, result.to_dict(), advice)
            # La vidéo brute et son image ne servent plus : on ne garde que la vidéo annotée.
            for name in ("video", "image.jpg"):
                (place / name).unlink(missing_ok=True)
        except (VideoError, ValueError) as error:
            store.fail(test_id, str(error))
        except Exception:
            log.exception("Analyse du test %s", test_id)
            store.fail(test_id, "L'analyse a échoué. Relancer, ou filmer un nouveau passage.")

    @app.get("/api/sante")
    def health():
        return {"statut": "ok"}

    @app.post("/api/connexion", status_code=204)
    def login(login: Login, request: Request, response: Response):
        if access is None:
            return
        address = request.client.host if request.client else ""
        if access.blocked(address):
            raise HTTPException(429, "Trop d'essais. Réessaie dans 15 minutes.")
        if not access.check(address, login.mot_de_passe):
            raise HTTPException(401, "Mot de passe incorrect.")
        scheme = request.url.scheme
        response.set_cookie(cookie_name(scheme), access.new_session(), max_age=SESSION_SECONDS, httponly=True,
                            secure=scheme == "https", samesite="strict")

    @app.get("/api/joueurs")
    def list_players():
        output = []
        for player in store.players():
            done = [test for test in store.tests(player["id"]) if test["etape"] == "termine"]
            last = {"cree_le": done[-1]["cree_le"], "temps_15m_s": done[-1]["mesures"]["temps_15m_s"]} if done else None
            output.append(player | {"dernier_test": last})
        return output

    @app.post("/api/joueurs", status_code=201)
    def add_player(player: NewPlayer):
        return store.add_player(player.surnom, player.categorie)

    @app.get("/api/joueurs/{player_id}")
    def get_player(player_id: str):
        player = known_player(player_id)
        tests = [{"id": t["id"], "cree_le": t["cree_le"], "etape": t["etape"], "fiable": _reliable(t),
                  "temps_15m_s": t["mesures"]["temps_15m_s"] if t["mesures"] else None} for t in store.tests(player_id)]
        return player | {"tests": tests}

    @app.delete("/api/joueurs/{player_id}", status_code=204)
    def delete_player(player_id: str):
        known_player(player_id)
        store.delete_player(player_id)

    @app.post("/api/joueurs/{player_id}/tests", status_code=201)
    async def add_test(player_id: str, request: Request):
        """Le corps de la requête est le fichier vidéo lui-même."""
        await run_in_threadpool(known_player, player_id)
        await run_in_threadpool(store.purge_abandoned)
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
            await run_in_threadpool(_first_frame, place / "video", place / "image.jpg")
            return view(await run_in_threadpool(store.add_test, test_id, player_id))
        except BaseException as error:  # y compris un envoi coupé en route
            shutil.rmtree(place, ignore_errors=True)
            if isinstance(error, VideoError):
                raise HTTPException(422, str(error)) from error
            raise

    @app.get("/api/tests/{test_id}")
    def get_test(test_id: str):
        return view(known_test(test_id))

    @app.delete("/api/tests/{test_id}", status_code=204)
    def delete_test(test_id: str):
        known_test(test_id)
        store.delete_test(test_id)

    @app.post("/api/tests/{test_id}/analyse", status_code=202)
    def start_analysis(test_id: str, cones: Cones):
        known_test(test_id)
        if not store.start_analysis(test_id):
            raise HTTPException(409, "Ce test est déjà analysé ou en cours d'analyse.")
        worker.submit(analyse, test_id, cones.plots, cones.distance_bip_m)
        return view(known_test(test_id))

    def stored_file(test_id: str, name: str, media_type: str) -> FileResponse:
        known_test(test_id)
        path = store.test_folder(test_id) / name
        return FileResponse(path, media_type=media_type) if path.exists() else _missing("Fichier supprimé ou pas encore prêt.")

    @app.get("/api/tests/{test_id}/image")
    def get_image(test_id: str):
        return stored_file(test_id, "image.jpg", "image/jpeg")

    @app.get("/api/tests/{test_id}/video")
    def get_video(test_id: str):
        return stored_file(test_id, "annotee.mp4", "video/mp4")

    @app.get("/api/bip.wav")
    def get_beep():
        return Response(beep_wav(), media_type="audio/wav", headers={"Cache-Control": "no-store"})

    pages = Path(str(files(__package__).joinpath("static")))
    if (pages / "index.html").exists():
        app.mount("/", StaticFiles(directory=pages, html=True))
    return app


def _missing(message: str):
    raise HTTPException(404, message)
