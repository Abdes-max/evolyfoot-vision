"""Saut en longueur : longueurs connues, défauts de geste et de prise de vue. Seule la reconnaissance du joueur est remplacée."""

import pytest
from synthetic import Bounds

from evolyvision import broad
from evolyvision.advice import confidence
from evolyvision.sprint import ConesNotFound
from evolyvision.video import VideoError


@pytest.fixture
def measured(tmp_path, monkeypatch):
    monkeypatch.setattr(broad, "detect", Bounds.detect)
    return lambda placed=None, **scene: broad.analyse_broad(Bounds(**scene).write(tmp_path / "saut.mp4"), placed)[0]


def test_three_jumps_within_three_centimetres(measured):
    result = measured(lengths_cm=(120, 140, 95), pause=4.4, first=1.5)
    assert result.longueurs == pytest.approx([120, 140, 95], abs=3)
    assert result.longueur_cm == pytest.approx(max(result.longueurs), abs=0.1)
    assert result.statut == "ok" and confidence(result) == "sur", result.alertes


@pytest.mark.parametrize("scene", [
    {"way": -1}, {"yaw": 0.12}, {"shadow": 0.45}, {"shoe": (40, 40, 40), "ground": (120, 120, 120)}, {"fps": 30.0},
    {"step": 0.3}])
def test_other_views_shoes_and_shadows(measured, scene):
    result = measured(lengths_cm=(150,), first=1.5, pause=2.6, **scene)
    assert result.longueurs == pytest.approx([150], abs=4)
    assert result.alertes == ["Sauts reconnus : 1 sur 3. Attendre 2 s immobile avant chaque saut."]


def test_a_run_up_makes_the_jump_unusable(measured):
    result = measured(lengths_cm=(150,), first=1.5, pause=2.6, run_up=0.3)
    assert any("élan" in alert for alert in result.alertes) and confidence(result) == "a_refaire"


def test_without_a_jump_or_cones_the_video_is_refused(measured):
    with pytest.raises(VideoError, match="Aucun saut"):
        measured(lengths_cm=(), first=2.5)
    with pytest.raises(ConesNotFound):
        measured(lengths_cm=(), first=2.0, cones=False)
    with pytest.raises(VideoError, match="Plots incohérents"):
        x = [place for place, _ in Bounds().cone_pixels()]
        measured(lengths_cm=(140,), first=1.5, pause=2.6, placed=[(x[0], 560), (x[1] + 60, 560), (x[2], 560), (x[3], 560)])
