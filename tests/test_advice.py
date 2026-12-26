import json
from pathlib import Path

import anthropic
import httpx2
import pytest

from evolyvision import advice
from evolyvision.advice import AdviceError, advise, build_request, compare, confidence, load_exercises
from evolyvision.ai_advice import ask_advice
from evolyvision.juggling import JugglingResult
from evolyvision.render import write_card
from evolyvision.shuttle import ShuttleResult
from evolyvision.slalom import SlalomResult
from evolyvision.sprint import SprintResult
from evolyvision.wall import WallResult


def sprint(**changes) -> SprintResult:
    values = dict(statut="ok", alertes=[], temps_10m_s=2.4, temps_15m_s=3.2, vitesse_max_m_s=6.3,
                  vitesse_depart_m_s=3.3, reaction_s=0.4, depart_video_s=2.9, bip_video_s=2.5,
                  images_par_seconde=60.0, erreur_plots_m=0.001)
    return SprintResult(**values | changes)


ADVICE = {"constat": "Le temps à 10 m passe de 2,50 à 2,40 s.", "priorite": "Accélérer dès les premiers pas.",
          "exercices": [{"id": "motri-u12-haies", "raison": "Fréquence d'appuis avant le sprint."}],
          "a_observer": "Le buste penché au départ.", "prochain_test": "Dans quatre semaines."}


def fake_client(reply=ADVICE, stop_reason="end_turn", status=200):
    """Vrai SDK, réseau simulé : la requête envoyée est donc la vraie."""
    sent = []

    def handle(request):
        sent.append(json.loads(request.content))
        if status != 200:
            return httpx2.Response(status, json={"type": "error", "error": {"type": "x", "message": "non"}})
        content = [{"type": "text", "text": json.dumps(reply, ensure_ascii=False)}] if reply else []
        return httpx2.Response(200, json={
            "id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-6", "content": content,
            "stop_reason": stop_reason, "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}})

    http = anthropic.DefaultHttpxClient(transport=httpx2.MockTransport(handle))
    return anthropic.Anthropic(api_key="test", http_client=http, max_retries=0), sent


def test_changes_below_precision_are_stable():
    rows = {r["mesure"]: r.get("evolution") for r in compare(sprint(), sprint(temps_10m_s=2.5, temps_15m_s=3.22, reaction_s=0.3))}
    assert rows["Temps à 10 m"] == "progrès"
    assert rows["Temps à 15 m"] == "stable"
    assert rows["Réaction au bip"] == "recul"


def test_only_numbers_and_category_are_sent(tmp_path):
    client, sent = fake_client()
    request = build_request(sprint(), sprint(temps_10m_s=2.5), "u12")
    advice = ask_advice(request, client)
    assert set(request) == {"categorie", "premier_test", "mesures", "exercices_disponibles"}
    assert json.loads(sent[0]["messages"][0]["content"]) == request
    schema = json.dumps(sent[0]["output_config"]["format"])
    assert "motri-u12-haies" in schema and "motri-u10" not in schema
    assert advice["statut"] == "a_valider_par_le_coach"
    assert advice["exercices"][0]["titre"] == "Haies basses et sprint"
    write_card(tmp_path / "f.html", sprint(), advice | {"constat": "<script>"})
    page = (tmp_path / "f.html").read_text()
    assert "à valider par le coach" in page and "<script>" not in page


def test_doubtful_sprint_gets_no_advice_but_missing_reaction_does():
    with pytest.raises(AdviceError, match="à vérifier"):
        build_request(sprint(alertes=["Le téléphone semble avoir bougé."]), None, "u10")
    request = build_request(sprint(reaction_s=None, alertes=["Pas de son : réaction non mesurée."]), None, "u10")
    assert request["premier_test"] and len(request["mesures"]) == 4


@pytest.mark.parametrize("options, message", [
    ({"reply": ADVICE | {"constat": "Vitesse de 7,85 m/s."}}, "7,85"),
    ({"reply": ADVICE | {"exercices": [{"id": "invente", "raison": "x"}]}}, "incomplète"),
    ({"reply": None, "stop_reason": "refusal"}, "refusal"),
    ({"reply": None, "stop_reason": "schema_enforcement_failed"}, "schema_enforcement_failed"),
    ({"status": 401}, "clé"),
])
def test_unusable_replies_are_rejected(options, message):
    client, _ = fake_client(**options)
    with pytest.raises(AdviceError, match=message):
        ask_advice(build_request(sprint(), None, "u12"), client)


def test_host_application_can_bring_its_own_catalog(tmp_path):
    catalog = tmp_path / "exercices.json"
    catalog.write_text(json.dumps([{"id": "club-1", "categorie": "u12", "titre": "Relais du club"}]))
    client, _ = fake_client(ADVICE | {"exercices": [{"id": "club-1", "raison": "Départs répétés."}]})
    advice = ask_advice(build_request(sprint(), sprint(temps_10m_s=2.5), "u12", catalog), client)
    assert advice["exercices"][0]["titre"] == "Relais du club"
    with pytest.raises(AdviceError, match="Aucun exercice"):
        build_request(sprint(), None, "u10", catalog)


def rules(category="u12", done=None, **previous):
    return advise(build_request(sprint(), sprint(**previous) if previous else None, category), done)


@pytest.mark.parametrize("previous, exercise, text", [
    ({"vitesse_depart_m_s": 4.0}, "motri-u12-haies", "11,9 km/h contre 14,4"),
    ({"reaction_s": 0.3}, "motri-u12-poursuite", "0,40 s contre 0,30"),
    ({"temps_10m_s": 2.6}, "motri-u12-haies", "En progrès"),
    ({"temps_10m_s": 2.41}, "motri-u12-haies", "Stable"),
    ({}, "motri-u12-haies", "Premier test"),
])
def test_rules_follow_the_trend(previous, exercise, text):
    advice = rules(**previous)
    assert advice["exercices"][0]["id"] == exercise and text in advice["constat"]
    assert advice["statut"] == "a_valider_par_le_coach" and advice["source"] == "regles"


def test_u10_has_no_reaction_exercise_so_the_signal_is_added():
    advice = rules("u10", reaction_s=0.3)
    assert "au signal" in advice["priorite"] and advice["exercices"][0]["id"] == "motri-u10-feux"


def test_u8_shares_the_u10_exercises():
    assert load_exercises("u8") == load_exercises("u10") and rules("u8") == rules("u10")


@pytest.mark.parametrize("category", ["u8", "u14"])
def test_borrowed_exercises_give_way_to_real_ones(category, tmp_path):
    assert all("U12-U13" in exercise["raison"] for exercise in rules("u14")["exercices"])
    catalog = tmp_path / "c.json"
    catalog.write_text(json.dumps([{"id": i, "categorie": i, "titre": i} for i in ("u10", "u12", category)]))
    assert [(e["id"], "adaptation" in e) for e in load_exercises(category, catalog)] == [(category, False)]


@pytest.mark.parametrize("category", ["u8", "u10", "u12", "u14"])
def test_rotation_reaches_every_exercise(category):
    done = []
    for _ in range(8):
        done += [exercise["id"] for exercise in rules(category, done)["exercices"]]
    assert set(done) == {exercise["id"] for exercise in load_exercises(category)}


def test_rules_accept_a_minimal_host_catalog(tmp_path):
    catalog = tmp_path / "c.json"
    catalog.write_text(json.dumps([{"id": "a", "categorie": "u10", "titre": "A"}]))
    assert [e["id"] for e in advise(build_request(sprint(), None, "u10", catalog))["exercices"]] == ["a"]


def test_shuttle_decline_on_the_turn_gives_a_braking_exercise():
    def shuttle(**changes):
        values = dict(statut="ok", alertes=[], temps_total_s=10.0, demi_tour_s=3.5, temps_10m_s=3.0, vitesse_max_m_s=4.5,
                      depart_video_s=3.0, images_par_seconde=60.0, erreur_plots_m=0.01)
        return ShuttleResult(**values | changes)

    first = advise(build_request(shuttle(), None, "u12"))
    assert "demi-tour" in first["priorite"]
    slower = advise(build_request(shuttle(demi_tour_s=3.9), shuttle(), "u12"))
    assert "Demi-tour" in slower["constat"] and "tourner court" in slower["priorite"]
    assert "freinage" in slower["exercices"][0]["raison"]


def test_slalom_advice_works_on_the_ball():
    def slalom(**changes):
        return SlalomResult(**dict(statut="ok", alertes=[], slalom_s=5.0, plots_deplaces=0, depart_video_s=2.9,
                                   images_par_seconde=60.0, erreur_plots_m=0.001) | changes)
    assert "conduite du ballon" in advise(build_request(slalom(), None, "u10"))["priorite"]
    advice = advise(build_request(slalom(slalom_s=4.9, plots_deplaces=2), slalom(), "u10"))
    assert "Plots déplacés : 2 contre 0" in advice["constat"] and "slalom" not in advice["constat"]


def test_juggling_advice():
    def juggled(touches, best):
        return JugglingResult(statut="ok", alertes=[], touches=touches, serie_max=best, depart_video_s=4.0, images_par_seconde=60)
    assert "Jongler" in advise(build_request(juggled(20, 8), None, "u10"))["priorite"]
    advice = advise(build_request(juggled(28, 9), juggled(20, 8), "u10"))
    assert "En progrès. Touches en 30 s : 28 contre 20." in advice["constat"]
    advice = advise(build_request(juggled(12, 8), juggled(20, 8), "u10"))
    assert "En recul" in advice["constat"] and "Jongler" in advice["priorite"] and advice["exercices"]


def test_wall_passes_advice():
    def passed(passes):
        return WallResult(statut="ok", alertes=[], passes=passes, depart_video_s=4.0, images_par_seconde=60)
    assert "contre un mur" in advise(build_request(passed(14), None, "u10"))["priorite"]
    advice = advise(build_request(passed(14), passed(18), "u12"))
    assert "Passes en 30 s : 14 contre 18" in advice["constat"] and "contre un mur" in advice["priorite"]


@pytest.mark.parametrize("alerts, expected", [
    ([], "sur"),
    (["Pas de son : réaction non mesurée."], "sur"),
    (["Vidéo à 30 images/s : filmer à 60 pour des temps fiables."], "a_verifier"),
    (["Joueur perdu un instant pendant la course."], "a_verifier"),
    (["Joueur perdu un instant pendant la course.", "Le téléphone semble avoir bougé."], "a_refaire"),
    (["Résultat improbable : vérifier les plots et la vidéo."], "a_refaire"),
])
def test_confidence(alerts, expected):
    assert confidence(sprint(alertes=alerts)) == expected


def test_alerts_that_call_for_a_new_try_still_exist():
    """Les alertes sont reconnues à leurs mots : les reformuler sans changer REDO les déclasserait."""
    sources = [path for path in Path(advice.__file__).parent.glob("*.py") if path.name != "advice.py"]
    code = "".join(path.read_text(encoding="utf-8") for path in sources)
    assert all(sign in code for sign in advice.REDO)
