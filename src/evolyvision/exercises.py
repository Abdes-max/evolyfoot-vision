"""Exercices analysés : pour chacun, le type de ses résultats et son analyse."""

from .calibration import CONE_METERS
from .shuttle import ShuttleResult, analyse_shuttle
from .slalom import SLALOM_METERS, SlalomResult, analyse_slalom
from .sprint import SprintResult, analyse_sprint

Result = SprintResult | ShuttleResult | SlalomResult
EXERCISES = {"sprint": (SprintResult, analyse_sprint), "aller-retour": (ShuttleResult, analyse_shuttle),
             "slalom": (SlalomResult, analyse_slalom)}
CONE_COUNTS = {"sprint": len(CONE_METERS), "aller-retour": len(CONE_METERS), "slalom": len(SLALOM_METERS)}


def read_result(test: dict) -> Result:
    """Résultat d'un test enregistré."""
    return EXERCISES[test["exercice"]][0](**test["mesures"])
