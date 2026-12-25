import numpy as np
import pytest
from synthetic import Slalom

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
    gap = result.slalom_s - scene.split(8)
    print(name, round(gap, 3), result.plots_deplaces, result.alertes)
    assert np.abs(np.array(calibration.cones) - scene.cones)[:, 0].max() <= 4
    assert result.statut == "ok", result.alertes
    assert abs(gap) <= 0.15  # le joueur passe à 45 cm de la ligne
    assert result.plots_deplaces == (scene.knocked is not None)


def test_invisible_cones_are_not_counted(tmp_path):
    scene = Slalom(visible_cones=False)
    result, *_ = analyse_slalom(scene.write(tmp_path / "s.mp4"), scene.cones)
    assert result.plots_deplaces is None and result.statut == "ok"
