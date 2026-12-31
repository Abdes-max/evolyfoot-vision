"""Import d'une équipe d'EvolyFoot Coach, avec un faux serveur EvolyFoot."""

import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest
from fastapi.testclient import TestClient

from evolyvision import server
from evolyvision.sprint import SprintResult
from evolyvision.store import Store

KYLIAN = {"id": "p1", "firstName": "Kylian", "lastName": "Dupont", "position": "Attaquant", "jerseyNumber": "10",
          "preferredFoot": "Gauche"}
SAM = {"id": "p2", "firstName": "Sam", "lastName": "", "position": None, "jerseyNumber": None, "preferredFoot": None}


def sprint(ten: float, doubts: list[str]) -> dict:
    return SprintResult(statut="a_verifier" if doubts else "ok", alertes=doubts, temps_10m_s=ten, temps_15m_s=2.9,
                        vitesse_max_m_s=7, vitesse_depart_m_s=3.6, reaction_s=0.3, depart_video_s=3, bip_video_s=2.7,
                        images_par_seconde=60, erreur_plots_m=0.01).to_dict()


@pytest.fixture
def evolyfoot(monkeypatch):
    """`reponse` : statut et contenu à rendre ; `codes` : codes reçus."""
    state = {"reponse": (200, {"id": "e1", "name": "FC Horizon", "ageGroup": "U12", "players": [KYLIAN, SAM]}), "codes": []}

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["content-length"])))
            state["codes"].append((self.path, body["code"]))
            state["cle"] = body["ratingsKey"]
            status, body = state["reponse"]
            self.send_response(status)
            self.end_headers()
            self.wfile.write(json.dumps(body).encode())

        def log_message(self, *_):
            pass

    place = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=place.serve_forever, daemon=True).start()
    monkeypatch.setenv("EVOLYFOOT_URL", f"http://127.0.0.1:{place.server_port}")
    yield state
    place.shutdown()
    place.server_close()


@pytest.fixture
def client(tmp_path):
    with TestClient(server.create_app(tmp_path / "donnees")) as client:
        yield client


def import_team(client):
    return client.post("/api/equipes/import", json={"code": "ABCD-2345"})


def players(client) -> dict:
    return {player["surnom"]: player for player in client.get("/api/joueurs").json()}


def test_team_and_players_are_imported(client, evolyfoot):
    done = import_team(client)
    assert done.status_code == 201
    assert evolyfoot["codes"] == [("/api/team/shared", "ABCD-2345")]
    team = {"id": done.json()["id"], "nom": "FC Horizon", "categorie": "u12"}
    assert done.json() == {"id": team["id"], "ajoutes": 2, "mis_a_jour": 0}
    assert client.get("/api/equipes").json() == [team]
    kylian = players(client)["Kylian Dupont"]
    assert {key: kylian[key] for key in ("prenom", "nom", "poste", "numero", "pied", "categorie", "equipe_id")} == {
        "prenom": "Kylian", "nom": "Dupont", "poste": "Attaquant", "numero": "10", "pied": "Gauche", "categorie": "u12",
        "equipe_id": team["id"]}
    assert players(client)["Sam"]["pied"] == ""


def test_a_second_import_updates_without_duplicates_or_loss(client, evolyfoot):
    team_id = import_team(client).json()["id"]
    before = players(client)["Kylian Dupont"]["id"]
    changed = [KYLIAN | {"jerseyNumber": "7"}]
    evolyfoot["reponse"] = (200, {"id": "e1", "name": "FC Horizon 2", "ageGroup": "U13", "players": changed})
    assert import_team(client).json() == {"id": team_id, "ajoutes": 0, "mis_a_jour": 1}
    now = players(client)
    assert now["Kylian Dupont"]["id"] == before and now["Kylian Dupont"]["numero"] == "7"
    assert now["Sam"]["equipe_id"] == team_id  # absent du second envoi : gardé


def test_a_player_created_by_hand_keeps_their_tests(client, evolyfoot, tmp_path):
    mine = client.post("/api/joueurs", json={"surnom": "kylian", "categorie": "u10"}).json()
    Store(tmp_path / "donnees").add_test("t1", mine["id"])
    assert import_team(client).json()["mis_a_jour"] == 1
    kylian = players(client)["Kylian Dupont"]
    assert kylian["id"] == mine["id"] and [test["id"] for test in kylian["tests"]] == ["t1"]


@pytest.mark.parametrize("by_hand, shared", [
    (["Kylian", "Kylian"], [KYLIAN]), (["Kylian"], [KYLIAN, KYLIAN | {"id": "p3", "lastName": "Martin"}])])
def test_a_doubtful_first_name_is_never_merged(client, evolyfoot, by_hand, shared):
    for name in by_hand:
        client.post("/api/joueurs", json={"surnom": name, "categorie": "u12"})
    evolyfoot["reponse"] = (200, {"id": "e1", "name": "FC", "ageGroup": "U12", "players": shared})
    assert import_team(client).json()["ajoutes"] == len(shared)
    assert len(client.get("/api/joueurs").json()) == len(by_hand) + len(shared)


def test_coaches_never_share_an_import(tmp_path):
    store = Store(tmp_path)
    team = {"source": "e1", "nom": "FC", "categorie": "u12"}
    player = {"source": "p1", "prenom": "Kylian", "nom": "", "surnom": "Kylian"}
    first, second = (store.import_team(coach, team, [player]) for coach in ("a", "b"))
    assert first["id"] != second["id"] and second["ajoutes"] == 1
    assert len(store.players("a")) == len(store.players("b")) == 1


@pytest.mark.parametrize("answer, status", [
    ((410, {}), 404), ((500, {}), 502), ((200, {"id": "e1"}), 502),
    ((200, {"id": "e1", "name": "FC", "ageGroup": "U12", "players": [KYLIAN | {"position": "<b>"}]}), 502)])
def test_a_refused_import_changes_nothing(client, evolyfoot, answer, status):
    evolyfoot["reponse"] = answer
    assert import_team(client).status_code == status
    assert client.get("/api/joueurs").json() == client.get("/api/equipes").json() == []


def test_guessing_codes_is_stopped(client, evolyfoot):
    evolyfoot["reponse"] = (410, {})
    answers = [import_team(client).status_code for _ in range(15)]
    assert answers[0] == 404 and answers[-1] == 429


def test_evolyfoot_reads_the_ratings_and_nothing_else(tmp_path, evolyfoot):
    code, password = "code-d-installation", "un mot de passe long"
    with TestClient(server.create_app(tmp_path, code)) as client:
        client.post("/api/installation", json={"code": code, "email": "a@club.fr", "mot_de_passe": password})
        team_id = import_team(client).json()["id"]
        first, player = evolyfoot["cle"], players(client)["Kylian Dupont"]["id"]
        import_team(client)
        key = evolyfoot["cle"]
        store = Store(tmp_path)
        for test_id, ten, doubts in (("a", 1.5, ["Joueur perdu de vue."]), ("b", 1.98, [])):
            store.add_test(test_id, player)
            store.finish(test_id, sprint(ten, doubts), None)
        by_hand = client.post("/api/joueurs", json={"surnom": "Zoé", "categorie": "u12"}).json()["id"]
        client.cookies.clear()

        def read(source, token=key):
            return client.get(f"/api/partage/notes/{source}", headers={"authorization": f"Bearer {token}"})

        notes = read("p1").json()["notes"]
        assert set(notes) == {"vitesse", "acceleration"}
        assert notes["acceleration"] == {"note": 90, "date": store.test("b")["cree_le"]}
        assert read("p2").json() == {"notes": {}}
        assert read(by_hand).status_code == read("inconnu").status_code == 404
        assert read("p1", first).status_code == read("p1", "faux").status_code == 401  # clé de l'import précédent
        assert client.get("/api/partage/notes/p1").status_code == 401
        assert client.get("/api/joueurs", headers={"authorization": f"Bearer {key}"}).status_code == 401
        store.delete_team(team_id)
        assert read("p1").status_code == 401
