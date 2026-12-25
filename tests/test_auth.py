import sqlite3

import pytest
from fastapi.testclient import TestClient

from evolyvision import auth, cli, server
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
    assert client.get("/api/session").json() == {"etat": "connecte", "email": "a@club.fr", "admin": True}
    assert client.get("/api/joueurs").headers["x-frame-options"] == "DENY"
    assert client.post("/api/installation", json=body | {"code": CODE}).status_code == 409


def test_login_ignores_case_and_logout_ends_the_session(admin):
    session = admin.cookies["__Host-evolyvision"]
    assert admin.delete("/api/session").status_code == 204
    assert admin.get("/api/joueurs", headers={"cookie": f"__Host-evolyvision={session}"}).status_code == 401
    assert admin.get("/api/session").json() == {"etat": "deconnecte"}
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
