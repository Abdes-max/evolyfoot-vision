"""Mesure des passes contre un mur : ballons renvoyés par le mur en 30 s, sans plots à calibrer.

Le téléphone est de côté. Au départ, le ballon est posé devant le joueur, à 3 m du mur : sa place et son diamètre donnent celle
du mur dans l'image. On ne suit ensuite le ballon que près du mur, où chaque passe se compte : il arrive en ligne droite, rebondit
et repart. Il est seul à bouger dans cette zone : le comparer au décor suffit, même flou. Le pied utilisé n'est pas reconnu.
"""

from dataclasses import dataclass
from pathlib import Path
from typing import ClassVar

import cv2
import numpy as np

from .detection import BALL, PERSON, detect
from .juggling import BALL_M, DURATION_S, LONGEST_S, Contact, Flight, best_sequence, possible_flights
from .sprint import rounded
from .video import VideoError, read_frames

LINE_M = 3.0  # du mur au ballon posé
STEP_S = 1 / 30  # un ballon passé vite traverse la zone en quelques images
BEHIND_M, BEFORE_M = 0.6, 2.0  # zone suivie, de part et d'autre du mur
GAP_S = 0.35  # rebond caché ou flou
SAMPLE_S = 0.4  # images qui servent à reconstituer le décor


@dataclass(frozen=True)
class WallResult:
    famille: ClassVar[str] = "Passe"
    familles: ClassVar[dict[str, str]] = {}

    statut: str  # « ok » ou « a_verifier »
    alertes: list[str]
    passes: int
    depart_video_s: float
    images_par_seconde: float

    def to_dict(self) -> dict:
        return rounded(self)


@dataclass(frozen=True)
class Setup:
    """Mise en place lue avant la première passe, en pixels."""

    wall: float  # abscisse du mur
    side: int  # sens d'une passe : -1 si le mur est à gauche
    ground: float  # ordonnée du ballon posé
    ball: float  # diamètre du ballon

    @property
    def meter(self) -> float:
        return self.ball / BALL_M

    def area(self, shape) -> tuple[int, int, int, int]:
        side = int(min(*shape[:2], (BEHIND_M + BEFORE_M) * self.meter))
        left = self.wall - BEHIND_M * self.meter if self.side < 0 else self.wall + BEHIND_M * self.meter - side
        top = self.ground + 0.5 * self.meter - side
        return int(np.clip(left, 0, shape[1] - side)), int(np.clip(top, 0, shape[0] - side)), side, side


@dataclass(frozen=True)
class WallTrack:
    setup: Setup
    flights: list[Flight]
    contacts: list[Contact]  # rebonds sur le mur
    fps: float
    end: float


def find_setup(path: Path) -> Setup:
    """Joueur et ballon posé, dans les premières secondes."""
    balls, player, width, following = [], None, 0, 0.0
    for time, image in read_frames(path):
        if time > 10 or len(balls) >= 8:
            break
        if time < following:
            continue
        following, (height, width) = time + 0.2, image.shape[:2]
        if player is None:
            people = detect(image)[PERSON]
            people = people[people[:, 4] > 0.5]
            player = people[people[:, 3].argmax()] if len(people) else None
            continue
        # Autour des pieds du joueur, où le ballon attend.
        x, y, _, tall, _ = player
        side = int(min(height, width, 1.2 * tall))
        left, top = np.clip([x - side / 2, y + 0.6 * tall - side], 0, [width - side, height - side])
        found = detect(image, (int(left), int(top), side, side))[BALL]
        balls += [ball for ball in found[:1] if ball[4] > 0.3 and ball[1] > y + 0.25 * tall]
    if player is None:
        raise VideoError("Joueur introuvable : le filmer en entier, de côté, avec le mur.")
    if len(balls) < 3:
        raise VideoError("Ballon introuvable au départ : le poser devant le joueur, à 3 m du mur, 2 s avant la première passe.")
    x, y, wide, high, _ = np.median(balls, axis=0)
    size, side = min(wide, high), -1 if player[0] > width / 2 else 1
    wall = x + side * LINE_M * size / BALL_M
    if not 0 < wall < width:
        raise VideoError("Le mur est hors de l'image : le joueur d'un côté, le mur de l'autre, tous deux visibles.")
    return Setup(float(wall), side, float(y), float(size))


def find_bounces(times: np.ndarray, spots: list[np.ndarray], setup: Setup) -> tuple[list[Flight], list[Contact]]:
    """Trajets droits du ballon près du mur, et rebonds : un trajet vers le mur, puis un trajet qui en revient."""
    if not any(len(found) for found in spots):
        return [], []
    # Le ballon peut décoller un peu : seule sa course horizontale compte.
    paths = best_sequence(possible_flights(times, spots, setup.ball, 0.0, setup.meter, (18, 18)))[1]
    moving = [path for path in paths if abs(path.speed[0]) > 0.7 * setup.meter]
    bounces = []
    for before, after in zip(moving, moving[1:], strict=False):
        if before.speed[0] * setup.side < 0 or after.speed[0] * setup.side > 0 or after.start - before.end > GAP_S:
            continue
        # Instant où les deux trajets se croisent.
        meeting = after.place[0] - after.speed[0] * after.start - before.place[0] + before.speed[0] * before.start
        time = float(np.clip(meeting / (before.speed[0] - after.speed[0]), before.end - 0.1, after.start + 0.1))
        x, y = (before.at(time) + after.at(time)) / 2
        bounces.append(Contact(time, float(x), float(y), *(float(abs(p.speed[0])) / setup.meter for p in (before, after))))
    if bounces:
        # Le mur ne bouge pas : un ballon renvoyé ailleurs l'a été par autre chose.
        wall = np.median([bounce.x for bounce in bounces])
        bounces = [bounce for bounce in bounces if abs(bounce.x - wall) < 0.5 * setup.meter]
    return moving, bounces


def count(bounces: list[Contact]) -> list[Contact]:
    """Passes des 30 s qui suivent la première."""
    return [bounce for bounce in bounces if bounce.time <= bounces[0].time + DURATION_S]


def measure_wall(track: WallTrack) -> WallResult:
    if not track.contacts:
        raise VideoError("Aucune passe reconnue : ballon posé à 3 m du mur, téléphone de côté, mur et joueur visibles.")
    passes, alerts = count(track.contacts), []
    start = passes[0].time
    if track.fps < 28:
        alerts.append(f"Vidéo à {track.fps:.0f} images/s : filmer à 60 pour un compte fiable.")
    if track.end < start + DURATION_S - 1:
        alerts.append("Vidéo trop courte : filmer 30 s après la première passe.")
    return WallResult(statut="a_verifier" if alerts else "ok", alertes=alerts, passes=len(passes), depart_video_s=start,
                      images_par_seconde=track.fps)


def moving_balls(image: np.ndarray, scenery: np.ndarray, ball: float) -> np.ndarray:
    """Ce qui a bougé et peut être le ballon, étiré par le flou ou son ombre : même format que `detect`."""
    moved = (cv2.absdiff(image, scenery).max(axis=2) > 28).astype(np.uint8)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    moved = cv2.morphologyEx(cv2.morphologyEx(moved, cv2.MORPH_OPEN, kernel), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    _, _, boxes, centres = cv2.connectedComponentsWithStats(moved)
    found = []
    for (_, _, wide, high, surface), (x, y) in zip(boxes[1:], centres[1:], strict=True):
        if 0.4 * ball < high < 1.8 * ball and 0.4 * ball < wide < 3.5 * ball and surface > 0.25 * ball**2:
            found.append([x, y, ball, ball, 0.9 if high < 1.4 * ball else 0.5])
    return np.array(found).reshape(-1, 5)


def track_wall(path: Path) -> WallTrack:
    setup, samples, all_times = find_setup(path), [], []
    ratio = min(1.0, 24 / setup.ball)  # un ballon de 24 pixels suffit

    def zone(image):
        left, top, side, _ = setup.area(image.shape)
        return cv2.resize(image[top : top + side, left : left + side], None, fx=ratio, fy=ratio, interpolation=cv2.INTER_AREA)

    for time, image in read_frames(path):
        if time > LONGEST_S:
            break
        if time >= len(samples) * SAMPLE_S:
            samples.append(zone(image))
        all_times.append(time)
    times, spots, following, current, scenery = [], [], 0.0, None, None
    for time, image in read_frames(path):
        if time > LONGEST_S:
            break
        if time < following - 1e-3:
            continue
        following = max(following + STEP_S, time)
        # Décor des secondes voisines : la lumière change au cours du test.
        near = int(np.clip(time / SAMPLE_S - 7, 0, max(0, len(samples) - 15)))
        if near != current:
            current, scenery = near, np.median(samples[near : near + 15], axis=0).astype(np.uint8)
        left, top, _, _ = setup.area(image.shape)
        found = moving_balls(zone(image), scenery, setup.ball * ratio)
        found[:, :4] /= ratio
        times.append(time)
        spots.append(found + [left, top, 0, 0, 0])
    flights, bounces = find_bounces(np.array(times), spots, setup)
    return WallTrack(setup, flights, bounces, float(1 / np.median(np.diff(all_times))), all_times[-1])


def analyse_wall(path: Path, cones=None, beep_distance_m: float = 0.0, placed=None):
    """Mêmes arguments et mêmes sorties que les autres exercices ; il n'y a pas de plots à calibrer."""
    track = track_wall(path)
    return measure_wall(track), track, None
