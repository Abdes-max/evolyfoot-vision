"""Exercices analysés : pour chacun, le type de ses résultats et son analyse."""

from .shuttle import ShuttleResult, analyse_shuttle
from .sprint import SprintResult, analyse_sprint

Result = SprintResult | ShuttleResult
EXERCISES = {"sprint": (SprintResult, analyse_sprint), "aller-retour": (ShuttleResult, analyse_shuttle)}


def read_result(test: dict) -> Result:
    """Résultat d'un test enregistré."""
    return EXERCISES[test["exercice"]][0](**test["mesures"])
