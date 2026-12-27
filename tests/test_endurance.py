"""Endurance : paliers du test de navettes, enregistrement d'un groupe."""

from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from evolyvision import server
from evolyvision.endurance import MOST, rate_endurance


@pytest.mark.parametrize("shuttles, stage, speed", [
    (6, 0, None), (7, 1, 8.5), (14, 1, 8.5), (15, 2, 9.0), (49, 6, 11.0), (MOST, 20, 18.0)])
def test_only_a_finished_stage_counts(shuttles, stage, speed):
    result = rate_endurance(shuttles)
    assert (result.palier, result.distance_m) == (stage, 20 * shuttles)
    assert result.vitesse_palier_m_s == (speed and pytest.approx(speed / 3.6))


@pytest.fixture
def client(tmp_path):
    with TestClient(server.create_app(tmp_path / "donnees")) as client:
        yield client


def add(client, name, category="u12"):
    return client.post("/api/joueurs", json={"surnom": name, "categorie": category}).json()["id"]


def test_a_group_is_saved_once_and_marked(client):
    ana, leo = add(client, "Ana"), add(client, "Leo")
    body = {"seance": uuid4().hex, "resultats": [{"joueur_id": ana, "navettes": 68}, {"joueur_id": leo, "navettes": 37}]}
    saved = client.post("/api/endurance", json=body)
    assert saved.status_code == 201 and len(saved.json()) == 2
    assert client.post("/api/endurance", json=body).json() == saved.json()  # réseau coupé : l'application renvoie
    player = client.get(f"/api/joueurs/{ana}").json()
    assert [(test["navettes"], test["palier"], test["fiable"]) for test in player["tests"]] == [(68, 7, True)]
    assert next(axis["note"] for axis in player["profil"]["axes"] if axis["id"] == "physique") == 90
    test = client.get(f"/api/tests/{saved.json()[1]}", headers={"Accept-Language": "en"}).json()
    assert {row["cle"]: row["valeur"] for row in test["mesures"]} == {
        "navettes": 37, "vitesse_palier_m_s": pytest.approx(10 / 3.6, abs=0.01), "distance_m": 740}
    assert test["conseil"]["constat"].startswith("First test")


def test_young_players_foreign_players_and_bad_counts_are_refused(client):
    ana, small = add(client, "Ana"), add(client, "Tom", "u8")
    def send(*results, seance=None):
        return client.post("/api/endurance", json={"seance": seance or uuid4().hex, "resultats": [
            {"joueur_id": player, "navettes": count} for player, count in results]}).status_code
    assert send((ana, 20), (small, 10)) == 422 and send((ana, 20), ("inconnu", 10)) == 404
    assert send((ana, 0)) == send((ana, MOST + 1)) == send() == send((ana, 5), seance="x") == 422
    assert client.get(f"/api/joueurs/{ana}").json()["tests"] == []


def test_a_video_cannot_be_sent_for_this_exercise(client):
    ana = add(client, "Ana")
    assert client.post(f"/api/joueurs/{ana}/tests", params={"exercice": "endurance"}, content=b"x").status_code == 422
