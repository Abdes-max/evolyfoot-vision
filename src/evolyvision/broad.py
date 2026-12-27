"""Saut en longueur sans élan : de la pointe des pieds au départ au talon le plus en arrière à la réception.

Quatre plots alignés, à 0, 1, 4 et 5 m, donnent l'échelle ; le joueur saute sur leur ligne, dans les 3 m libres du milieu.
Les pieds sont ce qui diffère du même coin de sol vide : la zone de départ se vide pendant le saut, celle de réception l'est
avant. Les ombres au sol gardent la couleur du terrain et sont écartées.
"""

from dataclasses import dataclass, replace
from pathlib import Path
from typing import ClassVar

import cv2
import numpy as np

from .calibration import LineCalibration
from .cones import cones_in_video
from .detection import PERSON, detect
from .sprint import ConesNotFound, _settle, rounded
from .stabilise import camera_motion, steady_frames
from .video import VideoError

BROAD_METERS = (0.0, 1.0, 4.0, 5.0)
JUMPS = 3
LONGEST_S = 45.0  # au-delà, la suite de la vidéo est ignorée
SCAN_S = 0.1
PACE = 1.6  # m/s : le joueur qui revient à sa place marche moins vite
BEFORE_S, AFTER_S = 1.0, 0.9  # images relues autour de chaque saut
CLOSE_S = 0.025  # à 60 images/s, une sur deux suffit : les pieds sont mesurés à l'arrêt
SOLE_M, SHOE_M = 0.06, 0.065  # bande de sol où chercher les pieds, sous la semelle et au-dessus : sous la cheville
SMALLEST_CM, LONGEST_CM = 40, 280


@dataclass(frozen=True)
class BroadResult:
    famille: ClassVar[str] = "Physique"
    familles: ClassVar[dict[str, str]] = {}

    statut: str  # « ok » ou « a_verifier »
    alertes: list[str]
    longueur_cm: float
    moyenne_longueur_cm: float
    longueurs: list[float]  # en cm, dans l'ordre des sauts
    depart_video_s: float
    images_par_seconde: float
    erreur_plots_m: float

    def to_dict(self) -> dict:
        return rounded(self)


@dataclass(frozen=True)
class Bound:
    start: float
    end: float
    toe: float  # en pixels, le long de la ligne des plots
    heel: float
    ground: float  # bas des pieds dans l'image
    length_cm: float
    steady: bool  # pieds immobiles avant l'envol
    clear: bool  # bords des pieds nets et stables


@dataclass(frozen=True)
class BroadTrack:
    bounds: list[Bound]
    fps: float
    camera: dict[float, np.ndarray]
    notes: list[str]


def _player(image: np.ndarray, area: tuple[int, int, int, int]) -> np.ndarray | None:
    """Gauche, haut, droite et bas du joueur : la plus grande personne de la zone des plots."""
    people = detect(image, area)[PERSON]
    people = people[people[:, 4] > 0.4]
    if not len(people):
        return None
    x, y, wide, tall, _ = people[people[:, 3].argmax()]
    return np.array([x - wide / 2, y - tall / 2, x + wide / 2, y + tall / 2])


def find_bounds(times: np.ndarray, meters: np.ndarray) -> list[tuple[float, float, int]]:
    """Sauts possibles : départs brusques d'un joueur presque immobile. Début, fin et sens."""
    found: list[tuple[float, float, int]] = []
    for index, time in enumerate(times):
        later = np.flatnonzero((times > time + 0.15) & (times < time + 0.35))
        if not len(later) or (found and time < found[-1][1] + 0.5):
            continue
        after = later[-1]
        speed = (meters[after] - meters[index]) / (times[after] - time)
        if abs(speed) < PACE:
            continue
        way, last = int(np.sign(speed)), after
        while last + 1 < len(times) and way * (meters[last + 1] - meters[last]) / (times[last + 1] - times[last]) > 0.5 * PACE:
            last += 1
        found.append((float(time), float(times[last]), way))
    return found


def _feet(image: np.ndarray, empty: np.ndarray, noise: float) -> np.ndarray:
    """Pixels des pieds : différents du sol vide, sans être une simple ombre."""
    # Lissés : le grain de l'image, plus fort à l'ombre, y ferait des taches de couleur.
    now, ground = (cv2.GaussianBlur(view.astype(np.float32), (0, 0), 1.6) + 1 for view in (image, empty))
    ratio = now / ground
    light = ratio.mean(axis=2)
    shadow = (light < 1.02) & (light > 0.4) & (np.ptp(ratio, axis=2) < 0.2 * light + 0.03)
    gap = np.abs(now - ground).max(axis=2)
    mask = (gap > noise) & ~shadow
    if mask.any():  # le bord est à mi-hauteur du contraste : sinon une chaussure vive paraîtrait plus longue
        mask &= gap > 0.45 * float(np.median(gap[mask]))
    return cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))


def _ends(mask: np.ndarray, ppm: float) -> tuple[float, float] | None:
    """Premier et dernier bords de ce qui a la taille d'un pied."""
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((5, max(3, int(0.04 * ppm))), np.uint8))
    _, _, stats, _ = cv2.connectedComponentsWithStats(mask)
    shoes = [(x, x + w) for x, _, w, h, area in stats[1:] if w > 0.09 * ppm and h > 0.03 * ppm and area > 0.003 * ppm**2]
    return (min(left for left, _ in shoes), max(right for _, right in shoes)) if shoes else None


def _edges(views: list[tuple[float, np.ndarray]], box: tuple[int, int, int, int], empties: list[np.ndarray],
           ppm: float) -> list[tuple[float, float, float]]:
    """Bords des pieds à chaque instant, dans un rectangle de sol comparé à lui-même vide."""
    left, top, right, bottom = box
    samples = np.stack([image[top:bottom, left:right] for image in empties])
    empty = np.median(samples, axis=0)
    noise = max(22.0, 4 * float(np.median(np.abs(samples - empty))))
    found = []
    for time, image in views:
        if ends := _ends(_feet(image[top:bottom, left:right], empty, noise), ppm):
            found.append((time, left + ends[0], left + ends[1]))
    return found


def _rising(line: LineCalibration) -> int:
    """1 si les mètres augmentent vers la droite de l'image, -1 sinon."""
    return 1 if line.cones[-1][0] > line.cones[0][0] else -1


def measure_bound(frames: list[tuple[float, np.ndarray, np.ndarray | None]], way: int, line: LineCalibration) -> Bound | None:
    """`frames` : instant, bande de sol et place du joueur dans cette bande, d'avant l'envol à après la réception."""
    ppm = float(np.ptp([x for x, _ in line.cones]) / np.ptp(line.meters))
    known = [(time, image, box) for time, image, box in frames if box is not None]
    if len(known) < 12:
        return None
    times, feet = np.array([one[0] for one in known]), np.array([one[2][3] for one in known])
    middle = np.array([(one[2][0] + one[2][2]) / 2 for one in known])
    speed = np.gradient(middle, times) * way
    speed = np.convolve(speed, np.ones(5) / 5, "same")
    fast = int(np.argmin(np.where(speed > 0.6 * speed.max(), feet, np.inf)))  # au plus haut, pendant l'avancée
    first = float(np.median(feet[: max(4, fast // 2)]))
    last = float(np.median(feet[-max(4, (len(feet) - fast) // 2):]))
    # Du plus haut du saut, on élargit jusqu'au sol, qui peut être un peu plus haut ou bas à l'arrivée.
    begin = end = fast
    while begin > 0 and first - feet[begin] > 0.025 * ppm:
        begin -= 1
    while end < len(feet) - 1 and last - feet[end] > 0.025 * ppm:
        end += 1
    start, stop = times[begin], times[end]
    if not 0.12 < stop - start < 0.9:
        return None
    before = [(time, image) for time, image, _ in known if start - 0.5 <= time <= start - 0.03]
    landed = [(time, image) for time, image, _ in known if stop + 0.03 <= time <= stop + 0.35]
    cleared = [image for time, image, _ in known if time > (start + stop) / 2][-9:]
    waiting = [image for time, image, _ in known if time < start - 0.1][-9:]
    if min(len(before), len(landed), len(cleared), len(waiting)) < 3:
        return None
    height, width = known[0][1].shape[:2]

    def zone(index: int, ground: float, reach: float) -> tuple[int, int, int, int]:
        left, _, right, _ = known[index][2]
        return (int(max(0, left - reach)), int(max(0, ground - SHOE_M * ppm)), int(min(width, right + reach)),
                int(min(height, ground + SOLE_M * ppm)))

    split = float(np.interp((start + stop) / 2, times, middle))  # entre les deux zones : le milieu du vol
    here, there = zone(max(0, begin - 2), first, 0.3 * ppm), zone(min(len(known) - 1, end + 2), last, 0.6 * ppm)
    if way > 0:
        here, there = (here[0], here[1], int(min(here[2], split)), here[3]), (int(max(there[0], split)), *there[1:])
    else:
        here, there = (int(max(here[0], split)), *here[1:]), (there[0], there[1], int(min(there[2], split)), there[3])
    if min(here[2] - here[0], there[2] - there[0]) < 0.1 * ppm:
        return None
    side = 2 if way > 0 else 1
    toes = np.array([edge[side] for edge in _edges(before, here, cleared, ppm)])
    heels = np.array([edge[3 - side] for edge in _edges(landed, there, waiting, ppm)])
    if min(len(toes), len(heels)) < 3:
        return None
    toe = float(np.median(toes[-max(3, len(toes) // 2):]))
    heel = float(way * np.percentile(way * heels, 25))  # le talon le plus en arrière, sans une image isolée
    length = 100 * way * _rising(line) * float(line.to_meters(heel) - line.to_meters(toe))
    return Bound(float(start), float(stop), toe, heel, (first + last) / 2, float(length),
                 steady=bool(np.ptp(np.percentile(toes, [10, 90])) < 0.06 * ppm),
                 clear=bool(np.ptp(np.percentile(toes[-6:], [20, 80])) < 0.04 * ppm
                            and abs(np.percentile(way * heels, 10) - np.percentile(way * heels, 50)) < 0.05 * ppm))


def track_bounds(path: Path, line: LineCalibration, camera: dict[float, np.ndarray], notes: list[str]) -> BroadTrack:
    xs, ys = np.array(line.cones).T
    area, seen, following, all_times = None, [], 0.0, []
    for time, image in steady_frames(path, camera):
        if time > LONGEST_S:
            break
        all_times.append(time)
        if area is None:  # les plots, une personne debout au-dessus, et de la place autour
            height, width = image.shape[:2]
            side = int(min(height, 1.3 * np.ptp(xs)))
            wide = int(min(width, max(side, 1.3 * np.ptp(xs))))
            left, top = np.clip([xs.mean() - wide / 2, ys.max() + 0.12 * side - side], 0, [width - wide, height - side])
            area = (int(left), int(top), wide, side)
            meter = np.ptp(xs) / np.ptp(line.meters)  # seule la bande de sol autour des plots est gardée en mémoire
            above, below = int(max(0, ys.min() - 0.3 * meter)), int(ys.max() + 0.25 * meter)
        if time >= following - 1e-3:
            following = max(following + SCAN_S, time)
            box = _player(image, area)
            if box is not None:
                seen.append((time, float(line.to_meters((box[0] + box[2]) / 2))))
    if len(all_times) < 40:
        raise VideoError("Vidéo trop courte.")
    if len(seen) < 10:
        raise VideoError("Joueur introuvable : le filmer en entier, avec les 4 plots.")
    times, meters = np.array(seen).T
    windows = find_bounds(times, meters)
    close: list[list] = [[] for _ in windows]
    bounds, done = [], 0

    def measure(index: int) -> None:
        bound = measure_bound(close[index], windows[index][2] * _rising(line), line)
        close[index] = []  # les images pèsent lourd : une seule série en mémoire
        if bound and bound.length_cm > SMALLEST_CM:
            bounds.append(replace(bound, ground=bound.ground + above))

    for time, image in steady_frames(path, camera):
        while done < len(windows) and time > windows[done][1] + AFTER_S:
            measure(done)
            done += 1
        if done == len(windows) or len(bounds) == JUMPS:
            break
        if time >= windows[done][0] - BEFORE_S and (not close[done] or time - close[done][-1][0] > CLOSE_S):
            box = _player(image, area)
            close[done].append((time, image[above:below].copy(), None if box is None else box - [0, above, 0, above]))
    else:
        if done < len(windows):  # la vidéo s'arrête juste après le dernier saut
            measure(done)
    return BroadTrack(bounds, float(1 / np.median(np.diff(all_times))), camera, notes)


def measure_bounds(track: BroadTrack, line: LineCalibration) -> BroadResult:
    bounds, alerts = track.bounds, list(track.notes)
    if not bounds:
        raise VideoError("Aucun saut reconnu : filmer les 4 plots et le joueur en entier, téléphone posé.")
    if line.max_error_m > 0.05:
        raise VideoError(f"Plots incohérents (écart de {line.max_error_m:.2f} m) : vérifier leurs positions.")
    lengths = [bound.length_cm for bound in bounds]
    if max(lengths) > LONGEST_CM:
        alerts.append("Longueur improbable : vérifier la place des plots, à 0, 1, 4 et 5 m.")
    if len(bounds) < JUMPS:
        alerts.append(f"Sauts reconnus : {len(bounds)} sur 3. Attendre 2 s immobile avant chaque saut.")
    if not all(bound.steady for bound in bounds):
        alerts.append("Pas ou élan avant un saut : partir pieds immobiles, côte à côte.")
    if not all(bound.clear for bound in bounds):
        alerts.append("Pieds mal visibles : contrôler les traits de la vidéo annotée.")
    return BroadResult(
        statut="a_verifier" if alerts else "ok", alertes=alerts, longueur_cm=max(lengths),
        moyenne_longueur_cm=float(np.mean(lengths)), longueurs=[round(length, 1) for length in lengths],
        depart_video_s=bounds[0].start, images_par_seconde=track.fps, erreur_plots_m=line.max_error_m)


def analyse_broad(path: Path, cones=None, beep_distance_m: float = 0.0, placed=None):
    """Le sens du saut ne compte pas : seul l'écart entre deux points de la ligne des plots est mesuré."""
    camera, notes = camera_motion(path)[0], []
    found = cones_in_video(path, camera, BROAD_METERS) if cones is None else cones
    if cones is None and placed:
        found, notes = _settle(found, placed, BROAD_METERS)
    if found is None:
        raise ConesNotFound(f"Les {len(BROAD_METERS)} plots n'ont pas été reconnus automatiquement.")
    line = LineCalibration.from_cones(found, BROAD_METERS)
    track = track_bounds(path, line, camera, notes)
    return measure_bounds(track, line), track, line
