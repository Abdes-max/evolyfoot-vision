"""Exercices analysés : pour chacun, le type de ses résultats et son analyse."""

from dataclasses import replace

from .calibration import CONE_METERS
from .juggling import JugglingResult, analyse_juggling
from .shuttle import ShuttleResult, analyse_shuttle
from .slalom import SLALOM_METERS, SlalomResult, analyse_slalom
from .sprint import SprintResult, analyse_sprint
from .wall import WallResult, analyse_wall

Result = SprintResult | ShuttleResult | SlalomResult | JugglingResult | WallResult
EXERCISES = {"sprint": (SprintResult, analyse_sprint), "aller-retour": (ShuttleResult, analyse_shuttle),
             "slalom": (SlalomResult, analyse_slalom), "jonglage": (JugglingResult, analyse_juggling),
             "passes": (WallResult, analyse_wall)}
CONE_COUNTS = {"sprint": len(CONE_METERS), "aller-retour": len(CONE_METERS), "slalom": len(SLALOM_METERS),
               "jonglage": 0, "passes": 0}
ONE_WAY = "Ancien slalom, en aller simple : il ne se compare pas aux nouveaux."


def read_result(test: dict) -> Result:
    """Résultat d'un test enregistré."""
    result = EXERCISES[test["exercice"]][0](**test["mesures"])
    if isinstance(result, SlalomResult) and result.aller_s is None:
        return replace(result, statut="a_verifier", alertes=[*result.alertes, ONE_WAY])
    return result
