"""Saut vertical : hauteurs connues, défauts de geste et de prise de vue. Seule la reconnaissance du joueur est remplacée."""

import pytest
from synthetic import Jumps

from evolyvision import jump
from evolyvision.advice import confidence
from evolyvision.jump import analyse_jumps
from evolyvision.video import VideoError


@pytest.fixture
def measured(tmp_path, monkeypatch):
    monkeypatch.setattr(jump, "detect", Jumps.detect)
    return lambda **scene: analyse_jumps(Jumps(**scene).write(tmp_path / "saut.mp4"))[0]


@pytest.mark.parametrize("scene", [{}, {"heights_cm": (8, 10, 9), "tall_m": 1.2}, {"heights_cm": (32, 45, 38), "tall_m": 1.75},
                                   {"shake": 1.5}])
def test_heights_within_two_centimetres(measured, scene):
    result = measured(**scene)
    truth = Jumps(**scene).heights_cm
    print([one["hauteur_cm"] for one in result.sauts], truth)
    assert [one["hauteur_cm"] for one in result.sauts] == pytest.approx(truth, abs=2)
    assert result.hauteur_cm == pytest.approx(max(truth), abs=2) and result.statut == "ok", result.alertes


@pytest.mark.parametrize("scene, sign, level", [
    ({"tuck": 0.25}, "Genoux pliés", "a_refaire"), ({"arms": 0.4}, "Bras levés", "a_refaire"),
    ({"slow": 3.0, "heights_cm": (20, 22, 20), "pause": 1.6}, "improbable", "a_refaire"),
    ({"heights_cm": (20, 22)}, "Sauts reconnus : 2 sur 3", "a_verifier"), ({"fps": 30.0}, "images/s", "a_verifier")])
def test_bad_jumps_and_videos_are_reported(measured, scene, sign, level):
    result = measured(**scene)
    assert any(sign in alert for alert in result.alertes), result.alertes
    assert confidence(result) == level


def test_only_the_first_three_jumps_count(measured):
    result = measured(heights_cm=(15, 18, 16, 30), pause=2.0)
    assert len(result.sauts) == 3 and result.hauteur_cm == pytest.approx(18, abs=2)


def test_a_small_bounce_after_landing_is_not_a_jump(measured):
    result = measured(heights_cm=(20, 7, 22, 7, 21, 7), pause=0.95)
    assert [one["hauteur_cm"] for one in result.sauts] == pytest.approx([20, 22, 21], abs=2)


def test_without_a_jump_or_a_player_the_video_is_refused(measured, monkeypatch):
    with pytest.raises(VideoError, match="Aucun saut"):
        measured(heights_cm=(), first=4.0)
    monkeypatch.setattr(jump, "detect", lambda image, area=None: {1: jump.np.empty((0, 5))})
    with pytest.raises(VideoError, match="Joueur introuvable"):
        measured()
