"""Mesures du jonglage : touches et série maximale en 30 s, sans plots.

En l'air, un ballon suit une parabole dont la courbure est connue : la pesanteur, à l'échelle donnée par son diamètre. On
cherche la suite de vols qui explique le mieux les positions reconnues dans les images ; les erreurs et les images sans ballon
sont ainsi écartées. Entre deux vols, il y a eu une touche, ou un rebond au sol. Le pied utilisé n'est pas reconnu.
"""

from dataclasses import dataclass
from pathlib import Path
from typing import ClassVar

import numpy as np

from .detection import BALL, PERSON, detect
from .sprint import rounded
from .video import VideoError, read_frames

DURATION_S = 30.0
LONGEST_S = 50.0  # au-delà, la suite de la vidéo est ignorée
STEP_S = 1 / 20  # images analysées : 20 par seconde suffisent à suivre un vol, et l'analyse reste courte
GRAVITY = 9.81
BALL_M = 0.21  # entre la taille 4 (U8 à U13) et la taille 5
GAP_S = 0.45  # sans ballon plus longtemps : tenu, ramassé ou sorti de l'image
CLEAR = 0.7  # part des images où le ballon est vu en vol : en dessous, des touches manquent souvent
FLIGHT_COST = 0.066  # en secondes de ballon bien reconnu : évite de couper un vol en morceaux


@dataclass(frozen=True)
class JugglingResult:
    famille: ClassVar[str] = "Technique"
    familles: ClassVar[dict[str, str]] = {}

    statut: str  # « ok » ou « a_verifier »
    alertes: list[str]
    touches: int
    serie_max: int
    depart_video_s: float
    images_par_seconde: float

    def to_dict(self) -> dict:
        return rounded(self)


@dataclass(frozen=True)
class Flight:
    """Ballon en l'air, en pixels : place et vitesse au début, puis chute à `pull` pixels/s²."""

    start: float
    end: float
    place: np.ndarray
    speed: np.ndarray
    pull: float
    size: float  # diamètre du ballon
    weight: float = 0.0  # secondes de ballon reconnu, pondérées par la confiance

    def at(self, time) -> np.ndarray:
        since = np.asarray(time, float)[..., None] - self.start
        return self.place + self.speed * since + np.array([0, self.pull / 2]) * since**2

    def fall(self, time: float) -> float:
        """Vitesse vers le bas, en m/s."""
        return float(self.speed[1] + self.pull * (time - self.start)) * GRAVITY / self.pull


@dataclass(frozen=True)
class Contact:
    time: float
    x: float
    y: float
    down: float  # vitesses avant et après, en m/s
    up: float
    ground: bool = False


@dataclass(frozen=True)
class BallTrack:
    flights: list[Flight]
    contacts: list[Contact]
    size: tuple[int, int]  # hauteur et largeur de l'image
    fps: float
    end: float
    seen: float = 1.0  # part des images en vol où le ballon est vu


def possible_flights(times: np.ndarray, spots: list[np.ndarray], size: float, pull: float, meter: float,
                     fastest: tuple[float, float] = (9, 4)) -> list[Flight]:
    """Chaque paire de positions proches dans le temps définit un vol ; on garde celles que d'autres positions confirment.

    `meter` : pixels par mètre. `fastest` : plus grandes vitesses possibles, totale et horizontale, en m/s."""
    step, tolerance = float(np.median(np.diff(times))), 0.25 * size
    index = np.concatenate([np.full(len(found), i) for i, found in enumerate(spots)]).astype(int)
    found = np.concatenate(spots)
    small, large = found[:, 2:4].min(axis=1), found[:, 2:4].max(axis=1)
    keep = (small > 0.6 * size) & (small < 1.5 * size) & (large < 2 * size)
    index, found = index[keep], found[keep]
    when, sure = times[index], np.sqrt(found[:, 4])
    seeds = np.flatnonzero(found[:, 4] > 0.08)
    flights = {}
    for a in seeds:
        for b in seeds[(when[seeds] > when[a] + 0.055) & (when[seeds] < when[a] + 0.35)]:
            gap = when[b] - when[a]
            speed = (found[b, :2] - found[a, :2]) / gap - [0, pull * gap / 2]
            if np.hypot(*speed) > fastest[0] * meter or abs(speed[0]) > fastest[1] * meter:
                continue
            first, last = np.searchsorted(when, [when[a] - 1.1, when[a] + 1.1])
            path = Flight(when[a], when[b], found[a, :2], speed, pull, size).at(when[first:last])
            near = np.flatnonzero(np.hypot(*(found[first:last, :2] - path).T) < tolerance) + first
            # Autour de la paire, tant que le ballon n'est pas perdu trop longtemps.
            cuts = np.flatnonzero(np.diff(when[near]) > 0.17)
            here = np.searchsorted(near, a)
            begin, stop = cuts[cuts < here].max(initial=-1) + 1, cuts[cuts >= here].min(initial=len(near) - 1) + 1
            near = near[begin:stop]
            key = (near[0], near[-1], len(near))
            if key in flights or len(np.unique(index[near])) < 3:
                continue
            since, trust = when[near] - when[near[0]], sure[near][:, None]
            fallen = found[near, :2] - np.outer(since**2, [0, pull / 2])
            place, speed = np.linalg.lstsq(np.stack([np.ones_like(since), since], 1) * trust, fallen * trust, rcond=None)[0]
            off = np.hypot(*(fallen - place - np.outer(since, speed)).T) / tolerance
            weight = float((sure[near] * np.clip(1 - off**2 / 2, 0, 1)).sum()) * step
            flights[key] = Flight(when[near[0]], when[near[-1]], place, speed, pull, size, weight)
    return list(flights.values())


def best_sequence(flights: list[Flight]) -> tuple[float, list[Flight]]:
    """Suite de vols qui ne se chevauchent pas et explique le plus d'images."""
    flights = sorted(flights, key=lambda flight: flight.end)
    ends, totals, choices = np.array([flight.end for flight in flights]), [0.0], []
    for position, flight in enumerate(flights):
        before = int(np.searchsorted(ends[:position], flight.start + 1e-6, "right"))
        total = totals[before] + flight.weight - FLIGHT_COST
        choices.append((before, total > totals[-1]))
        totals.append(max(totals[-1], total))
    sequence, position = [], len(flights)
    while position:
        before, taken = choices[position - 1]
        if taken:
            sequence.append(flights[position - 1])
        position = before if taken else position - 1
    return totals[-1], sequence[::-1]


def find_flights(times: np.ndarray, spots: list[np.ndarray]) -> list[Flight]:
    """`spots` : dans chaque image, les ballons possibles (x, y, largeur, hauteur, confiance)."""
    seen = np.concatenate(spots) if spots else np.empty((0, 5))
    clear = seen[seen[:, 4] > 0.4] if len(seen) else seen
    if len(clear) < 15:
        raise VideoError("Ballon introuvable : filmer à 4 m, le joueur en entier, avec un ballon bien visible.")
    size = float(np.median(clear[:, 2:4].min(axis=1)))
    # Le diamètre mesuré est approché : l'échelle retenue est celle qui explique le mieux les chutes.
    tries = [best_sequence(possible_flights(times, spots, size, scale * GRAVITY * size / BALL_M, scale * size / BALL_M))
             for scale in (0.7, 0.8, 0.9, 1.0, 1.1, 1.25)]
    return max(tries, key=lambda result: result[0])[1]


def find_contacts(flights: list[Flight]) -> list[Contact]:
    """Changements de vol où le ballon repart vers le haut : touches et rebonds."""
    contacts = []
    for before, after in zip(flights, flights[1:], strict=False):
        if after.start - before.end > GAP_S:
            continue
        instants = np.linspace(before.end - 0.06, after.start + 0.06, 80)
        gaps = np.hypot(*(before.at(instants) - after.at(instants)).T)
        time = float(instants[gaps.argmin()])
        down, up = before.fall(time), -after.fall(time)
        if gaps.min() > before.size or down < 0.4 or up < 0.4 or down + up < 1.6:
            continue
        x, y = (before.at(time) + after.at(time)) / 2
        contacts.append(Contact(time, float(x), float(y), down, up))
    return _mark_ground(contacts, flights[0].size if flights else 0.0)


def _mark_ground(contacts: list[Contact], size: float) -> list[Contact]:
    """Le sol se trahit par deux rebonds de suite à la même hauteur, la plus basse, chacun plus faible que l'arrivée."""
    weak = lambda contact: 0.3 < contact.up / contact.down < 0.88
    lowest = max((contact.y for contact in contacts), default=0.0)
    levels = [(a.y + b.y) / 2 for a, b in zip(contacts, contacts[1:], strict=False)
              if weak(a) and weak(b) and abs(a.y - b.y) < 0.3 * size and min(a.y, b.y) > lowest - 0.5 * size
              and b.down < 0.95 * a.down]
    if not levels:
        return contacts
    ground = float(np.median(levels))
    return [Contact(c.time, c.x, c.y, c.down, c.up, c.y > ground - 0.35 * size and weak(c)) for c in contacts]


def count(contacts: list[Contact]) -> tuple[list[Contact], int]:
    """Touches des 30 s qui suivent la première, et plus longue série sans rebond au sol ni ballon repris."""
    kicks = [contact for contact in contacts if not contact.ground]
    kicks = [contact for contact in kicks if contact.time <= kicks[0].time + DURATION_S]
    best = run = 0
    for previous, contact in zip([None, *kicks], kicks, strict=False):
        # Le temps de vol ne dépend que de la vitesse de départ : plus long, le ballon a été repris.
        follows = previous and contact.time - previous.time < 2 * previous.up / GRAVITY + 0.5 and not any(
            previous.time < other.time < contact.time for other in contacts if other.ground)
        run = run + 1 if follows else 1
        best = max(best, run)
    return kicks, best


def share_seen(times: np.ndarray, spots: list[np.ndarray], flights: list[Flight]) -> float:
    """Part des images, du début à la fin des vols, où le ballon est vu à sa place."""
    spans = [(flight.start, flight.end) for flight in flights]
    spans += [(a.end, b.start) for a, b in zip(flights, flights[1:], strict=False) if b.start - a.end <= GAP_S]
    seen = total = 0
    for time, found in zip(times, spots, strict=True):
        if any(start <= time <= end for start, end in spans):
            total += 1
            seen += any(flight.start - 0.01 <= time <= flight.end + 0.01 and len(found)
                        and np.hypot(*(found[:, :2] - flight.at(time)).T).min() < 0.25 * flight.size for flight in flights)
    return seen / total if total else 0.0


def _left_the_view(track: BallTrack, start: float, end: float) -> bool:
    """Le ballon est-il sorti de l'image pendant le test ?"""
    height, width = track.size
    for before, after in zip(track.flights, track.flights[1:], strict=False):
        if start <= before.end < end and after.start - before.end > 0.2:
            x, y = before.at(np.linspace(before.end, after.start, 20)).T
            margin = before.size / 2
            if (y < margin).any() or (x < margin).any() or (x > width - margin).any():
                return True
    return False


def measure_juggling(track: BallTrack) -> JugglingResult:
    touches, best = count(track.contacts) if any(not c.ground for c in track.contacts) else ([], 0)
    if not touches:
        raise VideoError("Aucune touche reconnue : lâcher le ballon des mains, puis jongler.")
    start, alerts = touches[0].time, []
    if track.fps < 28:
        alerts.append(f"Vidéo à {track.fps:.0f} images/s : filmer à 60 pour un compte fiable.")
    if track.end < start + DURATION_S - 1:
        alerts.append("Vidéo trop courte : filmer 30 s après la première touche.")
    if _left_the_view(track, start, start + DURATION_S):
        alerts.append("Le ballon est sorti de l'image : des touches peuvent manquer. Filmer d'un peu plus loin.")
    if track.seen < CLEAR:
        alerts.append("Ballon mal vu : des touches peuvent manquer. Plus de lumière, ou un ballon plus visible.")
    return JugglingResult(statut="a_verifier" if alerts else "ok", alertes=alerts, touches=len(touches), serie_max=best,
                          depart_video_s=start, images_par_seconde=track.fps)


class _View:
    """Partie carrée de l'image, autour du joueur : elle le suit et laisse de la place au ballon. Le ballon y est mieux vu."""

    def __init__(self):
        self.player, self.missing = None, 0  # place du centre et taille du joueur, lissées

    def area(self, image: np.ndarray) -> tuple[int, int, int, int] | None:
        if self.player is None:
            return None  # toute l'image, jusqu'à trouver le joueur
        height, width = image.shape[:2]
        x, y, tall = self.player
        side = int(min(height, width, max(1.6 * tall, 0.5 * height)))
        left, top = np.clip([x - side / 2, y + 0.6 * tall - side], 0, [width - side, height - side])
        return int(left), int(top), side, side

    def follow(self, people: np.ndarray) -> None:
        people = people[people[:, 4] > 0.5]
        self.missing = 0 if len(people) else self.missing + 1
        if len(people):
            x, y, _, tall, _ = people[people[:, 3].argmax()]  # le plus grand : le plus proche
            seen = np.array([x, y, tall])
            self.player = seen if self.player is None else 0.7 * self.player + 0.3 * seen
        elif self.missing > 1 / STEP_S:
            self.player = None


def track_ball(path: Path) -> BallTrack:
    view, times, spots, all_times, following, size, seen = _View(), [], [], [], 0.0, (0, 0), False
    for time, image in read_frames(path):
        if time > LONGEST_S:
            break
        all_times.append(time)
        size = image.shape[:2]
        if time >= following - 1e-3:
            following = max(following + STEP_S, time)
            found = detect(image, view.area(image))
            view.follow(found[PERSON])
            seen |= view.player is not None
            times.append(time)
            spots.append(found[BALL])
    if len(times) < 40:
        raise VideoError("Vidéo trop courte.")
    if not seen:
        raise VideoError("Joueur introuvable : le filmer en entier, à 4 m.")
    flights = find_flights(np.array(times), spots)
    return BallTrack(flights, find_contacts(flights), size, float(1 / np.median(np.diff(all_times))), all_times[-1],
                     share_seen(np.array(times), spots, flights))


def analyse_juggling(path: Path, cones=None, beep_distance_m: float = 0.0, placed=None):
    """Mêmes arguments et mêmes sorties que les autres exercices ; il n'y a pas de plots à calibrer."""
    track = track_ball(path)
    return measure_juggling(track), track, None
