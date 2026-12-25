import numpy as np
import pytest
from synthetic import Scene, Shuttle

from evolyvision.shuttle import analyse_shuttle
from evolyvision.video import VideoError

SCENES = {
    "standard": Shuttle(),
    "lent": Shuttle(top_speed=2.8, push=2),
    "rapide": Shuttle(top_speed=6, push=4),
    "vers_la_gauche": Shuttle(leftward=True),
    "camera_de_biais": Shuttle(yaw_deg=5),
    "telephone_a_la_main": Shuttle(shake_px=30),
    "sans_son": Shuttle(sound=False),
}


@pytest.mark.parametrize("name", SCENES)
def test_measures_match_known_shuttle(name, tmp_path):
    scene = SCENES[name]
    result, _, calibration = analyse_shuttle(scene.write(tmp_path / "s.mp4"))  # plots repérés tout seuls, départ en premier
    assert np.abs(np.array(calibration.cones) - scene.cones)[:, 0].max() <= 3
    gaps = {
        "total": result.temps_total_s - scene.finish,
        "demi_tour": result.demi_tour_s - (scene.split(10, back=True) - scene.split(10)),
        "10m": result.temps_10m_s - scene.split(10),
    }
    print(name, {key: round(value, 3) for key, value in gaps.items()}, result.alertes)
    assert result.statut == "ok", result.alertes
    assert all(abs(gap) <= 0.05 for gap in gaps.values())
    assert result.vitesse_max_m_s == pytest.approx(scene.top_speed, rel=0.05)


def test_early_turn_is_flagged(tmp_path):
    scene = Shuttle(turn=13.5)
    result, *_ = analyse_shuttle(scene.write(tmp_path / "s.mp4"), scene.cones)
    assert any("avant le plot 15 m" in alert for alert in result.alertes)


def test_one_way_run_is_refused(tmp_path):
    with pytest.raises(VideoError, match="incomplet"):
        analyse_shuttle(Scene().write(tmp_path / "s.mp4"))
