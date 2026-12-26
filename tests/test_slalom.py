import numpy as np
import pytest
from synthetic import Slalom

from evolyvision.exercises import read_result
from evolyvision.slalom import analyse_slalom

SCENES = {
    "standard": Slalom(),
    "lent": Slalom(top_speed=1.6),
    "vers_la_gauche": Slalom(leftward=True),
    "telephone_a_la_main": Slalom(shake_px=30),
    "premier_plot_deplace": Slalom(knocked=0),
    "quatrieme_plot_deplace": Slalom(knocked=3, top_speed=3.2),
}


@pytest.mark.parametrize("name", SCENES)
def test_measures_match_known_slalom(name, tmp_path):
    scene = SCENES[name]
    result, _, calibration = analyse_slalom(scene.write(tmp_path / "s.mp4"))  # plots repérés tout seuls
    gap = result.slalom_s - scene.split(0, back=True)
    out = result.aller_s - scene.split(7.7)
    print(name, round(gap, 3), round(out, 3), result.plots_deplaces, result.alertes)
    assert np.abs(np.array(calibration.cones) - scene.cones)[:, 0].max() <= 4
    assert result.statut == "ok", result.alertes
    assert abs(out) <= 0.2
    assert abs(gap) <= 0.15  # le joueur passe à 45 cm de la ligne
    assert result.plots_deplaces == (scene.knocked is not None)


def test_invisible_cones_are_not_counted(tmp_path):
    scene = Slalom(visible_cones=False)
    result, *_ = analyse_slalom(scene.write(tmp_path / "s.mp4"), scene.cones)
    assert result.plots_deplaces is None and result.statut == "ok"


def test_early_turn_is_reported(tmp_path):
    result, *_ = analyse_slalom(Slalom(turn=8.3).write(tmp_path / "s.mp4"))
    assert any("avant le dernier plot" in alert for alert in result.alertes)


def test_old_one_way_slalom_is_never_compared():
    old = dict(statut="ok", alertes=[], slalom_s=5.0, plots_deplaces=0, depart_video_s=2.9, images_par_seconde=60.0,
               erreur_plots_m=0.01)
    assert read_result({"exercice": "slalom", "mesures": old}).statut == "a_verifier"
    assert read_result({"exercice": "slalom", "mesures": old | {"aller_s": 2.4}}).statut == "ok"
