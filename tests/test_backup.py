import sqlite3
import subprocess
import sys
import time
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from evolyvision import backup, server
from evolyvision.store import Store

NIGHT = datetime(2026, 12, 27, 3, tzinfo=UTC)


@pytest.fixture
def data(tmp_path):
    """Un éducateur connecté, avec sa photo, un joueur et un test terminé."""
    store = Store(tmp_path)
    coach = store.add_first_admin("admin@club.fr", "empreinte")
    store.add_session("jeton", coach["id"], 30)
    store.add_test("a", store.add_player("Sam", "u10", coach["id"])["id"])
    store.finish("a", {"x": 1}, None)
    store.test_folder("a").mkdir(parents=True)
    (store.test_folder("a") / "annotee.mp4").write_bytes(b"annotee")
    (store.test_folder("a") / "video").write_bytes(b"origine")
    store.photo(coach["id"]).parent.mkdir()
    store.photo(coach["id"]).write_bytes(b"photo")
    return tmp_path


def everything(folder):
    return sorted(str(file.relative_to(folder)) for file in folder.rglob("*") if file.is_file())


def test_a_backup_keeps_results_but_neither_original_videos_nor_sessions(data):
    coach = Store(data).coaches()[0]["id"]
    place = backup.make_backup(data, NIGHT)
    assert place.name == "2026-12-27T03-00-00Z"
    assert everything(place) == ["application.db", f"photos/{coach}.jpg", "tests/a/annotee.mp4"]
    assert Store(place).session_coach("jeton") is None and Store(data).session_coach("jeton")
    video = "tests/a/annotee.mp4"
    assert (place / video).stat().st_ino == (data / video).stat().st_ino  # pas de place en plus


def test_deleted_data_comes_back_and_the_restore_can_be_undone(data):
    name = backup.make_backup(data, NIGHT).name
    store = Store(data)
    coach = store.coaches()[0]["id"]
    store.delete_player(store.players(coach)[0]["id"])
    store.photo(coach).unlink()
    later = store.add_player("Lina", "u12", coach)
    before = backup.restore(data, name)
    store = Store(data)
    assert [player["surnom"] for player in store.players(coach)] == ["Sam"]
    assert store.test("a")["mesures"] == {"x": 1} and (store.test_folder("a") / "annotee.mp4").read_bytes() == b"annotee"
    assert store.photo(coach).read_bytes() == b"photo"
    backup.restore(data, before.name)
    assert [player["id"] for player in Store(data).players(coach)] == [later["id"]]


def test_a_damaged_database_can_be_restored_but_never_becomes_a_backup(data):
    name = backup.make_backup(data, NIGHT).name
    (data / "application.db").write_bytes(b"abime" * 1000)
    with pytest.raises(sqlite3.Error):
        backup.make_backup(data)
    assert [place.name for place in backup.backups(data)] == [name]
    damaged = backup.restore(data, name)
    assert damaged.read_bytes() == b"abime" * 1000 and Store(data).test("a")
    backup.prune(data)
    assert damaged.exists()
    backup.prune(data, datetime.now(UTC) + timedelta(days=15))
    assert not damaged.exists()


def test_a_damaged_or_unknown_backup_is_refused_before_touching_the_data(data):
    place = backup.make_backup(data, NIGHT)
    (place / "application.db").write_bytes(b"abime" * 1000)
    for name in (place.name, "2020-01-01T00-00-00Z", "../tests"):
        with pytest.raises(OSError):
            backup.restore(data, name)
    assert Store(data).session_coach("jeton")


def test_restore_is_refused_while_the_application_runs(data):
    name = backup.make_backup(data, NIGHT).name
    command = [sys.executable, "-m", "evolyvision.cli", "restaurer", "--donnees", str(data)]
    assert subprocess.run(command, capture_output=True, text=True).stdout.split() == [name]
    with backup.lock(data):
        refused = subprocess.run([*command, name], capture_output=True, text=True)
    assert refused.returncode == 1 and "arrêter l'application" in refused.stderr
    done = subprocess.run([*command, name], capture_output=True, text=True)
    assert done.returncode == 0 and "Restauré" in done.stdout


def test_one_backup_a_night_even_after_a_stop_and_fourteen_days_kept(data):
    assert backup.is_due(data, NIGHT)
    for day in range(20):
        backup.make_backup(data, NIGHT + timedelta(days=day))
        backup.prune(data, NIGHT + timedelta(days=day))
    last = NIGHT + timedelta(days=19)
    assert len(backup.backups(data)) == 15 and backup.last_backup(data) == last
    assert not backup.is_due(data, last + timedelta(hours=22))
    assert backup.is_due(data, last + timedelta(hours=23)) and backup.is_due(data, last + timedelta(days=5))
    backup.prune(data, last + timedelta(days=60))
    assert backup.last_backup(data) == last


def test_the_server_saves_alone_and_survives_a_failure(data, monkeypatch):
    monkeypatch.setattr(server, "BACKUP_CHECK_S", 0.02)
    make, calls = backup.make_backup, []

    def flaky(folder):
        calls.append(folder)
        if len(calls) == 1:
            raise OSError("disque plein")
        return make(folder)

    monkeypatch.setattr(server, "make_backup", flaky)
    with TestClient(server.create_app(data)):
        limit = time.monotonic() + 10
        while not backup.backups(data) and time.monotonic() < limit:
            time.sleep(0.02)
        time.sleep(0.2)
    assert len(calls) == 2 and len(backup.backups(data)) == 1


def test_only_the_administrator_sees_the_date_and_a_delay(tmp_path):
    with TestClient(server.create_app(tmp_path, "code-d-installation"), base_url="https://test") as client:
        password = "un mot de passe long"
        client.post("/api/installation", json={"code": "code-d-installation", "email": "a@club.fr", "mot_de_passe": password})
        backup.make_backup(tmp_path, datetime.now(UTC) - timedelta(days=3))
        assert client.get("/api/session").json()["sauvegarde"]["en_retard"] is True
        done = backup.make_backup(tmp_path)
        state = client.get("/api/session").json()["sauvegarde"]
        assert state["en_retard"] is False and datetime.fromisoformat(state["le"]).strftime(backup.NAME) == done.name
        given = client.post("/api/educateurs", json={"email": "b@club.fr"}).json()
        client.post("/api/connexion", json={"email": "b@club.fr", "mot_de_passe": given["mot_de_passe"]})
        assert client.get("/api/session").json()["sauvegarde"] is None
