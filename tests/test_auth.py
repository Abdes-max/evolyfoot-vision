import re
import sqlite3

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from evolyvision import auth, cli, server
from evolyvision.mailer import Mailer, mailer_from_env
from evolyvision.store import Store

CODE, PASSWORD = "code-d-installation", "un mot de passe long"


@pytest.fixture
def app(tmp_path):
    return server.create_app(tmp_path / "d", CODE)


@pytest.fixture
def client(app):
    with TestClient(app, base_url="https://test") as client:
        yield client


@pytest.fixture
def admin(client):
    body = {"code": CODE, "email": " Admin@Club.fr ", "mot_de_passe": PASSWORD}
    assert client.post("/api/installation", json=body).status_code == 204
    return client


def login(client, email, password):
    return client.post("/api/connexion", json={"email": email, "mot_de_passe": password})


@pytest.fixture
def coach(app, admin):
    """Un second éducateur, connecté depuis un autre appareil."""
    given = admin.post("/api/educateurs", json={"email": "coach@club.fr"}).json()
    other = TestClient(app, base_url="https://test")
    assert login(other, "coach@club.fr", given["mot_de_passe"]).status_code == 204
    other.coach_id, other.password = given["id"], given["mot_de_passe"]
    return other


CLOSED = ["/api/joueurs", "/api/tests/x/video", "/api/docs", "/api/openapi.json", "/api/educateurs", "/api"]


@pytest.mark.parametrize("path", CLOSED)
def test_api_is_closed_without_session(client, path):
    assert client.get(path).status_code == 401
    assert client.get(path, headers={"cookie": "__Host-evolyvision=faux"}).status_code == 401


def test_upload_is_refused_without_session(client):
    assert client.post("/api/joueurs/x/tests", content=b"video").status_code == 401


def test_setup_creates_one_admin_and_closes(client):
    assert client.get("/api/session").json() == {"etat": "installation"}
    body = {"code": "faux", "email": "a@club.fr", "mot_de_passe": PASSWORD}
    assert client.post("/api/installation", json=body).status_code == 403
    assert client.post("/api/installation", json=body | {"code": CODE, "mot_de_passe": "court"}).status_code == 422
    cookie = client.post("/api/installation", json=body | {"code": CODE}).headers["set-cookie"]
    assert cookie.startswith("__Host-evolyvision=")
    assert all(part in cookie for part in ("HttpOnly", "Secure", "SameSite=strict"))
    assert client.get("/api/session").json() == {"etat": "connecte", "email": "a@club.fr", "admin": True,
                                                  "a_confirmer": False, "photo": None,
                                                  "sauvegarde": {"le": None, "en_retard": False}}
    assert client.get("/api/joueurs").headers["x-frame-options"] == "DENY"
    assert client.post("/api/installation", json=body | {"code": CODE}).status_code == 409


def test_login_ignores_case_and_logout_ends_the_session(admin):
    session = admin.cookies["__Host-evolyvision"]
    assert admin.delete("/api/session").status_code == 204
    assert admin.get("/api/joueurs", headers={"cookie": f"__Host-evolyvision={session}"}).status_code == 401
    assert admin.get("/api/session").json() == {"etat": "deconnecte", "emails": False, "inscription": False}
    assert login(admin, "ADMIN@club.fr", PASSWORD).status_code == 204
    assert admin.get("/api/joueurs").status_code == 200


def test_mobile_app_gets_a_token_and_no_cookie(app, admin):
    phone = TestClient(app, base_url="https://test", headers={"X-Client-Platform": "mobile"})
    answer = login(phone, "admin@club.fr", PASSWORD)
    assert answer.status_code == 200 and "set-cookie" not in answer.headers
    bearer = {"authorization": f"Bearer {answer.json()['jeton']}"}
    assert phone.get("/api/joueurs").status_code == 401
    assert phone.get("/api/joueurs", headers=bearer).status_code == 200
    change = {"actuel": PASSWORD, "nouveau": "encore un mot de passe"}
    renewed = phone.put("/api/compte/mot-de-passe", json=change, headers=bearer).json()["jeton"]
    assert phone.get("/api/joueurs", headers=bearer).status_code == 401
    bearer = {"authorization": f"Bearer {renewed}"}
    assert phone.delete("/api/session", headers=bearer).status_code == 204
    assert phone.get("/api/joueurs", headers=bearer).status_code == 401


def test_a_wrong_token_is_refused_even_with_a_valid_cookie(admin):
    assert admin.get("/api/joueurs", headers={"authorization": "Bearer faux"}).status_code == 401


def test_each_coach_only_reaches_own_players(admin, coach, tmp_path):
    player = admin.post("/api/joueurs", json={"surnom": "Sam", "categorie": "u12"}).json()["id"]
    Store(tmp_path / "d").add_test("t", player)
    assert admin.get("/api/tests/t").status_code == 200
    assert coach.get("/api/joueurs").json() == []
    calls = [("GET", f"/api/joueurs/{player}"), ("DELETE", f"/api/joueurs/{player}"), ("POST", f"/api/joueurs/{player}/tests"),
             ("GET", "/api/tests/t"), ("DELETE", "/api/tests/t"), ("GET", "/api/tests/t/image"), ("GET", "/api/tests/t/video")]
    assert [coach.request(method, path).status_code for method, path in calls] == [404] * len(calls)
    assert coach.post("/api/tests/t/analyse", json={"plots": [[0, 0], [1, 0], [2, 0], [3, 0]]}).status_code == 404
    assert admin.get("/api/tests/t").status_code == 200


def test_only_the_admin_manages_accounts(admin, coach):
    calls = [("GET", "/api/educateurs"), ("DELETE", f"/api/educateurs/{coach.coach_id}"),
             ("POST", f"/api/educateurs/{coach.coach_id}/mot-de-passe")]
    assert [coach.request(method, path).status_code for method, path in calls] == [403] * 3
    assert coach.post("/api/educateurs", json={"email": "x@club.fr"}).status_code == 403
    assert admin.post("/api/educateurs", json={"email": "Coach@club.fr"}).status_code == 409
    listed = admin.get("/api/educateurs").json()
    assert [row["email"] for row in listed] == ["admin@club.fr", "coach@club.fr"] and "empreinte" not in listed[0]
    own = next(row["id"] for row in listed if row["admin"])
    assert admin.delete(f"/api/educateurs/{own}").status_code == 409


def test_new_password_disconnects_other_devices(app, admin, coach):
    phone = TestClient(app, base_url="https://test")
    login(phone, "coach@club.fr", coach.password)
    change = {"actuel": "faux", "nouveau": "encore un mot de passe"}
    assert coach.put("/api/compte/mot-de-passe", json=change).status_code == 403
    assert coach.put("/api/compte/mot-de-passe", json=change | {"actuel": coach.password}).status_code == 204
    assert coach.get("/api/joueurs").status_code == 200 and phone.get("/api/joueurs").status_code == 401
    given = admin.post(f"/api/educateurs/{coach.coach_id}/mot-de-passe").json()["mot_de_passe"]
    assert coach.get("/api/joueurs").status_code == 401
    assert login(coach, "coach@club.fr", given).status_code == 204


def test_deleting_a_coach_removes_players_and_access(admin, coach, tmp_path):
    player = coach.post("/api/joueurs", json={"surnom": "Lou", "categorie": "u10"}).json()["id"]
    assert admin.delete(f"/api/educateurs/{coach.coach_id}").status_code == 204
    assert coach.get("/api/joueurs").status_code == 401
    assert Store(tmp_path / "d").player(player) is None


def test_repeated_failures_are_blocked_per_account(admin, coach):
    assert [login(coach, "coach@club.fr", "faux").status_code for _ in range(6)] == [403] * 5 + [429]
    assert login(coach, "coach@club.fr", coach.password).status_code == 429
    assert login(coach, "inconnu@club.fr", "faux").status_code == 403
    assert login(admin, "admin@club.fr", PASSWORD).status_code == 204


def test_expired_session_is_refused(admin, monkeypatch, tmp_path):
    monkeypatch.setattr(auth, "SESSION_DAYS", -1)
    login(admin, "admin@club.fr", PASSWORD)
    assert admin.get("/api/joueurs").status_code == 401


def test_database_from_before_accounts_goes_to_the_admin(tmp_path):
    (tmp_path / "d").mkdir()
    with sqlite3.connect(tmp_path / "d" / "application.db") as db:
        db.execute("CREATE TABLE joueurs (id TEXT PRIMARY KEY, surnom TEXT NOT NULL, categorie TEXT NOT NULL, "
                   "cree_le TEXT NOT NULL)")
        db.execute("INSERT INTO joueurs VALUES ('ancien', 'Sam', 'u12', '2026-12-25')")
    with TestClient(server.create_app(tmp_path / "d", CODE), base_url="https://test") as client:
        client.post("/api/installation", json={"code": CODE, "email": "a@club.fr", "mot_de_passe": PASSWORD})
        assert [player["id"] for player in client.get("/api/joueurs").json()] == ["ancien"]


def test_local_use_needs_no_account(tmp_path):
    with TestClient(server.create_app(tmp_path / "d")) as client:
        assert client.get("/api/session").json() == {"etat": "local"}
        assert client.get("/api/joueurs").json() == []


def test_public_address_requires_accounts(monkeypatch):
    monkeypatch.delenv("EVOLYVISION_MOT_DE_PASSE", raising=False)
    monkeypatch.setattr("sys.argv", ["evolyvision", "serveur", "--hote", "0.0.0.0"])
    with pytest.raises(SystemExit, match="Comptes obligatoires"):
        cli.main()


def test_short_setup_code_is_refused(tmp_path):
    with pytest.raises(ValueError, match="trop court"):
        server.create_app(tmp_path / "d", "court")


class Inbox(Mailer):
    """Garde les messages au lieu de les envoyer, tout de suite et sans fil d'exécution."""

    def __init__(self):
        self.messages = []
        super().__init__("https://vision.test/", self.messages.append, "Vision <no-reply@vision.test>")

    def send(self, to, mail):
        self._send(to, mail)

    def link(self, page):
        text = self.messages[-1].get_body(("plain",)).get_content()
        return re.search(rf"https://vision\.test/#/{page}/(\S+)", text)[1]


@pytest.fixture
def inbox():
    return Inbox()


@pytest.fixture
def mailed(tmp_path, inbox):
    with TestClient(server.create_app(tmp_path / "d", CODE, inbox), base_url="https://test") as client:
        client.post("/api/installation", json={"code": CODE, "email": "admin@club.fr", "mot_de_passe": PASSWORD})
        yield client


def test_address_is_confirmed_once_by_the_emailed_link(mailed, inbox):
    assert mailed.get("/api/session").json()["a_confirmer"] is True
    assert inbox.messages[0]["To"] == "admin@club.fr"
    token = inbox.link("confirmer")
    assert mailed.post("/api/nouveau-mot-de-passe", json={"jeton": token, "mot_de_passe": PASSWORD}).status_code == 410
    mailed.cookies.clear()  # le lien peut s'ouvrir sur un autre appareil
    assert [mailed.post("/api/confirmation", json={"jeton": token}).status_code for _ in range(2)] == [204, 410]
    login(mailed, "admin@club.fr", PASSWORD)
    assert mailed.get("/api/session").json()["a_confirmer"] is False
    assert mailed.post("/api/compte/confirmation").status_code == 204 and len(inbox.messages) == 1


def test_forgotten_password_link_works_once_and_disconnects(mailed, inbox):
    phone = TestClient(mailed.app, base_url="https://test")
    assert phone.get("/api/session").json() == {"etat": "deconnecte", "emails": True, "inscription": False}
    for _ in range(5):
        login(phone, "admin@club.fr", "faux")
    assert phone.post("/api/mot-de-passe-oublie", json={"email": " ADMIN@club.fr"}).status_code == 204
    first = inbox.link("nouveau-mot-de-passe")
    phone.post("/api/mot-de-passe-oublie", json={"email": "admin@club.fr"})
    token, new = inbox.link("nouveau-mot-de-passe"), "encore un mot de passe"
    assert phone.post("/api/nouveau-mot-de-passe", json={"jeton": token, "mot_de_passe": "court"}).status_code == 422
    assert phone.post("/api/nouveau-mot-de-passe", json={"jeton": token, "mot_de_passe": new}).status_code == 204
    for used in (token, first):
        assert phone.post("/api/nouveau-mot-de-passe", json={"jeton": used, "mot_de_passe": new}).status_code == 410
    assert mailed.get("/api/joueurs").status_code == 401
    assert login(phone, "admin@club.fr", new).status_code == 204
    assert phone.get("/api/session").json()["a_confirmer"] is False


def test_unknown_address_gets_the_same_answer_and_requests_are_limited(mailed, inbox):
    sent = len(inbox.messages)
    assert mailed.post("/api/mot-de-passe-oublie", json={"email": "inconnu@club.fr"}).status_code == 204
    assert len(inbox.messages) == sent
    assert {mailed.post("/api/mot-de-passe-oublie", json={"email": "admin@club.fr"}).status_code for _ in range(5)} == {204}
    assert len(inbox.messages) == sent + 3


def test_expired_link_is_refused(mailed, inbox, monkeypatch):
    monkeypatch.setitem(auth.LINK_HOURS, auth.RESET, -0.01)
    mailed.post("/api/mot-de-passe-oublie", json={"email": "admin@club.fr"})
    body = {"jeton": inbox.link("nouveau-mot-de-passe"), "mot_de_passe": PASSWORD}
    assert mailed.post("/api/nouveau-mot-de-passe", json=body).status_code == 410


def test_without_mail_the_administrator_stays_the_way_back(admin):
    assert admin.post("/api/mot-de-passe-oublie", json={"email": "admin@club.fr"}).status_code == 503


def test_stay_connected_is_a_choice(admin):
    body = {"email": "admin@club.fr", "mot_de_passe": PASSWORD}
    assert "max-age" in admin.post("/api/connexion", json=body).headers["set-cookie"].lower()
    assert "max-age" not in admin.post("/api/connexion", json=body | {"rester": False}).headers["set-cookie"].lower()
    # Changer de mot de passe garde ce choix.
    change = admin.put("/api/compte/mot-de-passe", json={"actuel": PASSWORD, "nouveau": PASSWORD + " !"})
    assert change.status_code == 204 and "max-age" not in change.headers["set-cookie"].lower()


def test_accounts_from_before_emails_still_work(tmp_path):
    store = Store(tmp_path / "d")
    with sqlite3.connect(tmp_path / "d" / "application.db") as db:
        db.execute("DROP TABLE liens")
        db.execute("ALTER TABLE educateurs DROP COLUMN confirme")
        db.execute("ALTER TABLE educateurs DROP COLUMN inscrit")
        db.execute("ALTER TABLE sessions DROP COLUMN rester")
        db.execute("INSERT INTO educateurs VALUES ('e', 'a@club.fr', ?, 1, '2026-12-25')", (auth.hash_password(PASSWORD),))
        db.execute("INSERT INTO sessions VALUES (?, 'e', '2999-01-01')", (auth.token_hash("jeton"),))
    del store
    with TestClient(server.create_app(tmp_path / "d", CODE), base_url="https://test") as client:
        assert client.get("/api/joueurs", headers={"authorization": "Bearer jeton"}).status_code == 200
        assert login(client, "a@club.fr", PASSWORD).status_code == 204


def test_mail_needs_a_relay_and_hides_failures(monkeypatch, caplog):
    monkeypatch.delenv("SMTP_HOST", raising=False)
    assert mailer_from_env() is None

    def broken(message):
        raise OSError("panne pour admin@club.fr")

    mailer = Mailer("https://vision.test", broken, "Vision <no-reply@vision.test>")
    mailer._send("admin@club.fr", mailer.confirmation("secret"))
    assert "OSError" in caplog.text and "admin@club.fr" not in caplog.text and "secret" not in caplog.text


def test_answers_and_emails_follow_the_language_of_the_visitor(mailed, inbox):
    german = {"accept-language": "de-DE,de;q=0.9"}
    login(mailed, "admin@club.fr", PASSWORD)
    assert mailed.get("/api/joueurs/inconnu", headers=german).json()["detail"] == "Spieler nicht gefunden."
    assert mailed.get("/api/joueurs/inconnu").json()["detail"] == "Joueur introuvable."
    mailed.post("/api/mot-de-passe-oublie", json={"email": "admin@club.fr"}, headers={"accept-language": "en"})
    mail = inbox.messages[-1]
    assert mail["Subject"].startswith("Reset your password") and "Hello," in mail.get_body(("plain",)).get_content()


def test_each_coach_has_a_private_square_photo(admin, coach, tmp_path):
    picture = cv2.imencode(".png", np.full((300, 900, 3), 120, np.uint8))[1].tobytes()
    version = coach.post("/api/compte/photo", content=picture).json()["photo"]
    assert version and coach.get("/api/session").json()["photo"] == version
    saved = cv2.imdecode(np.frombuffer(coach.get("/api/compte/photo").content, np.uint8), cv2.IMREAD_COLOR)
    assert saved.shape == (256, 256, 3)
    assert admin.get("/api/compte/photo").status_code == 404
    for wrong in (b"", b"pas une image"):
        assert coach.post("/api/compte/photo", content=wrong).status_code == 422
    assert coach.get("/api/compte/photo").status_code == 200
    assert coach.delete("/api/compte/photo").status_code == 204 and coach.get("/api/session").json()["photo"] is None
    coach.post("/api/compte/photo", content=picture)
    admin.delete(f"/api/educateurs/{coach.coach_id}")
    assert list((tmp_path / "d" / "photos").iterdir()) == []


def test_photo_needs_a_session_and_a_reasonable_size(client, admin, monkeypatch):
    monkeypatch.setattr(server, "PHOTO_MAX_BYTES", 10)
    assert admin.post("/api/compte/photo", content=b"x" * 11).status_code == 413
    admin.cookies.clear()
    assert client.get("/api/compte/photo").status_code == client.post("/api/compte/photo", content=b"x").status_code == 401


def test_browsers_are_told_to_stay_on_https(tmp_path):
    app = server.create_app(tmp_path / "d", CODE)
    header = "strict-transport-security"
    assert TestClient(app, base_url="https://test").get("/api/sante").headers[header] == "max-age=31536000"
    assert header not in TestClient(app, base_url="http://test").get("/api/sante").headers
    assert TestClient(app, base_url="https://test").get("/redoc").status_code != 200


@pytest.fixture
def invited(mailed):
    """Un visiteur, et le code d'invitation que l'administrateur vient de créer."""
    mailed.code = mailed.post("/api/invitation").json()["code"]
    return TestClient(mailed.app, base_url="https://test")


def sign_up(client, code, email="nouveau@club.fr"):
    return client.post("/api/inscription", json={"code": code, "email": email, "mot_de_passe": PASSWORD})


def test_sign_up_needs_the_current_code_and_can_be_closed(mailed, invited):
    assert invited.get("/api/session").json()["inscription"] is True
    assert sign_up(invited, "faux").status_code == 403
    old, new = mailed.code, mailed.post("/api/invitation").json()["code"]
    assert sign_up(invited, old).status_code == 403
    assert sign_up(invited, f" {new.upper()} ", "ADMIN@club.fr").status_code == 409
    assert sign_up(invited, f" {new.upper()} ").status_code == 204
    assert invited.get("/api/invitation").status_code == invited.post("/api/invitation").status_code == 403
    assert mailed.delete("/api/invitation").status_code == 204
    invited.cookies.clear()
    assert invited.get("/api/session").json()["inscription"] is False
    assert sign_up(invited, new, "autre@club.fr").status_code == 403


def test_a_new_account_records_nothing_before_its_address_is_confirmed(mailed, invited, inbox):
    sign_up(invited, mailed.code)
    assert inbox.messages[-1]["To"] == "nouveau@club.fr"
    session = invited.get("/api/session").json()
    assert (session["admin"], session["a_confirmer"]) == (False, True)
    player, team = {"surnom": "Sam", "categorie": "u10"}, {"nom": "U10 A", "categorie": "u10"}
    assert invited.post("/api/joueurs", json=player).status_code == 403
    assert invited.post("/api/joueurs/x/tests", content=b"x").status_code == 403
    assert invited.post("/api/equipes", json=team).status_code == 403
    invited.post("/api/confirmation", json={"jeton": inbox.link("confirmer")})
    assert invited.post("/api/joueurs", json=player).status_code == invited.post("/api/equipes", json=team).status_code == 201
    # Un compte créé par l'administrateur sert tout de suite, comme avant.
    assert mailed.post("/api/joueurs", json=player).status_code == 201


def test_sign_ups_are_limited_and_forgotten_when_never_confirmed(mailed, invited, tmp_path, monkeypatch):
    monkeypatch.setattr(server, "SIGN_UPS_PER_DAY", 1)
    assert [sign_up(invited, mailed.code, f"{n}@club.fr").status_code for n in range(2)] == [204, 429]
    store = Store(tmp_path / "d")
    store.purge_unconfirmed()
    assert store.coach_by_email("0@club.fr")
    store.purge_unconfirmed(days=-1)
    assert [coach["email"] for coach in store.coaches()] == ["admin@club.fr"]


def test_no_sign_up_without_mail(admin, app):
    assert admin.post("/api/invitation").json()["possible"] is False
    visitor = TestClient(app, base_url="https://test")
    assert visitor.get("/api/session").json()["inscription"] is False
    assert sign_up(visitor, admin.get("/api/invitation").json()["code"]).status_code == 403


def test_teams_group_the_players_of_one_coach(admin, coach, tmp_path):
    def add(client, name, **more):
        return client.post("/api/joueurs", json={"surnom": name, "categorie": "u10"} | more)

    def members(client):
        return {player["surnom"]: player["equipe_id"] for player in client.get("/api/joueurs").json()}

    sam, lina, other = (add(client, name).json()["id"] for client, name in ((admin, "Sam"), (admin, "Lina"), (coach, "Autre")))
    body = {"nom": " U10 A ", "categorie": "u10", "joueurs": [sam, other]}
    first = admin.post("/api/equipes", json=body).json()
    assert first["nom"] == "U10 A" and members(coach) == {"Autre": ""}
    second = admin.post("/api/equipes", json=body | {"nom": "U10 B", "joueurs": [sam, lina]}).json()["id"]
    assert members(admin) == {"Lina": second, "Sam": second}
    admin.put(f"/api/equipes/{first['id']}", json=body | {"nom": "Élite"})
    assert members(admin) == {"Lina": second, "Sam": first["id"]}
    assert add(admin, "Tom", equipe_id=second).json()["equipe_id"] == second
    assert add(coach, "Eve", equipe_id=second).status_code == 404
    assert coach.get("/api/equipes").json() == []
    assert coach.put(f"/api/equipes/{second}", json=body).status_code == coach.delete(f"/api/equipes/{second}").status_code == 404
    assert admin.delete(f"/api/equipes/{second}").status_code == 204
    assert members(admin) == {"Lina": "", "Sam": first["id"], "Tom": ""}
    coach.post("/api/equipes", json=body)
    admin.delete(f"/api/educateurs/{coach.coach_id}")
    assert Store(tmp_path / "d").teams(coach.coach_id) == []
