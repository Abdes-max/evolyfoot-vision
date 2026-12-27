"""Exercices analysés : pour chacun, le type de ses résultats et son analyse."""

from dataclasses import replace

from .broad import BROAD_METERS, BroadResult, analyse_broad
from .calibration import CONE_METERS
from .circuit import MARKS, CircuitResult, analyse_circuit
from .endurance import EnduranceResult
from .juggling import JugglingResult, analyse_juggling
from .jump import JumpResult, analyse_jumps
from .repeated import RepeatedResult, analyse_repeated
from .shot import ShotResult, analyse_shots
from .shuttle import ShuttleResult, analyse_shuttle
from .slalom import SLALOM_METERS, SlalomResult, analyse_slalom
from .sprint import SprintResult, analyse_sprint
from .wall import WallResult, analyse_wall

Result = SprintResult | ShuttleResult | SlalomResult | JugglingResult | WallResult | ShotResult | CircuitResult | JumpResult \
    | EnduranceResult | BroadResult | RepeatedResult
EXERCISES = {"sprint": (SprintResult, analyse_sprint), "aller-retour": (ShuttleResult, analyse_shuttle),
             "slalom": (SlalomResult, analyse_slalom), "jonglage": (JugglingResult, analyse_juggling),
             "passes": (WallResult, analyse_wall), "tir-fort": (ShotResult, analyse_shots),
             "tir-faible": (ShotResult, analyse_shots), "tir-conduite": (ShotResult, analyse_shots),
             "parcours": (CircuitResult, analyse_circuit), "saut": (JumpResult, analyse_jumps),
             "saut-longueur": (BroadResult, analyse_broad),
             "sprints": (RepeatedResult, analyse_repeated), "endurance": (EnduranceResult, None)}
CONE_COUNTS = {"sprint": len(CONE_METERS), "aller-retour": len(CONE_METERS), "slalom": len(SLALOM_METERS),
               "jonglage": 0, "passes": 0, "tir-fort": 5, "tir-faible": 5, "tir-conduite": 5, "parcours": MARKS,
               "saut": 0, "saut-longueur": len(BROAD_METERS), "sprints": len(CONE_METERS), "endurance": 0}
FILMED = tuple(name for name, (_, analyse) in EXERCISES.items() if analyse)
BY_CATEGORY = ("tir-fort", "tir-faible", "tir-conduite", "parcours")  # le but et la distance dépendent de l'âge
ONE_WAY = "Ancien slalom, en aller simple : il ne se compare pas aux nouveaux."


def read_result(test: dict) -> Result:
    """Résultat d'un test enregistré."""
    result = EXERCISES[test["exercice"]][0](**test["mesures"])
    if isinstance(result, SlalomResult) and result.aller_s is None:
        return replace(result, statut="a_verifier", alertes=[*result.alertes, ONE_WAY])
    return result
