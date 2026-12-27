"""Sprints répétés : 6 fois 15 m, en aller puis en retour, un départ toutes les 25 s. Ce que le joueur perd avec la fatigue.

La vidéo dure plus de deux minutes. Un premier passage rapide trouve les courses ; seuls ces moments sont ensuite étudiés, comme
des sprints ordinaires.
"""

from dataclasses import dataclass
from pathlib import Path
from typing import ClassVar

import cv2
import numpy as np

from .calibration import CONE_METERS, LineCalibration
from .cones import cones_in_video
from .sprint import ConesNotFound, _settle, follow, in_running_order, read_run, rounded
from .tracking import Track, _region
from .video import Clip, VideoError, read_frames

SPRINTS = 6
SCAN_S = 0.1
PACE = 2.5  # m/s : le joueur qui revient se placer marche ou trottine moins vite
BEFORE_S, AFTER_S = 4.5, 2.2  # du joueur immobile, avant le milieu du parcours, jusqu'après le dernier plot
REST_S = (14.0, 32.0)
MARGIN_M = 0.7  # le départ se prend à un plot, à cette distance près


@dataclass(frozen=True)
class RepeatedResult:
    famille: ClassVar[str] = "Physique"
    familles: ClassVar[dict[str, str]] = {}

    statut: str  # « ok » ou « a_verifier »
    alertes: list[str]
    perte_pct: float
    sprint_moyen_s: float
    meilleur_sprint_s: float
    temps_sprints_s: list[float]  # dans l'ordre
    depart_video_s: float
    images_par_seconde: float
    erreur_plots_m: float

    def to_dict(self) -> dict:
        return rounded(self)


@dataclass(frozen=True)
class Dash:
    start: float
    lasted: float
    track: Track
    line: LineCalibration  # dans le sens de cette course


@dataclass(frozen=True)
class RepeatedTrack:
    dashes: list[Dash]
    alerts: list[str]
    fps: float


def find_dashes(path: Path, line: LineCalibration) -> list[tuple[float, float, int]]:
    """Traversées rapides du milieu du parcours : début, fin et sens. Ce qui bouge d'une image à l'autre donne la place."""
    times, places, previous, region = [], [], None, None
    for time, image in read_frames(path, SCAN_S):
        region = region or _region(line, image.shape[0])
        gray = cv2.cvtColor(image[region], cv2.COLOR_BGR2GRAY)
        small = cv2.GaussianBlur(cv2.resize(gray, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA), (5, 5), 0)
        if previous is not None:
            columns = (cv2.absdiff(small, previous) > 14).sum(axis=0)
            if columns.sum() > 0.01 * (line.pixels_per_meter / 4) ** 2:
                middle = int(np.searchsorted(np.cumsum(columns), columns.sum() / 2))
                times.append(time)
                places.append(float(line.to_meters(4 * middle)))
        previous = small
    first, last = line.meters[0] + 3.5, line.meters[-1] - 3.5
    found: list[list[int]] = []
    for index, place in enumerate(places):
        if first < place < last:
            if found and times[index] - times[found[-1][-1]] < 0.35:
                found[-1].append(index)
            else:
                found.append([index])
    dashes = []
    for group in found:
        t, m = np.array(times)[group], np.array(places)[group]
        if len(group) < 4 or np.ptp(m) < 0.6 * (last - first):
            continue
        speed = float(np.polyfit(t, m, 1)[0])
        if abs(speed) > PACE:
            dashes.append((float(t[0]), float(t[-1]), int(np.sign(speed))))
    return dashes


def _cones(path: Path, cones: list | None, placed: list | None) -> tuple[list[tuple[float, float]], list[str]]:
    """Les plots, cherchés au début de la vidéo : le téléphone est posé, ils n'en bougent plus."""
    if cones is not None:
        return cones, []
    found, notes = cones_in_video(Clip(path, 0.0, 12.0), {}), []
    if placed:
        found, notes = _settle(found, placed)
    if found is None:
        raise ConesNotFound(f"Les {len(CONE_METERS)} plots n'ont pas été reconnus automatiquement.")
    return found, notes


def track_dashes(path: Path, cones: list | None, placed: list | None) -> RepeatedTrack:
    found, alerts = _cones(path, cones, placed)
    line = LineCalibration.from_cones(found)
    dashes, fps = [], []
    for begin, end, way in find_dashes(path, line):
        if len(dashes) == SPRINTS:
            break
        clip = Clip(path, max(0.0, begin - BEFORE_S), end + AFTER_S)
        try:
            track, own = follow(clip, found if way > 0 else found[::-1], in_running_order)
            run = read_run(track, own)
            finish = run.crossing(own.meters[-1], run.start)
        except VideoError:
            continue  # une course illisible manquera au compte, signalé plus bas
        alerts += run.alerts
        if run.lost_before(finish):
            alerts.append("Joueur perdu un instant pendant la course.")
        if abs(float(np.interp(run.start, run.t, run.position))) > MARGIN_M:
            alerts.append("Départ mal placé : repartir du plot à chaque sprint.")
        dashes.append(Dash(run.start, finish - run.start, track, own))
        fps.append(run.fps)
    if not dashes:
        raise VideoError("Aucun sprint reconnu : filmer les 4 plots et le joueur en entier, téléphone posé.")
    return RepeatedTrack(dashes, list(dict.fromkeys(alerts)), float(np.median(fps)))


def measure_dashes(track: RepeatedTrack) -> RepeatedResult:
    dashes, alerts = track.dashes, list(track.alerts)
    lasted = np.array([dash.lasted for dash in dashes])
    # Deux sprints de chaque côté : un seul départ raté fausserait la perte.
    side = min(2, len(lasted) // 2) or 1
    loss = 100 * (lasted[-side:].mean() / lasted[:side].mean() - 1)
    rests = [after.start - before.start - before.lasted for before, after in zip(dashes, dashes[1:], strict=False)]
    if len(dashes) < SPRINTS:
        alerts.append(f"Sprints reconnus : {len(dashes)} sur 6. Filmer du premier départ à la dernière arrivée.")
    elif not all(REST_S[0] < rest < REST_S[1] for rest in rests):
        alerts.append("Repos irrégulier : attendre environ 20 s entre deux sprints.")
    if loss < -4:
        alerts.append("Premiers sprints retenus : courir à fond dès le premier.")
    if lasted.min() < 2:
        alerts.append("Résultat improbable : vérifier les plots et la vidéo.")
    return RepeatedResult(
        statut="a_verifier" if alerts else "ok", alertes=alerts, perte_pct=float(loss), sprint_moyen_s=float(lasted.mean()),
        meilleur_sprint_s=float(lasted.min()), temps_sprints_s=[round(float(one), 2) for one in lasted],
        depart_video_s=dashes[0].start, images_par_seconde=track.fps,
        erreur_plots_m=max(dash.line.max_error_m for dash in dashes))


def analyse_repeated(path: Path, cones=None, beep_distance_m: float = 0.0, placed=None):
    """Chaque temps part du premier mouvement : le bip ne sert qu'à lancer le joueur."""
    track = track_dashes(path, cones, placed)
    return measure_dashes(track), track, track.dashes[0].line
