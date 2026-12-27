"""Sprints répétés : six courses dans une seule longue vidéo, en aller puis en retour."""

from types import SimpleNamespace

import av
import pytest
from fastapi.testclient import TestClient
from synthetic import Dashes
from test_server import finish, wait_video

from evolyvision import server
from evolyvision.repeated import Dash, RepeatedTrack, measure_dashes


def test_six_sprints_from_upload_to_result(tmp_path):
    scene = Dashes()
    video = scene.write(tmp_path / "s.mp4").read_bytes()
    with TestClient(server.create_app(tmp_path / "donnees")) as client:
        player = client.post("/api/joueurs", json={"surnom": "Sam", "categorie": "u12"}).json()["id"]
        url = f"/api/joueurs/{player}/tests"
        refusal = client.post(url, content=video)
        assert refusal.status_code == 422 and "trop longue" in refusal.json()["detail"]  # un autre exercice reste court

        test = client.post(url, params={"exercice": "sprints"}, content=video).json()
        test = finish(client, f"/api/tests/{test['id']}", 300)
        assert test["etape"] == "termine", test
        assert test["sprints"] == pytest.approx(scene.truth, abs=0.04)
        measures = {row["cle"]: row["valeur"] for row in test["mesures"]}
        assert measures["perte_pct"] == pytest.approx(8.3, abs=1)
        assert client.get("/api/joueurs").json()[0]["dernier_test"]["sprint_moyen_s"] == measures["sprint_moyen_s"]

        assert wait_video(client, f"/api/tests/{test['id']}") == "prete"
        with av.open(str(tmp_path / "donnees" / "tests" / test["id"] / "annotee.mp4")) as shown:
            assert 25 < shown.duration / av.time_base < 40  # les repos sont retirés
        client.app.state.jobs.wait()


def measured(lasted, every=25.0, alerts=()):
    line = SimpleNamespace(max_error_m=0.01)
    dashes = [Dash(3 + index * every, one, None, line) for index, one in enumerate(lasted)]
    return measure_dashes(RepeatedTrack(dashes, list(alerts), 60.0))


def test_the_loss_compares_the_first_two_sprints_with_the_last_two():
    result = measured([3.0, 3.0, 3.1, 3.2, 3.3, 3.3])
    assert result.statut == "ok" and result.perte_pct == pytest.approx(10)
    assert (result.sprint_moyen_s, result.meilleur_sprint_s) == (pytest.approx(3.15), 3.0)


@pytest.mark.parametrize("scene, alert", [
    (dict(lasted=[3.0] * 5), "Sprints reconnus : 5 sur 6"),
    (dict(lasted=[3.0]), "Sprints reconnus : 1 sur 6"),
    (dict(lasted=[3.0] * 6, every=45), "Repos irrégulier"),
    (dict(lasted=[3.4, 3.4, 3.2, 3.2, 3.1, 3.1]), "Premiers sprints retenus"),
    (dict(lasted=[1.5] * 6), "improbable"),
])
def test_doubtful_series_are_flagged(scene, alert):
    result = measured(**scene)
    assert result.statut == "a_verifier" and any(alert in text for text in result.alertes)
