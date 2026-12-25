import numpy as np
import pytest
from synthetic import Scene

from evolyvision.audio import find_beeps, make_beep
from evolyvision.calibration import LineCalibration
from evolyvision.sprint import analyse_sprint
from evolyvision.video import VideoError

SCENES = {
    "standard": Scene(),
    "rapide": Scene(top_speed=9, tau=1.2, reaction=0.2),
    "lent": Scene(top_speed=5, tau=0.6),
    "cadence_variable": Scene(jitter=0.3),
    "vers_la_gauche": Scene(leftward=True),
    "camera_de_biais": Scene(yaw_deg=8),
    "longue_attente": Scene(beep=9),
    "telephone_a_la_main": Scene(shake_px=50),
}


@pytest.mark.parametrize("name", SCENES)
def test_measures_match_known_sprint(name, tmp_path):
    scene = SCENES[name]
    result, *_ = analyse_sprint(scene.write(tmp_path / "s.mp4"), scene.cones)
    gaps = {
        "10m": result.temps_10m_s - scene.split(10),
        "15m": result.temps_15m_s - scene.split(15),
        "reaction": (result.reaction_s or 9) - scene.reaction,
        "depart_%": 100 * (result.vitesse_depart_m_s * scene.split(5) / 5 - 1),
        "max_%": 100 * (result.vitesse_max_m_s / scene.speed_at(15) - 1),
    }
    print(name, {key: round(value, 3) for key, value in gaps.items()}, result.alertes)
    assert result.statut == "ok", result.alertes
    assert all(abs(gaps[key]) <= 0.05 for key in ("10m", "15m", "reaction"))
    assert abs(gaps["depart_%"]) <= 5 and abs(gaps["max_%"]) <= 5


def test_no_sound_keeps_times_without_reaction(tmp_path):
    scene = Scene(sound=False)
    result, *_ = analyse_sprint(scene.write(tmp_path / "s.mp4"), scene.cones)
    assert result.reaction_s is None and result.statut == "a_verifier"
    assert result.temps_10m_s == pytest.approx(scene.split(10), abs=0.05)


def test_30_fps_is_flagged(tmp_path):
    scene = Scene(fps=30)
    result, *_ = analyse_sprint(scene.write(tmp_path / "s.mp4"), scene.cones)
    assert any("images/s" in alert for alert in result.alertes)


def test_false_start_is_flagged(tmp_path):
    scene = Scene(reaction=-0.1)
    result, *_ = analyse_sprint(scene.write(tmp_path / "s.mp4"), scene.cones)
    assert result.reaction_s is None and any("anticipé" in alert for alert in result.alertes)


def test_misplaced_cone_is_refused(tmp_path):
    scene = Scene()
    cones = scene.cones
    cones[1] = (cones[1][0] + 120, cones[1][1])
    with pytest.raises(VideoError, match="Plots incohérents"):
        analyse_sprint(scene.write(tmp_path / "s.mp4"), cones)


def test_calibration_round_trip_and_order():
    calibration = LineCalibration.from_cones(Scene(yaw_deg=10).cones)
    assert calibration.max_error_m < 1e-6
    assert calibration.to_meters(calibration.to_pixel(12)[0]) == pytest.approx(12)
    with pytest.raises(ValueError):
        LineCalibration.from_cones([(0, 0), (200, 0), (100, 0), (300, 0)])


def test_beep_found_in_noise_and_voice_ignored():
    rate = 48000
    rng = np.random.default_rng(0)
    signal = 0.2 * make_beep(1.0, rate)
    signal += rng.normal(0, 0.03, len(signal))
    assert find_beeps(0.0, rate, signal) == [pytest.approx(1.0, abs=0.01)]
    time = np.arange(rate) / rate
    assert find_beeps(0.0, rate, 0.5 * np.sign(np.sin(2 * np.pi * 220 * time))) == []
