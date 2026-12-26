"""Mesures du slalom avec ballon : cinq plots tous les 2 m, aller-retour.

Départ immobile 1 m avant le premier plot, demi-tour autour du dernier ; le chrono s'arrête quand le buste repasse le
premier. Le joueur passe à côté des plots, donc plus près ou plus loin du téléphone qu'eux : le temps est juste à 0,15 s
près. Les touches ne sont pas comptées.
"""

from dataclasses import dataclass, replace
from pathlib import Path
from typing import ClassVar

import cv2
import numpy as np

from .calibration import LineCalibration
from .cones import COLOUR_GAP, VIVID
from .shuttle import from_start
from .sprint import follow, read_run, rounded
from .stabilise import steady_frames
from .tracking import Track

SLALOM_METERS = (0.0, 2.0, 4.0, 6.0, 8.0)
START_M = -1.0
TURN_M = 7.7  # buste au moins à cette distance : le joueur est allé jusqu'au dernier plot
SAMPLES = 7  # images comparées avant et après le passage


@dataclass(frozen=True)
class SlalomResult:
    famille: ClassVar[str] = "Conduite"
    familles: ClassVar[dict[str, str]] = {}

    statut: str  # « ok » ou « a_verifier »
    alertes: list[str]
    slalom_s: float
    plots_deplaces: int | None  # rien si les plots ne se voient pas assez
    depart_video_s: float
    images_par_seconde: float
    erreur_plots_m: float
    aller_s: float | None = None  # au dernier plot ; absent des tests en aller simple, avant le 26 décembre 2026

    @property
    def passages(self) -> list[tuple[float, float, str]]:
        return [(self.aller_s, 8, f"Aller : {self.aller_s:.2f} s"), (self.slalom_s, 0, f"Slalom : {self.slalom_s:.2f} s")]

    def to_dict(self) -> dict:
        return rounded(self)


def moved_cones(path: Path, track: Track, calibration: LineCalibration, start: float) -> int | None:
    """Plots qui ne sont plus à leur place après le passage du joueur, comparés aux images juste avant son départ."""
    ppm = calibration.pixels_per_meter
    half, places = int(0.3 * ppm), [(int(x), int(y)) for x, y in calibration.cones]

    def near(x: int, margin: float) -> list[float]:
        return [time for time, (left, _, w, _) in track.boxes.items() if left - margin * ppm < x < left + w + margin * ppm]

    waiting = set(track.frame_times[track.frame_times < start][-SAMPLES:].tolist())
    wanted = [[], []]  # pour chaque plot, les instants d'avant et d'après
    for x, _ in places:
        passing = near(x, 1.0)  # le ballon peut suivre le joueur : 1 m libre
        if not passing or max(passing) < start:
            return None
        wanted[0].append(waiting - set(near(x, 0.4)))
        wanted[1].append(set(track.frame_times[track.frame_times > max(passing)][-SAMPLES:].tolist()))
    if not all(times for side in wanted for times in side):
        return None
    views: dict = {}
    for time, image in steady_frames(path, track.camera):
        for side in (0, 1):
            for index, (x, y) in enumerate(places):
                if time in wanted[side][index]:
                    patch = image[max(0, y - half) : y + half, max(0, x - half) : x + half]
                    colour = cv2.cvtColor(patch, cv2.COLOR_BGR2LAB)[:, :, 1:].astype(np.float32)
                    views.setdefault((side, index), []).append(colour)
    moved = 0
    for index in range(len(places)):
        before, after = (np.median(views[side, index], axis=0) for side in (0, 1))
        ground = np.median(before.reshape(-1, 2), axis=0)
        cone = (np.linalg.norm(before - ground, axis=2) > COLOUR_GAP) & (np.linalg.norm(before - 128, axis=2) > VIVID)
        if cone.sum() < 0.002 * ppm**2:
            return None
        kept = np.linalg.norm(after - before, axis=2)[cone] < COLOUR_GAP
        moved += bool(kept.mean() < 0.5)
    return moved


def measure_slalom(track: Track, calibration: LineCalibration) -> SlalomResult:
    run = read_run(track, calibration, pace=1.0)
    start, alerts = run.start, run.alerts
    run.crossing(SLALOM_METERS[0], start)
    turn = float(run.t[run.t > start][np.argmax(run.position[run.t > start])])
    end = run.crossing(SLALOM_METERS[0], turn, back=True)
    if run.position.max() < TURN_M:
        alerts.append("Demi-tour fait avant le dernier plot : le joueur doit le contourner.")
        out = turn
    else:
        out = run.crossing(TURN_M, start)
    if abs(float(np.interp(start, run.t, run.position)) - START_M) > 0.6:
        alerts.append("Départ mal placé : le joueur doit attendre 1 m avant le premier plot.")
    if run.lost_before(end):
        alerts.append("Joueur perdu un instant pendant la course.")
    if end - start < 4:
        alerts.append("Résultat improbable : vérifier les plots et la vidéo.")
    return SlalomResult(
        statut="a_verifier" if alerts else "ok", alertes=alerts, slalom_s=end - start, plots_deplaces=None,
        depart_video_s=start, images_par_seconde=run.fps, erreur_plots_m=calibration.max_error_m, aller_s=out - start)


def analyse_slalom(path: Path, cones: list[tuple[float, float]] | None = None, beep_distance_m: float = 0.0,
                   placed: list[tuple[float, float]] | None = None):
    """Le chrono part au premier mouvement : le bip, s'il y en a un, ne sert qu'à lancer le joueur."""
    track, calibration = follow(path, cones, from_start, placed, SLALOM_METERS)
    result = measure_slalom(track, calibration)
    moved = moved_cones(path, track, calibration, result.depart_video_s)
    return replace(result, plots_deplaces=moved), track, calibration
