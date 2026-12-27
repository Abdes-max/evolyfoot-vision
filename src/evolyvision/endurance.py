"""Endurance : navettes de 20 m à une allure donnée par des bips, pour tout un groupe, sans vidéo.

Test progressif de Léger : 8,5 km/h pendant la première minute, puis 0,5 km/h de plus à chaque minute. L'application joue les
bips et l'éducateur touche le nom du joueur qui s'arrête ; seul le nombre de navettes terminées est enregistré. La même table
est dans `navette.ts`, sur le site et dans l'application.
"""

from dataclasses import dataclass
from typing import ClassVar

from .sprint import rounded

LINE_M, STAGES = 20, 20


def stage_speed(stage: int) -> float:
    """Allure du palier, en km/h."""
    return 8 + stage / 2


def stage_shuttles(stage: int) -> int:
    """Navettes d'un palier, qui dure environ une minute."""
    return int(stage_speed(stage) * 1000 / 60 / LINE_M + 0.5)


MOST = sum(stage_shuttles(stage) for stage in range(1, STAGES + 1))


@dataclass(frozen=True)
class EnduranceResult:
    famille: ClassVar[str] = "Physique"
    familles: ClassVar[dict[str, str]] = {}

    statut: str
    alertes: list[str]
    navettes: int
    palier: int  # dernier palier terminé en entier, 0 si aucun
    vitesse_palier_m_s: float | None
    distance_m: int

    def to_dict(self) -> dict:
        return rounded(self)


def rate_endurance(shuttles: int) -> EnduranceResult:
    left, stage = shuttles, 0
    while stage < STAGES and left >= stage_shuttles(stage + 1):
        stage += 1
        left -= stage_shuttles(stage)
    return EnduranceResult(statut="ok", alertes=[], navettes=shuttles, palier=stage,
                           vitesse_palier_m_s=stage_speed(stage) / 3.6 if stage else None, distance_m=shuttles * LINE_M)
