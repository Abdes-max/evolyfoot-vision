import pytest
from fastapi.testclient import TestClient

from evolyvision import auth, cli, server

PASSWORD = "un mot de passe long"


@pytest.fixture
def client(tmp_path):
    with TestClient(server.create_app(tmp_path / "d", PASSWORD), base_url="https://test") as client:
        yield client


def login(client, password=PASSWORD):
    return client.post("/api/connexion", json={"mot_de_passe": password})


@pytest.mark.parametrize("path", ["/api/joueurs", "/api/tests/x/video", "/api/docs", "/api/openapi.json", "/api/bip.wav", "/api"])
def test_api_is_closed_without_session(client, path):
    assert client.get(path).status_code == 401


def test_upload_is_refused_without_session(client):
    assert client.post("/api/joueurs/x/tests", content=b"video").status_code == 401


def test_login_opens_the_api_with_a_protected_cookie(client):
    assert client.get("/api/sante").json() == {"statut": "ok"}
    cookie = login(client).headers["set-cookie"]
    assert cookie.startswith("__Host-evolyvision=")
    assert all(part in cookie for part in ("HttpOnly", "Secure", "SameSite=strict"))
    answer = client.get("/api/joueurs")
    assert answer.status_code == 200 and answer.headers["x-frame-options"] == "DENY"


@pytest.mark.parametrize("session", ["", "x", "9999999999.", "9999999999.00", "é.é"])
def test_forged_session_is_refused(client, session):
    header = f"__Host-evolyvision={session}".encode()
    assert client.get("/api/joueurs", headers={b"cookie": header}).status_code == 401


def test_session_expires_and_dies_with_the_password(client, tmp_path, monkeypatch):
    access = auth.Access(PASSWORD, tmp_path / "d")
    session = access.new_session()
    assert access.valid(session)
    assert not auth.Access("un autre mot de passe", tmp_path / "d").valid(session)
    now = auth.time.time()
    monkeypatch.setattr(auth.time, "time", lambda: now + auth.SESSION_SECONDS + 1)
    assert not access.valid(session)


def test_repeated_failures_are_blocked(client):
    assert [login(client, "faux").status_code for _ in range(6)] == [401] * 5 + [429]
    assert login(client).status_code == 429


def test_public_address_requires_a_password(monkeypatch, capsys):
    monkeypatch.delenv("EVOLYVISION_MOT_DE_PASSE", raising=False)
    monkeypatch.setattr("sys.argv", ["evolyvision", "serveur", "--hote", "0.0.0.0"])
    with pytest.raises(SystemExit, match="Mot de passe obligatoire"):
        cli.main()


def test_short_password_is_refused(tmp_path):
    with pytest.raises(ValueError, match="trop court"):
        server.create_app(tmp_path / "d", "court")
