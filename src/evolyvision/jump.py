"""Saut vertical : hauteur de 3 sauts d'après le temps passé en l'air, sans plots.

Entre l'envol et la réception, la hauteur ne dépend que de la durée : h = g × t² / 8. Le bas de la personne reconnue donne la
place des pieds à chaque image ; en l'air elle suit une parabole, dont les croisements avec le sol sont trouvés entre deux
images. Des genoux regroupés retardent la réception et des bras levés aident : les deux se voient à la place de la tête.
"""

from dataclasses import dataclass
from pathlib import Path
from typing import ClassVar

import numpy as np

from .detection import PERSON, detect
from .juggling import GRAVITY
from .sprint import rounded
from .video import VideoError, read_frames

JUMPS = 3
LONGEST_S = 35.0  # au-delà, la suite de la vidéo est ignorée
SCAN_S = 0.1  # premier passage : trouver les sauts
AROUND_S = 0.35  # puis chaque image, d'un peu avant l'envol à un peu après la réception
LIFT = 0.04  # pieds décollés d'au moins cette part de la taille du joueur
APART_S = 1.0  # plus rapprochés : rebond après la réception
SMALLEST_CM, TALLEST_CM = 4, 75


@dataclass(frozen=True)
class JumpResult:
    famille: ClassVar[str] = "Physique"
    familles: ClassVar[dict[str, str]] = {}

    statut: str  # « ok » ou « a_verifier »
    alertes: list[str]
    hauteur_cm: float
    moyenne_cm: float
    sauts: list[dict]  # pour chacun : hauteur_cm, duree_s
    depart_video_s: float
    images_par_seconde: float

    def to_dict(self) -> dict:
        return rounded(self)


@dataclass(frozen=True)
class Leap:
    start: float
    end: float
    x: float
    ground: float  # hauteur du sol dans l'image
    rise: float  # montée des pieds et de la tête, en pixels
    head: float
    tall: float  # joueur debout, en pixels

    @property
    def height_cm(self) -> float:
        return 100 * GRAVITY * (self.end - self.start) ** 2 / 8

    @property
    def real_size_m(self) -> float:
        """Taille du joueur, si la chute suit bien la pesanteur : trahit une vidéo au ralenti."""
        return self.tall * self.height_cm / 100 / self.rise


@dataclass(frozen=True)
class JumpTrack:
    leaps: list[Leap]
    fps: float


class _Player:
    """Reconnaît le joueur dans une partie fixe de l'image, plus grande que lui : la mesure y est plus fine."""

    def __init__(self):
        self.area = None

    def find(self, image: np.ndarray) -> tuple[float, float, float] | None:
        """Milieu, haut et bas du joueur."""
        height, width = image.shape[:2]
        for area in dict.fromkeys((self.area, None)):  # sorti de sa zone : on regarde toute l'image
            people = detect(image, area)[PERSON]
            people = people[people[:, 4] > 0.4]
            if len(people):
                x, y, _, tall, _ = people[people[:, 3].argmax()]  # le plus grand : le plus proche
                if area is None:
                    side = int(min(height, width, 1.6 * tall))
                    left, top = np.clip([x - side / 2, y + 0.65 * tall - side], 0, [width - side, height - side])
                    self.area = (int(left), int(top), side, side)
                return float(x), float(y - tall / 2), float(y + tall / 2)
        return None


def find_windows(times: np.ndarray, places: np.ndarray) -> list[tuple[float, float]]:
    """Moments où les pieds ont quitté le sol. `places` : milieu, haut et bas du joueur à chaque instant."""
    tall = float(np.percentile(places[:, 2] - places[:, 1], 80))
    ground = np.array([np.percentile(places[np.abs(times - time) < 1.5, 2], 70) for time in times])
    lifted, spans = ground - places[:, 2] > LIFT * tall, []
    for time in times[lifted]:
        if spans and time - spans[-1][1] < 0.25:
            spans[-1][1] = time
        else:
            spans.append([time, time])
    return [(start - AROUND_S, end + AROUND_S) for start, end in spans if end - start < 1.6]


def measure_leap(times: np.ndarray, places: np.ndarray, tall: float, standing: float) -> Leap | None:
    """Envol et réception, au croisement du sol et de la parabole des pieds. `standing` : haut de la tête, joueur debout."""
    x, top, feet = places.T
    peak = int(feet.argmin())
    grounds = []
    for side in (slice(0, peak), slice(peak + 1, None)):
        near = feet[side]
        if len(near) < 4:
            return None
        grounds.append(float(np.median(near[near > near.max() - 0.03 * tall])))
    before, after = grounds
    if abs(before - after) > 0.12 * tall:
        return None  # il avance ou l'image bouge : ce n'est pas un saut sur place
    ground = np.where(times < times[peak], before, after)
    rise = ground - feet
    flying = rise > max(0.25 * rise[peak], 0.015 * tall)
    first, last = peak, peak
    while first > 0 and flying[first - 1]:
        first -= 1
    while last < len(rise) - 1 and flying[last + 1]:
        last += 1
    if last - first < 3 or rise[peak] < LIFT * tall:
        return None
    moments = times[first : last + 1] - times[peak]
    curve = np.polyfit(moments, feet[first : last + 1], 2)
    if curve[0] <= 0:
        return None
    crossings = []
    for level, pick in ((before, min), (after, max)):
        roots = np.roots(curve - [0, 0, level])
        if np.iscomplex(roots).any():
            return None
        crossings.append(float(pick(roots.real) + times[peak]))
    return Leap(crossings[0], crossings[1], float(np.median(x)), (before + after) / 2, float(rise[peak]),
                float(standing - top[max(0, peak - 1) : peak + 2].mean()), tall)


def track_jumps(path: Path) -> JumpTrack:
    player, seen, following, all_times = _Player(), [], 0.0, []
    for time, image in read_frames(path):
        if time > LONGEST_S:
            break
        all_times.append(time)
        if time >= following - 1e-3:
            following = max(following + SCAN_S, time)
            if place := player.find(image):
                seen.append((time, *place))
    if len(all_times) < 40:
        raise VideoError("Vidéo trop courte.")
    if len(seen) < 10:
        raise VideoError("Joueur introuvable : le filmer en entier, à 4 m.")
    seen = np.array(seen)
    windows = find_windows(seen[:, 0], seen[:, 1:])
    if not windows:
        raise VideoError("Aucun saut reconnu : filmer le joueur en entier, pieds visibles, téléphone posé.")
    tall = float(np.percentile(seen[:, 3] - seen[:, 2], 80))
    close: list[list] = [[] for _ in windows]
    for time, image in read_frames(path):
        if time > windows[-1][1]:
            break
        for (start, end), places in zip(windows, close, strict=True):
            if start <= time <= end:
                if place := player.find(image):
                    places.append((time, *place))
                break
    leaps: list[Leap] = []
    for (start, end), places in zip(windows, close, strict=True):
        if len(places) < 8:
            continue
        around = seen[(np.abs(seen[:, 0] - (start + end) / 2) < 2.5) & (seen[:, 3] - seen[:, 2] > 0.93 * tall)]
        still = float(np.median(around[:, 2])) if len(around) else float(np.median(seen[:, 2]))
        places = np.array(places)
        leap = measure_leap(places[:, 0], places[:, 1:], tall, still)
        if not leap or not SMALLEST_CM < leap.height_cm:
            continue
        if leaps and leap.start - leaps[-1].end < APART_S:
            if leap.height_cm > leaps[-1].height_cm:
                leaps[-1] = leap
        else:
            leaps.append(leap)
    return JumpTrack(leaps, float(1 / np.median(np.diff(all_times))))


def measure_jumps(track: JumpTrack) -> JumpResult:
    leaps, alerts = track.leaps[:JUMPS], []
    if not leaps:
        raise VideoError("Aucun saut reconnu : filmer le joueur en entier, pieds visibles, téléphone posé.")
    size = float(np.median([leap.real_size_m for leap in leaps]))
    heights = [leap.height_cm for leap in leaps]
    tucked = any(leap.rise > leap.head + 0.04 * leap.tall for leap in leaps)
    if (not tucked and not 0.6 < size < 3) or max(heights) > TALLEST_CM:
        alerts.append("Hauteur improbable : filmer à vitesse normale, sans ralenti, téléphone posé.")
    if track.fps < 50:
        alerts.append(f"Vidéo à {track.fps:.0f} images/s : filmer à 60 pour une hauteur fiable.")
    if len(leaps) < JUMPS:
        alerts.append(f"Sauts reconnus : {len(leaps)} sur 3. Laisser 3 s entre deux sauts.")
    if tucked:
        alerts.append("Genoux pliés en l'air : le saut paraît plus haut. Garder les jambes tendues jusqu'à la réception.")
    if any(leap.head - leap.rise > 0.17 * leap.tall for leap in leaps):
        alerts.append("Bras levés : ils aident à sauter. Garder les mains sur les hanches.")
    return JumpResult(
        statut="a_verifier" if alerts else "ok", alertes=alerts, hauteur_cm=max(heights), moyenne_cm=float(np.mean(heights)),
        sauts=[{"hauteur_cm": round(leap.height_cm, 1), "duree_s": round(leap.end - leap.start, 3)} for leap in leaps],
        depart_video_s=leaps[0].start, images_par_seconde=track.fps)


def analyse_jumps(path: Path, cones=None, beep_distance_m: float = 0.0, placed=None):
    """Mêmes arguments et mêmes sorties que les autres exercices ; il n'y a pas de plots à calibrer."""
    track = track_jumps(path)
    return measure_jumps(track), track, None
