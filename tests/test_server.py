import itertools
import sqlite3
import threading
import time
from contextlib import closing

import numpy as np
import pytest
from fastapi.testclient import TestClient
from synthetic import Bounds, Juggling, Jumps, Scene, Shuttle, Slalom
from test_juggling import fake_detect
from test_wall import Passes

from evolyvision import broad, juggling, jump, server, wall
from evolyvision.circuit import CircuitResult
from evolyvision.shot import ShotResult
from evolyvision.sprint import ConesNotFound, SprintResult
from evolyvision.store import Store
from evolyvision.video import write_video

FAST = Scene(top_speed=7.6)


def finish(client, url, seconds: float = 120) -> dict:
    limit = time.monotonic() + seconds
    while (test := client.get(url).json())["etape"] == "analyse" and time.monotonic() < limit:
        time.sleep(0.3)
    return test


def wait_video(client, url) -> str:
    """Le résultat arrive d'abord ; la vidéo annotée suit."""
    limit = time.monotonic() + 120
    while (state := client.get(url).json()["video"]) == "preparation" and time.monotonic() < limit:
        time.sleep(0.05)
    return state


def result(**changes) -> dict:
    values = dict(statut="ok", alertes=[], temps_10m_s=2.2, temps_15m_s=2.9, vitesse_max_m_s=7.0, vitesse_depart_m_s=3.6,
                  reaction_s=0.3, depart_video_s=3.0, bip_video_s=2.7, images_par_seconde=60.0, erreur_plots_m=0.01)
    return SprintResult(**values | changes).to_dict()


@pytest.fixture
def client(tmp_path):
    with TestClient(server.create_app(tmp_path / "donnees")) as client:
        yield client
        client.app.state.jobs.wait()  # Python plante s'il se ferme pendant l'écriture d'une vidéo


@pytest.fixture
def player(client):
    return client.post("/api/joueurs", json={"surnom": " Sam ", "categorie": "u12"}).json()


def finished(folder, player_id, test_id, **changes):
    store = Store(folder)
    store.add_test(test_id, player_id)
    store.finish(test_id, result(**changes), None)


def test_results_are_given_in_the_language_of_the_application(client, player, tmp_path):
    finished(tmp_path / "donnees", player["id"], "a", alertes=["Vidéo à 30 images/s : filmer à 60 pour des temps fiables."])
    test = client.get("/api/tests/a", headers={"accept-language": "es"}).json()
    assert test["alertes"] == ["Vídeo a 30 imágenes/s: graba a 60 para tener tiempos fiables."]
    assert {"Velocidad", "Aceleración", "Agilidad"} == {row["famille"] for row in test["mesures"]}


def test_full_sprint_from_upload_to_advice(client, player, tmp_path):
    video = FAST.write(tmp_path / "s.mp4").read_bytes()
    test = client.post(f"/api/joueurs/{player['id']}/tests", content=video).json()
    assert test["etape"] == "analyse"  # plots repérés tout seuls

    url = f"/api/tests/{test['id']}"
    assert client.post(f"{url}/analyse", json={"plots": FAST.cones}).status_code == 409
    test = finish(client, url)
    assert test["etape"] == "termine", test
    values = {row["cle"]: row["valeur"] for row in test["mesures"]}
    assert values["temps_15m_s"] == pytest.approx(FAST.split(15), abs=0.05)
    # Le bip est supposé près du téléphone : le trajet du son est retiré de la réaction.
    assert values["reaction_s"] == pytest.approx(FAST.reaction - server.BEEP_DISTANCE_M / 343, abs=0.05)
    assert test["fiable"] and len(test["conseil"]["exercices"]) == 2
    assert test["confiance"] == "sur" and test["video"] in ("preparation", "prete")
    assert wait_video(client, url) == "prete"
    assert client.get(f"{url}/video").headers["content-type"] == "video/mp4"
    # La vidéo brute est supprimée, la vidéo annotée reste.
    assert [p.name for p in (tmp_path / "donnees" / "tests" / test["id"]).iterdir()] == ["annotee.mp4"]


def test_unseen_cones_are_placed_by_hand(client, player, tmp_path):
    scene = Scene(top_speed=7.6, visible_cones=False)
    test = client.post(f"/api/joueurs/{player['id']}/tests", content=scene.write(tmp_path / "s.mp4").read_bytes()).json()
    url = f"/api/tests/{test['id']}"
    test = finish(client, url)
    assert test["etape"] == "plots" and test["taille_image"] == [1920, 1080]
    assert client.get(f"{url}/image").headers["content-type"] == "image/jpeg"
    assert client.post(f"{url}/analyse", json={"plots": scene.cones}).status_code == 202
    assert finish(client, url)["etape"] == "termine"


def test_measures_are_compared_with_the_player_own_history(client, player, tmp_path):
    folder = tmp_path / "donnees"
    finished(folder, player["id"], "a", temps_15m_s=2.7)
    finished(folder, player["id"], "b", temps_15m_s=3.0)
    finished(folder, player["id"], "douteux", temps_15m_s=1.0, alertes=["Le téléphone semble avoir bougé."])
    finished(folder, player["id"], "c", temps_15m_s=2.8)
    row = lambda test_id: next(m for m in client.get(f"/api/tests/{test_id}").json()["mesures"] if m["cle"] == "temps_15m_s")
    assert row("a")["evolution"] is None and row("a")["part_du_meilleur"] is None
    assert row("b")["evolution"] == "recul"
    assert row("c")["evolution"] == "progrès" and row("c")["ecart"] == 0.2
    assert row("c")["meilleur"] == 2.7 and row("c")["part_du_meilleur"] == pytest.approx(2.7 / 2.8)
    assert row("douteux")["evolution"] is None
    assert client.get("/api/joueurs").json()[0]["dernier_test"]["temps_15m_s"] == 2.8


def test_unreadable_video_is_refused_and_removed(client, player, tmp_path):
    answer = client.post(f"/api/joueurs/{player['id']}/tests", content=b"pas une video")
    assert answer.status_code == 422 and "lisible" in answer.json()["detail"]
    assert not list((tmp_path / "donnees" / "tests").iterdir())


def test_failed_analysis_explains_why_and_can_be_retried(client, player, tmp_path, monkeypatch):
    def refuse(*_):
        raise server.VideoError("Plots incohérents.")
    monkeypatch.setitem(server.EXERCISES, "sprint", (SprintResult, refuse))
    store = Store(tmp_path / "donnees")
    store.add_test("t", player["id"])
    for _ in range(2):
        assert client.post("/api/tests/t/analyse", json={"plots": FAST.cones}).status_code == 202
        limit = time.monotonic() + 10
        while (test := client.get("/api/tests/t").json())["etape"] == "analyse" and time.monotonic() < limit:
            time.sleep(0.02)
        assert (test["etape"], test["erreur"]) == ("echec", "Plots incohérents.")


def test_deleting_a_player_removes_every_file(client, player, tmp_path):
    finished(tmp_path / "donnees", player["id"], "a")
    place = tmp_path / "donnees" / "tests" / "a"
    place.mkdir(parents=True)
    (place / "annotee.mp4").write_bytes(b"x")
    assert client.delete(f"/api/joueurs/{player['id']}").status_code == 204
    assert not place.exists() and client.get("/api/tests/a").status_code == 404
    assert client.get("/api/joueurs").json() == []


def test_deleting_a_team_can_also_delete_its_players(client, player, tmp_path):
    outside = client.post("/api/joueurs", json={"surnom": "Hors équipe", "categorie": "u10"}).json()["id"]
    finished(tmp_path / "donnees", player["id"], "a")
    place = tmp_path / "donnees" / "tests" / "a"
    place.mkdir(parents=True)
    team = {"nom": "U10 A", "categorie": "u10", "joueurs": [player["id"]]}
    kept = client.post("/api/equipes", json=team).json()["id"]
    assert client.delete(f"/api/equipes/{kept}").status_code == 204
    assert len(client.get("/api/joueurs").json()) == 2 and place.exists()
    gone = client.post("/api/equipes", json=team).json()["id"]
    assert client.delete(f"/api/equipes/{gone}?joueurs=true").status_code == 204
    assert [one["id"] for one in client.get("/api/joueurs").json()] == [outside]
    assert not place.exists() and client.get("/api/equipes").json() == []


def test_abandoned_videos_are_purged_and_interrupted_analysis_is_reported(tmp_path):
    store = Store(tmp_path)
    player_id = store.add_player("Sam", "u10")["id"]
    for name in ("a", "b"):
        store.add_test(name, player_id)
    store.start_analysis("a")
    assert Store(tmp_path).test("a")["etape"] == "echec"
    store.finish("b", result(), None)
    store.purge_abandoned(hours=-1)
    assert store.test("a") is None and store.test("b") is not None


def test_failed_videos_are_purged_even_when_nobody_uses_the_application(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "CLEANING_S", 0.02)
    calls = []

    def purge(self):
        calls.append(self)
        if len(calls) == 2:
            raise OSError("une panne ne doit pas arrêter le nettoyage")

    monkeypatch.setattr(Store, "purge_abandoned", purge)
    with TestClient(server.create_app(tmp_path)):
        limit = time.monotonic() + 10
        while len(calls) < 4 and time.monotonic() < limit:
            time.sleep(0.02)
    assert len(calls) >= 4


def test_an_upload_cut_by_a_crash_is_deleted_at_startup(tmp_path):
    store = Store(tmp_path)
    store.add_test("connu", store.add_player("Sam", "u10")["id"])
    for name in ("connu", "coupe"):
        store.test_folder(name).mkdir(parents=True)
        (store.test_folder(name) / "video").write_bytes(b"x")
    server.create_app(tmp_path)
    assert store.test_folder("connu").exists() and not store.test_folder("coupe").exists()


def test_upload_is_refused_when_the_shared_disk_is_nearly_full(client, player, tmp_path, monkeypatch):
    monkeypatch.setattr(server, "FREE_BYTES", 2**80)
    response = client.post(f"/api/joueurs/{player['id']}/tests", content=b"x")
    assert response.status_code == 507 and "place" in response.json()["detail"]
    assert not list((tmp_path / "donnees" / "tests").glob("*"))


@pytest.mark.parametrize("body", [{"surnom": "  ", "categorie": "u12"}, {"surnom": "Sam", "categorie": "u7"}])
def test_invalid_player_is_refused(client, body):
    assert client.post("/api/joueurs", json=body).status_code == 422


def test_beep_is_a_wav_file(client):
    assert client.get("/api/bip.wav").content[:4] == b"RIFF"


def test_ancienne_base_les_tests_deviennent_des_sprints(tmp_path):
    with closing(sqlite3.connect(tmp_path / "application.db")) as db, db:
        db.execute("CREATE TABLE tests (id TEXT PRIMARY KEY, joueur_id TEXT NOT NULL, cree_le TEXT NOT NULL, "
                   "etape TEXT NOT NULL, erreur TEXT, mesures TEXT, conseil TEXT)")
        db.execute("INSERT INTO tests (id, joueur_id, cree_le, etape) VALUES ('t', 'j', '2026-12-25', 'plots')")
    assert Store(tmp_path).test("t")["exercice"] == "sprint"
    assert Store(tmp_path).test("t")["exercice"] == "sprint"  # une seconde ouverture ne change rien


def test_shuttle_uses_the_cones_placed_on_the_camera(client, player, tmp_path):
    finished(tmp_path / "donnees", player["id"], "sprint")
    scene = Shuttle(visible_cones=False)
    plots = [share for x, y in scene.cones for share in (x / 1920, y / 1080)]
    test = client.post(f"/api/joueurs/{player['id']}/tests", params={"exercice": "aller-retour", "plots": plots},
                       content=scene.write(tmp_path / "s.mp4").read_bytes()).json()
    test = finish(client, f"/api/tests/{test['id']}")
    assert test["etape"] == "termine" and test["exercice"] == "aller-retour", test
    rows = {row["cle"]: row for row in test["mesures"]}
    assert set(rows) == {"temps_total_s", "demi_tour_s", "temps_10m_s", "vitesse_max_m_s"}
    assert rows["temps_total_s"]["valeur"] == pytest.approx(scene.finish, abs=0.05)
    assert rows["vitesse_max_m_s"]["evolution"] is None  # jamais comparée à celle d'un sprint
    assert test["fiable"] and "Premier test" in test["conseil"]["constat"]
    summary = client.get("/api/joueurs").json()[0]
    assert summary["dernier_test"]["temps_total_s"] and summary["evolution"] is None


def test_slalom_from_placed_cones_to_result(client, player, tmp_path):
    scene = Slalom(visible_cones=False)
    plots = [share for x, y in scene.cones for share in (x / 1920, y / 1080)]
    test = client.post(f"/api/joueurs/{player['id']}/tests", params={"exercice": "slalom", "plots": plots},
                       content=scene.write(tmp_path / "s.mp4").read_bytes()).json()
    test = finish(client, f"/api/tests/{test['id']}")
    assert test["etape"] == "termine" and test["exercice"] == "slalom", test
    rows = {row["cle"]: row for row in test["mesures"]}
    assert set(rows) == {"slalom_s", "plots_deplaces"} and rows["plots_deplaces"]["valeur"] is None
    assert rows["slalom_s"]["valeur"] == pytest.approx(scene.split(0, back=True), abs=0.15)
    assert client.get("/api/joueurs").json()[0]["dernier_test"]["slalom_s"]
    profile = client.get(f"/api/joueurs/{player['id']}", headers={"Accept-Language": "de"}).json()["profil"]
    axes = {axis["id"]: axis for axis in profile["axes"]}
    assert axes["conduite"]["note"] is not None and axes["conduite"]["libelle"] == "Ballführung" and axes["passe"]["note"] is None
    assert wait_video(client, f"/api/tests/{test['id']}") == "prete"


def test_juggling_needs_no_cones(client, player, tmp_path, monkeypatch):
    scene = Juggling(fps=30)
    times = np.arange(0, scene.finish + 1, juggling.STEP_S)
    monkeypatch.setattr(juggling, "detect", fake_detect(scene, times, missed=0.1))
    path, video = f"/api/joueurs/{player['id']}/tests", scene.write(tmp_path / "j.mp4").read_bytes()
    test = client.post(path, params={"exercice": "jonglage"}, content=video).json()
    test = finish(client, f"/api/tests/{test['id']}")
    assert test["etape"] == "termine", test
    rows = {row["cle"]: row["valeur"] for row in test["mesures"]}
    assert rows == {"touches": len(scene.touches), "serie_max": max(scene.series)}
    assert client.get("/api/joueurs").json()[0]["dernier_test"]["touches"] == len(scene.touches)
    assert wait_video(client, f"/api/tests/{test['id']}") == "prete"
    assert client.get(f"/api/tests/{test['id']}/video").status_code == 200

    # Ballon jamais vu : refus, sans demander de placer des plots.
    monkeypatch.setattr(juggling, "detect", fake_detect(scene, times, missed=1, wrong=0))
    test = client.post(path, params={"exercice": "jonglage"}, content=video).json()
    test = finish(client, f"/api/tests/{test['id']}")
    assert test["etape"] == "echec" and "Ballon introuvable" in test["erreur"] and "taille_image" not in test
    refusal = client.post(f"/api/tests/{test['id']}/analyse", json={"plots": [[1, 1]] * 4})
    assert refusal.status_code == 422 and "sans plots" in refusal.json()["detail"]


def test_jumps_from_upload_to_result(client, player, tmp_path, monkeypatch):
    monkeypatch.setattr(jump, "detect", Jumps.detect)
    test = client.post(f"/api/joueurs/{player['id']}/tests", params={"exercice": "saut"},
                       content=Jumps().write(tmp_path / "s.mp4").read_bytes()).json()
    test = finish(client, f"/api/tests/{test['id']}")
    assert test["etape"] == "termine" and test["confiance"] == "sur", test
    assert [row["cle"] for row in test["mesures"]] == ["hauteur_cm", "moyenne_cm"] and len(test["sauts"]) == 3
    assert test["mesures"][0]["valeur"] == pytest.approx(22, abs=2)
    assert client.get("/api/joueurs").json()[0]["dernier_test"]["hauteur_cm"] == test["mesures"][0]["valeur"]
    axes = client.get(f"/api/joueurs/{player['id']}").json()["profil"]["axes"]
    assert next(axis for axis in axes if axis["id"] == "physique")["note"] > 0
    assert wait_video(client, f"/api/tests/{test['id']}") == "prete"


def test_a_long_jump_from_upload_to_result(client, player, tmp_path, monkeypatch):
    monkeypatch.setattr(broad, "detect", Bounds.detect)
    test = client.post(f"/api/joueurs/{player['id']}/tests", params={"exercice": "saut-longueur"},
                       content=Bounds(lengths_cm=(150,), first=1.5, pause=2.6).write(tmp_path / "s.mp4").read_bytes()).json()
    test = finish(client, f"/api/tests/{test['id']}")
    assert test["etape"] == "termine" and test["confiance"] == "a_verifier", test
    assert test["longueurs"] == [pytest.approx(150, abs=4)]
    assert client.get("/api/joueurs").json()[0]["dernier_test"]["longueur_cm"] == test["mesures"][0]["valeur"]
    assert wait_video(client, f"/api/tests/{test['id']}") == "prete"


def test_wall_passes_from_upload_to_result(client, player, tmp_path, monkeypatch):
    scene = Passes(length=6, seed=3)
    monkeypatch.setattr(wall, "detect", scene.detect(itertools.repeat(0.0), 0, 0))
    test = client.post(f"/api/joueurs/{player['id']}/tests", params={"exercice": "passes"},
                       content=scene.write(tmp_path / "m.mp4").read_bytes()).json()
    test = finish(client, f"/api/tests/{test['id']}")
    assert test["etape"] == "termine", test
    assert [row["cle"] for row in test["mesures"]] == ["passes"]
    assert client.get("/api/joueurs").json()[0]["dernier_test"]["passes"] == test["mesures"][0]["valeur"] >= 2


@pytest.mark.parametrize("query", [{"exercice": "jonglage", "plots": [0.1, 0.5] * 4},
                                   {"exercice": "tir"}, {"plots": [0.1, 0.5]}, {"plots": [2, 0.5] * 4},
                                   {"exercice": "slalom", "plots": [0.1, 0.5] * 4}])
def test_invalid_test_settings_are_refused(client, player, query):
    assert client.post(f"/api/joueurs/{player['id']}/tests", params=query, content=b"x").status_code == 422


def test_results_come_before_annotated_videos(client, player, tmp_path, monkeypatch):
    """Toutes les mesures du groupe d'abord ; une vidéo annotée en échec ne retire pas le résultat."""
    order, gate = [], threading.Event()

    def measure(path, *_):
        gate.wait(10)
        order.append("mesure")
        return SprintResult(**result()), None, None

    def annotated(source, target, *_):
        order.append("video")
        if order.count("video") == 2:
            raise OSError("disque plein")
        target.write_bytes(b"x")

    monkeypatch.setitem(server.EXERCISES, "sprint", (SprintResult, measure))
    monkeypatch.setattr(server, "write_annotated", annotated)
    store, urls = Store(tmp_path / "donnees"), []
    for name in ("a", "b", "c"):
        store.add_test(name, player["id"])
        store.test_folder(name).mkdir(parents=True)
        (store.test_folder(name) / "video").write_bytes(b"brute")
        urls.append(f"/api/tests/{name}")
        assert client.post(f"{urls[-1]}/analyse", json={"plots": FAST.cones}).status_code == 202
    assert sorted(client.get("/api/analyses").json()) == ["a", "b", "c"]
    gate.set()
    assert [finish(client, url)["etape"] for url in urls] == ["termine"] * 3
    assert client.get("/api/analyses").json() == []
    assert [wait_video(client, url) for url in urls] == ["prete", "absente", "prete"]
    assert order == ["mesure"] * 3 + ["video"] * 3
    assert not list((tmp_path / "donnees" / "tests").glob("*/video"))  # aucune vidéo d'origine ne reste


def test_shots_wait_for_the_goal_then_use_the_age_of_the_player(client, player, tmp_path, monkeypatch):
    seen, tries = {}, [{"x": 0.9, "z": 0.2, "points": 3, "vitesse_m_s": 15.0}] * 2
    tries.append({"x": 0, "z": 2, "points": 0, "vitesse_m_s": 15.0})

    def measure(path, cones, beep, placed, category):
        if cones is None:
            raise ConesNotFound("à placer")
        seen.update(cones=len(cones), category=category)
        return ShotResult("ok", [], 6, 2, 15.0, tries, 3.0, 60.0), None, None

    monkeypatch.setitem(server.EXERCISES, "tir-fort", (ShotResult, measure))
    monkeypatch.setattr(server, "write_annotated", lambda source, target, *_: target.write_bytes(b"x"))
    write_video(tmp_path / "v.mp4", ((i / 30, np.full((360, 640, 3), 90, np.uint8)) for i in range(5)))
    sent = client.post(f"/api/joueurs/{player['id']}/tests?exercice=tir-fort", content=(tmp_path / "v.mp4").read_bytes()).json()
    url = f"/api/tests/{sent['id']}"
    waiting = finish(client, url)
    assert waiting["etape"] == "plots" and waiting["taille_image"] == [640, 360]
    assert client.post(f"{url}/analyse", json={"plots": [[1, 1]] * 4}).status_code == 422
    assert client.post(f"{url}/analyse", json={"plots": [[1, 1]] * 5}).status_code == 202
    test = finish(client, url)
    assert seen == {"cones": 5, "category": "u12"} and test["tirs"] == tries and test["conseil"]
    assert {row["cle"]: row["valeur"] for row in test["mesures"]} == {"points": 6, "tirs_cadres": 2, "vitesse_tir_m_s": 15.0}
    axes = {axis["id"]: axis["note"] for axis in client.get(f"/api/joueurs/{player['id']}").json()["profil"]["axes"]}
    assert axes["tir"] == round(0.7 * (50 + 40 * 2 / 3.5) + 0.3 * 58)


def test_circuit_shows_its_stages_its_pass_and_its_own_note(client, player, tmp_path):
    shot = [{"x": 0.9, "z": 0.2, "points": 3, "vitesse_m_s": 15.0}]
    result = CircuitResult("ok", [], 11.5, 11.5, 0.0, 3.4, 5.0, 1.0, 2.1, True, 0, shot, 3.0, 60.0)
    store = Store(tmp_path / "donnees")
    store.add_test("parcours1", player["id"], "parcours")
    store.finish("parcours1", result.to_dict(), None)
    test = client.get("/api/tests/parcours1").json()
    assert test["passe_reussie"] is True and test["tirs"] == shot and test["confiance"] == "sur"
    assert [row["cle"] for row in test["mesures"]][:3] == ["parcours_s", "chrono_s", "penalites_s"]
    detail = client.get(f"/api/joueurs/{player['id']}").json()
    assert detail["tests"][0]["parcours_s"] == 11.5 and detail["profil"]["parcours"]["note"] == 90


def test_original_video_does_not_survive_a_restart(tmp_path):
    store = Store(tmp_path)
    store.add_test("t", store.add_player("Sam", "u10")["id"])
    store.finish("t", result(), None)
    store.test_folder("t").mkdir(parents=True)
    (store.test_folder("t") / "video").write_bytes(b"brute")
    with TestClient(server.create_app(tmp_path)) as client:
        assert client.get("/api/tests/t").json()["video"] == "absente"
    assert not (store.test_folder("t") / "video").exists()


def test_coach_validates_a_doubtful_test_after_watching_its_video(client, player, tmp_path):
    folder, path = tmp_path / "donnees", "/api/tests/doute/validation"
    finished(folder, player["id"], "doute", alertes=["Vidéo à 30 images/s : filmer à 60 pour des temps fiables."])
    finished(folder, player["id"], "refaire", alertes=["Le téléphone semble avoir bougé."])

    def axis():
        axes = client.get(f"/api/joueurs/{player['id']}").json()["profil"]["axes"]
        return next(axis["note"] for axis in axes if axis["id"] == "vitesse")

    assert client.put(path).status_code == 409 and axis() is None  # pas de vidéo à contrôler
    for name in ("doute", "refaire"):
        Store(folder).test_folder(name).mkdir(parents=True)
        (Store(folder).test_folder(name) / "annotee.mp4").write_bytes(b"video")
    assert client.put("/api/tests/refaire/validation").status_code == 409
    assert client.get("/api/tests/doute").json()["validable"]

    test = client.put(path).json()
    assert test["valide"] and test["fiable"] and test["confiance"] == "a_verifier" and test["alertes"]
    assert "Premier test" in test["conseil"]["constat"] and axis() is not None

    # Le test suivant se compare au test validé, sans refus du conseil.
    finished(folder, player["id"], "suivant", alertes=["Vidéo à 30 images/s : filmer à 60 pour des temps fiables."],
             vitesse_max_m_s=6.0)
    Store(folder).test_folder("suivant").mkdir(parents=True)
    (Store(folder).test_folder("suivant") / "annotee.mp4").write_bytes(b"video")
    assert "En recul" in client.put("/api/tests/suivant/validation").json()["conseil"]["constat"]

    test = client.delete(path).json()
    assert not test["valide"] and not test["fiable"] and test["conseil"] is None and test["validable"]


def test_a_test_without_its_main_measure_cannot_be_validated(client, player, tmp_path):
    finished(tmp_path / "donnees", player["id"], "vide", alertes=["Vidéo à 30 images/s : filmer à 60."], vitesse_max_m_s=None)
    place = Store(tmp_path / "donnees").test_folder("vide")
    place.mkdir(parents=True)
    (place / "annotee.mp4").write_bytes(b"video")
    assert client.put("/api/tests/vide/validation").status_code == 409
