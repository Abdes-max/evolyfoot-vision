"""Mesures de l'aller-retour avec ballon : départ au plot 0, demi-tour autour du plot 15 m, arrivée au plot 0.

Mêmes quatre plots que le sprint. Le ballon n'est pas suivi : c'est au coach de voir s'il est resté au pied.
"""

from dataclasses import dataclass
from pathlib import Path
from typing import ClassVar

import numpy as np

from .calibration import LineCalibration
from .sprint import follow, read_run, rounded
from .tracking import Track
from .video import VideoError

TURN_M = 14.5  # buste au moins à cette distance : le joueur est allé jusqu'au plot 15 m


@dataclass(frozen=True)
class ShuttleResult:
    famille: ClassVar[str] = "Conduite"
    familles: ClassVar[dict[str, str]] = {"demi_tour_s": "Agilité"}

    statut: str  # « ok » ou « a_verifier »
    alertes: list[str]
    temps_total_s: float
    demi_tour_s: float  # du plot 10 m à l'aller au plot 10 m au retour, comme dans le test « 505 »
    temps_10m_s: float
    vitesse_max_m_s: float
    depart_video_s: float
    images_par_seconde: float
    erreur_plots_m: float

    @property
    def passages(self) -> list[tuple[float, float, str]]:
        return [(self.temps_10m_s, 10, f"10 m : {self.temps_10m_s:.2f} s"),
                (self.temps_10m_s + self.demi_tour_s, 15, f"Demi-tour : {self.demi_tour_s:.2f} s"),
                (self.temps_total_s, 0, f"Total : {self.temps_total_s:.2f} s")]

    def to_dict(self) -> dict:
        return rounded(self)


def measure_shuttle(track: Track, calibration: LineCalibration) -> ShuttleResult:
    run = read_run(track, calibration)
    start, alerts = run.start, run.alerts
    out = run.crossing(10, start)
    back = run.crossing(10, out + 0.5, back=True)
    end = run.crossing(0, back, back=True)
    during = (run.t >= start) & (run.t <= end)
    if run.position[during].max() < TURN_M:
        alerts.append("Demi-tour fait avant le plot 15 m : le joueur doit le contourner.")
    if run.lost_before(end):
        alerts.append("Joueur perdu un instant pendant la course.")
    top_speed = float(np.nanmax(np.abs(run.speed[during])))
    if top_speed > 10 or end - start < 5 or back - out < 1.8:
        alerts.append("Résultat improbable : vérifier les plots et la vidéo.")
    return ShuttleResult(
        statut="a_verifier" if alerts else "ok", alertes=alerts, temps_total_s=end - start, demi_tour_s=back - out,
        temps_10m_s=out - start, vitesse_max_m_s=top_speed, depart_video_s=start, images_par_seconde=run.fps,
        erreur_plots_m=calibration.max_error_m)


def from_start(cones: list[tuple[float, float]], track: Track) -> list[tuple[float, float]]:
    """Aller-retour : remet le plot de départ en premier. Entre l'aller et le retour, le joueur est du côté du demi-tour.

    L'aller et le retour sont les deux traversées les plus rapprochées : rejoindre le départ est suivi d'une attente.
    """
    left, right = cones[1][0], cones[-2][0]
    sides = [(time, x > right) for time, x in zip(track.times, track.torso_x, strict=True) if not left <= x <= right]
    crossings = [(time, side) for (_, before), (time, side) in zip(sides, sides[1:], strict=False) if side != before]
    if len(crossings) < 2:
        raise VideoError("Aller-retour incomplet : filmer du départ jusqu'au retour au premier plot.")
    turn_on_right = min(zip(crossings, crossings[1:], strict=False), key=lambda pair: pair[1][0] - pair[0][0])[0][1]
    return cones if turn_on_right else cones[::-1]


def analyse_shuttle(path: Path, cones: list[tuple[float, float]] | None = None, beep_distance_m: float = 0.0,
                    placed: list[tuple[float, float]] | None = None):
    """Le chrono part au premier mouvement : le bip, s'il y en a un, ne sert qu'à lancer le joueur."""
    track, calibration = follow(path, cones, from_start, placed)
    return measure_shuttle(track, calibration), track, calibration
