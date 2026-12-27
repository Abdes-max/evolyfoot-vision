"""Notes sur 100 : barème, période récente, axe non testé, saisons."""

from types import SimpleNamespace

import pytest

from evolyvision.advice import CATEGORIES, QUALITIES
from evolyvision.circuit import CircuitResult
from evolyvision.exercises import EXERCISES
from evolyvision.scores import AXES, SCALE, profile, score


def sprint(date, top=6.6, ten=2.06):
    return date, "sprint", SimpleNamespace(vitesse_max_m_s=top, temps_10m_s=ten)


def one(date, exercise, **values):
    return date, exercise, SimpleNamespace(**values)


FULL = [sprint("2026-12-01T10:00:00+00:00"), one("2026-12-01T10:05:00+00:00", "jonglage", touches=10),
        one("2026-12-01T10:10:00+00:00", "passes", passes=20)]


def notes(result):
    return {axis["id"]: axis["note"] for axis in result["axes"]}


def test_scale_covers_every_measure_category_and_age():
    for _, quality, sources in AXES.values():
        assert quality in QUALITIES
        for exercise, key in ((name, key) for name, weights in sources for key in weights):
            assert key in EXERCISES[exercise][0].__dataclass_fields__ and set(SCALE[key]) == set(CATEGORIES)
    for ages in SCALE.values():
        fifties = [ages[age][0] for age in CATEGORIES]
        assert fifties in (sorted(fifties), sorted(fifties, reverse=True))  # plus exigeant avec l'âge


@pytest.mark.parametrize("value, expected", [(2.24, 50), (1.98, 90), (2.11, 70), (9, 0), (1.5, 100)])
def test_score_follows_the_scale(value, expected):
    assert score("temps_10m_s", value, "u12") == pytest.approx(expected)


def test_untested_axis_stays_empty_and_overall_waits_for_four_axes():
    assert profile([], "u10")["note"] is None and profile([], "u10")["priorite"] is None
    result = profile(FULL[:2], "u10")
    assert notes(result) == {"vitesse": 90, "acceleration": 90, "agilite": None, "conduite": None, "technique": 50, "passe": None,
                             "tir": None, "physique": None}
    assert result["note"] is None
    result = profile(FULL, "u10")
    assert result["note"] == 80 and result["priorite"]["axe"] == "technique" and result["note_precedente"] is None


def test_best_of_the_same_period_counts_but_a_later_drop_shows():
    retake = sprint("2026-12-03T10:00:00+00:00", ten=2.33)
    assert notes(profile([*FULL, retake], "u10"))["acceleration"] == 90
    later = sprint("2027-01-15T10:00:00+00:00", ten=2.33)
    result = profile([*FULL, later], "u10")
    assert notes(result)["acceleration"] == 50
    assert {axis["id"]: axis["precedente"] for axis in result["axes"]}["acceleration"] == 90
    assert [point["notes"]["acceleration"] for point in result["courbe"]] == [90, 50]


def test_dribbling_averages_its_two_exercises():
    tests = [one("2026-12-01T10:00:00+00:00", "slalom", slalom_s=10.5),
             one("2026-12-02T10:00:00+00:00", "aller-retour", temps_total_s=10.9, demi_tour_s=3.6)]
    assert notes(profile(tests, "u10"))["conduite"] == 70


def test_seasons_run_from_august_to_july():
    again = [(date.replace("2026-12", "2027-08"), exercise, result) for date, exercise, result in FULL]
    better = [again[0], one(again[1][0], "jonglage", touches=35), again[2]]
    seasons = profile([*FULL, *better], "u10")["saisons"]
    assert [(season["saison"], season["tests"], season["note"], season["ecart"]) for season in seasons] == [
        ("2027-2028", 3, 90, 10), ("2026-2027", 3, 80, None)]


def test_shots_count_precision_first_and_compare_both_feet():
    day = "2026-12-01T10:0{}:00+00:00"
    strong = one(day.format(0), "tir-fort", points=7, vitesse_tir_m_s=11.5)
    weak = one(day.format(1), "tir-faible", points=3.5, vitesse_tir_m_s=None)
    assert profile([strong], "u10")["pieds"] is None and notes(profile([strong], "u10"))["tir"] == 78
    result = profile([strong, weak], "u10")
    assert result["pieds"] == {"fort": 78, "faible": 50} and notes(result)["tir"] == 64


def test_circuit_has_its_own_note_beside_the_axes():
    def circuit(seconds):
        return CircuitResult("ok", [], seconds, seconds, 0.0, 3.0, 4.0, 1.0, 1.5, True, 0, [], 2.0, 60.0)

    tests = [("2026-09-01T10:00:00", "parcours", circuit(15.5)), ("2026-12-01T10:00:00", "parcours", circuit(12.0)),
             ("2026-12-02T10:00:00", "parcours", circuit(11.5)), ("2026-12-03T10:00:00", "parcours", circuit(None))]
    result = profile(tests, "u12")
    assert result["parcours"] == {"temps_s": 11.5, "note": 90, "precedente": 50}
    assert result["note"] is None and all(axis["note"] is None for axis in result["axes"])
    assert profile([], "u12")["parcours"] is None
