"""Parcours complet filmé de derrière par un seul téléphone : sprint, slalom, passe dans une porte, tir au but.

Cinq plots tous les 2 m forment une ligne en travers de l'image. Le joueur la longe sans ballon, contourne le dernier plot,
revient en slalom avec le ballon qui l'y attend, passe au sol entre les deux plots de la porte, puis tire un second ballon
posé sur la marque. Le chrono va du premier mouvement à la frappe du tir. Course : comme le slalom.
Passe et tir : comme les tirs.

Le joueur court à côté des plots et il est vu en biais : la limite entre sprint et slalom est lue à 0,2 s près, le temps
total à 0,1 s.
"""

from dataclasses import dataclass, replace
from pathlib import Path
from typing import ClassVar

import numpy as np

from .calibration import LineCalibration
from .shot import SAMPLE_S, SETUPS, STEP_S, Shot, View, find_shots, find_view, moving_blobs, rate
from .slalom import SLALOM_METERS, START_M, TURN_M, moved_cones
from .sprint import ConesNotFound, read_run, rounded
from .tracking import Track, track_player
from .video import VideoError, read_frames, thin

LENGTH_M = SLALOM_METERS[-1]
MARKS = 9  # 4 coins du but, marque de tir, 2 plots de la porte, premier et dernier plots du slalom
SLOWEST_PASS = 3.0  # m/s
CONE_S, PASS_S, SHOT_S = 1.0, 2.0, 1.0  # pénalités : plot déplacé, passe à côté de la porte, point de tir manquant


@dataclass(frozen=True)
class CircuitResult:
    famille: ClassVar[str] = "Parcours"
    familles: ClassVar[dict[str, str]] = {}

    statut: str  # « ok » ou « a_verifier »
    alertes: list[str]
    parcours_s: float | None  # chrono et pénalités ; rien si la passe ou le tir n'a pas été reconnu
    chrono_s: float | None
    penalites_s: float | None
    etape_sprint_s: float
    etape_slalom_s: float
    etape_passe_s: float | None  # du dernier plot à la frappe de la passe
    etape_tir_s: float | None  # de la passe à la frappe du tir
    passe_reussie: bool | None
    plots_deplaces: int | None
    tirs: list[dict]
    depart_video_s: float
    images_par_seconde: float

    def to_dict(self) -> dict:
        return rounded(self)


@dataclass(frozen=True)
class CircuitTrack:
    run: Track
    line: LineCalibration
    view: View  # vers le but
    gate: View  # vers la porte
    gate_pixels: np.ndarray
    passes: list[Shot]
    shots: list[Shot]


def lane(view: View, first, last) -> LineCalibration:
    """Les cinq plots, d'après le premier et le dernier : le sol est connu, donc les autres aussi."""
    ends = np.array([view.ground(first), view.ground(last)])
    length = float(np.linalg.norm(ends[1] - ends[0]))
    if not 0.7 * LENGTH_M < length < 1.3 * LENGTH_M:
        raise VideoError("Les repères du parcours sont mal placés : premier et dernier plots du slalom, à 8 m l'un de l'autre.")
    spots = [[*(ends[0] + (ends[1] - ends[0]) * meters / LENGTH_M), 0] for meters in SLALOM_METERS]
    return LineCalibration.from_cones([tuple(map(float, pixel)) for pixel in view.to_pixel(spots)], SLALOM_METERS)


def _balls(path: Path, view: View, points: np.ndarray, start: float) -> tuple[np.ndarray, list[np.ndarray], list[np.ndarray]]:
    """Ce qui bouge à partir de `start`, là où vont la passe et le tir : d'abord pour la passe, puis pour le tir.

    La passe s'éloigne presque dans l'axe et reste longtemps aux mêmes pixels : son décor est celui de toute la fin du
    parcours. Le ballon du tir attend immobile sur la marque : son décor est celui des secondes voisines.
    """
    samples, area, times, passing, shooting = [], None, [], [], []
    for time, image in thin(read_frames(path), SAMPLE_S):
        if area is None:
            wide, high = view.goal
            edges = view.to_pixel([(side * (wide / 2 + 2.5), 0, z) for side in (-1, 1) for z in (0, high + 2)])
            around = np.concatenate([edges, points])
            left, top = np.maximum(around.min(0) - 120, 0).astype(int)
            right, bottom = np.minimum(around.max(0) + 120, image.shape[1::-1]).astype(int)
            area = np.s_[top:bottom, left:right]
        if time > start - 4 * SAMPLE_S:
            samples.append((time, image[area].copy()))
    whole = np.median([sample for _, sample in samples], axis=0).astype(np.uint8)
    current, scenery = None, None
    for time, image in thin(read_frames(path), STEP_S):
        if time < start:
            continue
        near = int(np.clip(np.searchsorted([at for at, _ in samples], time) - 4, 0, max(0, len(samples) - 9))) // 3 * 3
        if near != current:
            current, scenery = near, np.median([sample for _, sample in samples[near : near + 9]], axis=0).astype(np.uint8)
        times.append(time)
        passing.append(moving_blobs(image[area], whole) + [left, top, 0])
        shooting.append(moving_blobs(image[area], scenery) + [left, top, 0])
    return np.array(times), passing, shooting


def track_circuit(path: Path, marks: list[tuple[float, float]], setup: tuple[float, float, float]) -> CircuitTrack:
    first = next(read_frames(path), None)
    if first is None:
        raise VideoError("La vidéo ne contient aucune image.")
    if len(marks) != MARKS:
        raise VideoError("Les repères du parcours sont incomplets.")
    view = find_view(marks[:5], first[1].shape[:2], setup)
    line = lane(view, *marks[7:])
    run = track_player(path, line)
    done = _slalom_times(run, line)[3]
    gate = view.facing(view.ground(marks[5]), view.ground(marks[6]), view.ground(marks[7]), SLOWEST_PASS)
    if gate.distance < 2:
        raise VideoError("Les repères du parcours sont mal placés : la porte de passe est trop près du slalom.")
    times, passing, shooting = _balls(path, view, np.array(marks[4:]), done - 0.4)
    # Un tir part de la marque ; la passe, d'à côté du premier plot, avant lui.
    shots = [shot for shot in find_shots(times, shooting, view)
             if abs(shot.place[0]) < 1.2 and abs(shot.place[1] - view.distance) < 1.5]
    # La passe est cherchée avant le tir : la suite de l'un ne doit pas passer pour l'autre.
    before = np.count_nonzero(times < shots[-1].start - 0.1) if shots else len(times)
    passes = find_shots(times[:before], passing[:before], gate, rolling=True)
    return CircuitTrack(run, line, view, gate, np.array(marks[5:7]), sorted(passes, key=lambda one: -one.seen)[:1], shots[-1:])


def _slalom_times(track: Track, line: LineCalibration):
    """Course lue sur la ligne de plots, départ, demi-tour et retour au premier plot."""
    run = read_run(track, line, pace=1.0)
    out = run.crossing(TURN_M, run.start)
    return run, run.start, out, run.crossing(0, out + 0.3, back=True)


def measure_circuit(track: CircuitTrack, moved: int | None = None) -> CircuitResult:
    run, start, out, done = _slalom_times(track.run, track.line)
    alerts = run.alerts
    if track.view.error_m > 0.15:
        alerts.append("Les repères ne correspondent pas aux mesures du but et à la distance de tir.")
    if abs(float(np.interp(start, run.t, run.position)) - START_M) > 0.6:
        alerts.append("Départ mal placé : le joueur doit attendre 1 m avant le premier plot.")
    if run.lost_before(done):
        alerts.append("Joueur perdu un instant pendant la course.")
    if not track.passes:
        alerts.append("Passe non reconnue : au sol, vers la porte, sans personne devant.")
    if not track.shots:
        alerts.append("Tir non reconnu : ballon posé sur la marque, but entier visible.")
    kick = None
    if track.passes:
        # Le joueur cache le ballon à la frappe : on remonte sa trajectoire jusqu'au bout du slalom.
        roll = track.passes[0]
        kick = max(done - 0.3, roll.start - max(0.0, track.gate.distance - roll.place[1]) / -roll.speed[1])
    strike = track.shots[0].start if track.shots else None
    inside = abs(track.passes[0].crossing[0]) < track.gate.goal[0] / 2 if track.passes else None
    rated = [rate(shot, track.view.goal) for shot in track.shots]
    total = penalties = None
    if kick is not None and strike is not None:
        total = strike - start
        penalties = CONE_S * (moved or 0) + PASS_S * (not inside) + SHOT_S * (3 - rated[0]["points"])
        if total < 6 or out - start < 1.2:
            alerts.append("Résultat improbable : vérifier les plots et la vidéo.")
    return CircuitResult(
        statut="a_verifier" if alerts else "ok", alertes=alerts, parcours_s=None if total is None else float(total + penalties),
        chrono_s=None if total is None else float(total), penalites_s=penalties, etape_sprint_s=out - start,
        etape_slalom_s=done - out, etape_passe_s=None if kick is None else float(kick - done),
        etape_tir_s=None if total is None else float(strike - kick), passe_reussie=None if inside is None else bool(inside),
        plots_deplaces=moved, tirs=rated, depart_video_s=start, images_par_seconde=run.fps)


def analyse_circuit(path: Path, cones=None, beep_distance_m: float = 0.0, placed=None, category: str = "u12"):
    """Les neuf repères sont toujours placés à la main, sur la caméra ou sur l'image."""
    marks = cones or placed
    if marks is None:
        raise ConesNotFound("Le but, la marque, la porte et le slalom sont à placer.")
    track = track_circuit(path, marks, SETUPS[category])
    # Le joueur parti tirer, plus loin que la ligne, ne cache plus les plots.
    xs, ys = np.array(track.line.cones)[np.argsort(np.array(track.line.cones)[:, 0])].T
    lift = 0.15 * track.line.pixels_per_meter
    near = {time: (x, y, w, h) for time, (x, y, w, h) in track.run.boxes.items() if y + h > np.interp(x + w / 2, xs, ys) - lift}
    start = _slalom_times(track.run, track.line)[1]
    return measure_circuit(track, moved_cones(path, replace(track.run, boxes=near), track.line, start)), track, None
