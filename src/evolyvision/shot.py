"""Tirs au but : précision et vitesse moyenne de trois tirs filmés de derrière.

Les quatre coins du but et la marque de tir, placés à la main, donnent la position du téléphone. Le ballon est ce qui bouge
devant le décor. Sa taille dans l'image donne sa distance à peu près ; la pesanteur, ou le sol s'il roule, précise sa
trajectoire. On en tire le point où il franchit la ligne de but et sa vitesse moyenne jusque-là. Le pied n'est pas reconnu.
Repère en mètres : x vers la gauche depuis le milieu du but, y du but vers le tireur, z vers le haut.
"""

from dataclasses import dataclass, replace
from pathlib import Path
from typing import ClassVar

import cv2
import numpy as np

from .juggling import BALL_M, GRAVITY
from .sprint import ConesNotFound, rounded
from .video import VideoError, read_frames, thin

SHOTS = 3
# Largeur et hauteur du but, distance de tir, par catégorie : but de foot à 8, puis de foot à 11.
SETUPS = {"u8": (6.0, 2.1, 8.0), "u10": (6.0, 2.1, 10.0), "u12": (6.0, 2.1, 12.0), "u14": (7.32, 2.44, 16.0)}
STEP_S = 1 / 60
LONGEST_S = 50.0
SAMPLE_S = 0.4
SLOWEST, FASTEST = 6.0, 38.0  # m/s : en dessous, un ballon rapporté ou un joueur qui court
APART_S = 1.0  # entre deux tirs
TOLERANCE_M = 0.22  # écart admis entre un ballon vu et sa trajectoire
MIN_SEEN = 8  # images
DRAG = 0.0135  # freinage de l'air sur un ballon de taille 4 ou 5, par mètre
REBOUND = 0.55  # part de la vitesse rendue par le sol
USUAL_FOCAL = 0.76  # en part de la largeur de l'image


@dataclass(frozen=True)
class ShotResult:
    famille: ClassVar[str] = "Tir"
    familles: ClassVar[dict[str, str]] = {}

    statut: str  # « ok » ou « a_verifier »
    alertes: list[str]
    points: int
    tirs_cadres: int
    vitesse_tir_m_s: float | None
    tirs: list[dict]  # x (vers la droite) et z au passage de la ligne, en part de la demi-largeur et de la hauteur du but
    depart_video_s: float
    images_par_seconde: float

    def to_dict(self) -> dict:
        return rounded(self)


@dataclass(frozen=True)
class View:
    """Caméra : point (x, y, z, 1) en mètres -> image, et mesures du but."""

    matrix: np.ndarray  # 3 x 4 ; la dernière ligne donne la distance au téléphone
    focal: float
    goal: tuple[float, float]
    distance: float
    corners: np.ndarray
    error_m: float  # désaccord entre les points placés et les mesures attendues
    slowest: float = SLOWEST
    aside: float = 1.0  # départs admis de part et d'autre du but, en mètres

    def depth(self, points):
        return np.asarray(points, float) @ self.matrix[2, :3] + self.matrix[2, 3]

    def to_pixel(self, points) -> np.ndarray:
        points = np.asarray(points, float)
        seen = points @ self.matrix[:2, :3].T + self.matrix[:2, 3]
        return seen / self.depth(points)[..., None]

    def ground(self, pixel) -> np.ndarray:
        """Point du sol (x, y) vu à cet endroit de l'image."""
        spot = np.linalg.solve(self.matrix[:, [0, 1, 3]], [*pixel, 1.0])
        return spot[:2] / spot[2]

    def facing(self, left, right, origin, slowest: float) -> "View":
        """La même caméra, avec un autre but : entre deux points du sol, visé depuis `origin`."""
        left, right, origin = (np.asarray(point, float) for point in (left, right, origin))
        middle, along = (left + right) / 2, right - left
        back = np.array([-along[1], along[0]]) / np.linalg.norm(along)
        back = back if back @ (origin - middle) > 0 else -back
        change = np.eye(4)
        change[:2, 0], change[:2, 1], change[:2, 3] = (back[1], -back[0]), back, middle
        return replace(self, matrix=self.matrix @ change, goal=(float(np.linalg.norm(along)), 1.0),
                       distance=float(back @ (origin - middle)), slowest=slowest, aside=4.0)

    def place(self, pixels, sizes) -> np.ndarray:
        """Position approximative d'un ballon, d'après son diamètre dans l'image."""
        pixels, depth = np.asarray(pixels, float), self.focal * BALL_M / np.asarray(sizes, float)
        seen = np.concatenate([pixels, np.ones((*pixels.shape[:-1], 1))], -1) * depth[..., None]
        return (seen - self.matrix[:, 3]) @ np.linalg.inv(self.matrix[:, :3]).T


@dataclass(frozen=True)
class Shot:
    start: float
    end: float  # passage de la ligne de but
    place: np.ndarray
    speed: np.ndarray
    gravity: float  # 0 pour un ballon qui roule
    bounce: float  # instant d'un rebond, compté depuis `start`
    lift: float  # vitesse verticale rendue par le rebond
    slowing: float  # freinage de l'air, par seconde
    seen: int
    error: float

    def at(self, time) -> np.ndarray:
        since = np.asarray(time, float)[..., None] - self.start
        up = np.array([0, 0, 1.0])
        return (self.place + self.speed * (since - self.slowing * since**2) + up * _fall(since, self.gravity, self.slowing)
                + up * self.lift * np.maximum(0, since - self.bounce))

    @property
    def crossing(self) -> tuple[float, float]:
        x, _, z = self.at(self.end)
        return float(x), float(z)

    @property
    def mean_speed(self) -> float:
        return float(np.linalg.norm(self.at(self.end) - self.at(self.start)) / (self.end - self.start))


@dataclass(frozen=True)
class ShotTrack:
    view: View
    shots: list[Shot]
    fps: float
    moved: bool


def _fall(since, gravity: float, slowing: float):
    """Hauteur perdue, un peu moins que dans le vide : l'air retient aussi la chute."""
    return -gravity / 2 * since**2 * (1 - 2 / 3 * slowing * since)


def find_view(marks: list[tuple[float, float]], shape: tuple[int, int], setup: tuple[float, float, float]) -> View:
    """`marks` : coins du but (bas gauche, haut gauche, haut droit, bas droit), puis marque de tir face au milieu du but."""
    wide, high, distance = setup
    pixels = np.array(marks, float)
    lower_left, upper_left, upper_right, lower_right, mark = pixels
    if not (lower_left[0] < lower_right[0] and upper_left[0] < upper_right[0] and upper_left[1] < lower_left[1]
            and upper_right[1] < lower_right[1] and mark[1] > max(lower_left[1], lower_right[1])):
        raise VideoError("Les repères du but sont mal placés : 4 coins du but, puis la marque de tir devant.")
    world = np.array([(wide / 2, 0, 0), (wide / 2, 0, high), (-wide / 2, 0, high), (-wide / 2, 0, 0), (0, distance, 0)])
    middle = np.array([shape[1] / 2, shape[0] / 2])

    def attempt(focal: float):
        lens = np.array([[focal, 0, middle[0]], [0, focal, middle[1]], [0, 0, 1]])
        best = None
        for method in (cv2.SOLVEPNP_EPNP, cv2.SOLVEPNP_SQPNP):
            done, turn, shift = cv2.solvePnP(world, pixels, lens, None, flags=method)
            if not done:
                continue
            turn, shift = cv2.solvePnPRefineLM(world, pixels, lens, None, turn, shift)
            matrix = lens @ np.hstack([cv2.Rodrigues(turn)[0], shift])
            depth = world @ matrix[2, :3] + matrix[2, 3]
            if depth.min() <= 0:
                continue
            gap = (world @ matrix[:2, :3].T + matrix[:2, 3]) / depth[:, None] - pixels
            error = float(np.linalg.norm(gap * depth[:, None] / focal, axis=1).max())
            # Points placés à 3 pixels près ; focale habituelle à 8 % près.
            cost = float((gap**2).sum()) / 9 + (np.log(focal / (USUAL_FOCAL * max(shape))) / 0.08) ** 2
            if best is None or cost < best[0]:
                best = cost, matrix, focal, error
        return best

    # Focale inconnue : on garde celle qui accorde le mieux les cinq points, du grand angle au léger zoom. Vus presque de
    # face, ils la fixent mal : à accord égal, celle de l'appareil principal d'un téléphone est préférée.
    side = max(shape)
    found = [one for focal in np.geomspace(0.45, 2.6, 60) * side if (one := attempt(focal))]
    if not found:
        raise VideoError("Les repères du but sont mal placés : 4 coins du but, puis la marque de tir devant.")
    rough = min(found, key=lambda one: one[0])[2]
    _, matrix, focal, error = min([one for focal in rough * np.linspace(0.96, 1.04, 17) if (one := attempt(focal))],
                               key=lambda one: one[0])
    return View(matrix, float(focal), (wide, high), distance, pixels[:4], error)


def moving_blobs(image: np.ndarray, scenery: np.ndarray) -> np.ndarray:
    """Ce qui a bougé : x, y et diamètre. Le flou allonge le ballon dans un sens, sa largeur dans l'autre reste juste."""
    blue, green, red = cv2.split(cv2.absdiff(image, scenery))
    moved = (cv2.max(cv2.max(blue, green), red) > 28).astype(np.uint8)
    moved = cv2.morphologyEx(moved, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    count, labels, boxes, centres = cv2.connectedComponentsWithStats(moved)
    found = []
    for label in range(1, count):
        left, top, wide, high, surface = boxes[label]
        if min(wide, high) < 5 or max(wide, high) > 260 or max(wide, high) > 4 * min(wide, high) or surface < 0.4 * wide * high:
            continue
        part = labels[top : top + high, left : left + wide] == label
        ys, xs = np.nonzero(part)
        spread = np.linalg.eigvalsh(np.cov(np.stack([xs, ys])) + np.eye(2) / 12)
        found.append((*centres[label], 4 * np.sqrt(spread[0])))
    return np.array(found).reshape(-1, 3)


def _fit(view: View, times: np.ndarray, seen: np.ndarray, start: float, gravity: float, bounce: float,
         slowing: float) -> Shot | None:
    """Moindres carrés : départ, vitesse et, s'il y a rebond, vitesse rendue. Une équation par coordonnée et par taille."""
    since, matrix, unknowns = times - start, view.matrix, 6 + (bounce > 0)
    fall, run = _fall(since, gravity, slowing), since - slowing * since**2
    guess = view.focal * BALL_M / seen[:, 2]
    rows, values = [], []
    for axis in (0, 1):
        lines = (matrix[axis, :3] - seen[:, axis, None] * matrix[2, :3]) / guess[:, None]
        block = np.hstack([lines, lines * run[:, None]])
        if bounce > 0:
            block = np.column_stack([block, lines[:, 2] * np.maximum(0, since - bounce)])
        rows.append(block)
        values.append(-(matrix[axis, 3] - seen[:, axis] * matrix[2, 3]) / guess - lines[:, 2] * fall)
    # Distance d'après la taille : vraie à quelques pour cent près, donc de peu de poids (en pixels d'écart).
    weight = 0.12 * view.focal * BALL_M / guess**2
    block = np.hstack([np.tile(matrix[2, :3], (len(since), 1)), matrix[2, :3] * run[:, None]])
    if bounce > 0:
        block = np.column_stack([block, matrix[2, 2] * np.maximum(0, since - bounce)])
    rows.append(block * weight[:, None])
    values.append((guess - matrix[2, 3] - matrix[2, 2] * fall) * weight)
    heavy = view.focal / view.depth([0, view.distance, 0])
    if gravity == 0:  # il roule : au ras du sol du début à la fin
        ground = np.zeros((2, unknowns))
        ground[0, 2] = ground[1, 5] = heavy * len(since)
        rows.append(ground)
        values.append([heavy * len(since) * BALL_M / 2, 0])
    elif bounce > 0:  # au sol à l'instant du rebond
        ground = np.zeros((2, unknowns))
        ground[0, 2], ground[0, 5] = heavy * len(since), heavy * len(since) * (bounce - slowing * bounce**2)
        # Vitesse rendue habituelle, tant que peu d'images suivent le rebond.
        ground[1, 5], ground[1, 6] = (1 + REBOUND) * heavy * 0.3, heavy * 0.3
        rows.append(ground)
        values.append([heavy * len(since) * (BALL_M / 2 - _fall(bounce, gravity, slowing)),
                       (1 + REBOUND) * gravity * bounce * heavy * 0.3])
    answer = np.linalg.lstsq(np.vstack(rows), np.concatenate(values), rcond=None)[0]
    place, speed, lift = answer[:3], answer[3:6], float(answer[6]) if bounce > 0 else 0.0
    if not view.slowest < -speed[1] < FASTEST or lift < 0 or lift > 12:
        return None
    # Passage de la ligne : place + vitesse x (t - freinage x t²) = 0.
    reach = -place[1] / speed[1]
    if reach <= 0 or 4 * slowing * reach >= 1:
        return None
    end = start + 2 * reach / (1 + np.sqrt(1 - 4 * slowing * reach))
    return Shot(start, float(end), place, speed, gravity, bounce, lift, slowing, 0, np.inf)


def _gaps(view: View, shot: Shot, times: np.ndarray, seen: np.ndarray) -> np.ndarray:
    """Écart en mètres entre des ballons vus et la trajectoire ; infini si la taille n'est pas celle d'un ballon."""
    where = shot.at(times)
    depth = view.depth(where)
    depth = np.where(depth > 0.5, depth, np.inf)
    gap = np.linalg.norm(view.to_pixel(where) - seen[:, :2], axis=1) * depth / view.focal
    share = seen[:, 2] * depth / (view.focal * BALL_M)
    return np.where((share > 0.55) & (share < 1.6) & np.isfinite(gap), gap, np.inf)


def _follow(view: View, times: np.ndarray, seen: np.ndarray, first: int, second: int, rolling: bool) -> Shot | None:
    """Trajectoire amorcée par deux ballons vus, puis étendue de proche en proche jusqu'à la ligne de but."""
    start, points = times[first], view.place(seen[[first, second], :2], seen[[first, second], 2])
    lapse = times[second] - start
    speed = (points[1] - points[0]) / lapse
    if not 0.8 * view.slowest < -speed[1] < 1.3 * FASTEST or abs(speed[0]) > 0.8 * abs(speed[1])\
            or not -0.5 < points[0][2] < view.goal[1] + 1:
        return None
    shot = Shot(start, start - points[0][1] / speed[1], points[0], speed, 0.0, 0.0, 0.0, 0.0, 0, np.inf)
    until, kept, best = start + 1.5 * lapse, None, None
    near = np.flatnonzero((times >= start) & (times < start + 3))
    while True:
        # Un ballon caché un moment par le joueur est attendu un peu plus largement à sa réapparition.
        gap = min(until, shot.end) - (times[kept[-1]] if best else start)
        wide = (2.5 if best is None else 1.4) + 6 * max(0.0, gap - 0.07)
        window = near[times[near] <= min(until, shot.end)]
        gaps = _gaps(view, shot, times[window], seen[window])
        order = window[np.lexsort((gaps, times[window]))]
        order = order[np.unique(times[order], return_index=True)[1]]  # un ballon par image
        kept = order[_gaps(view, shot, times[order], seen[order]) < wide * TOLERANCE_M]
        if len(kept) < 4:
            return None
        options, slowing = [], DRAG / 2 * float(np.linalg.norm(shot.speed)) if best else 0.0
        choices = [(0.0, 0.0)] if rolling else [(0.0, 0.0), (GRAVITY, 0.0)]
        if len(kept) >= MIN_SEEN and not rolling:
            choices += [(GRAVITY, bounce) for bounce in np.linspace(0.1, 0.95, 9) * (times[kept[-1]] - start)]
            free = _fit(view, times[kept], seen[kept], start, GRAVITY, 0.0, slowing)
            if free and (rise := free.speed[2] ** 2 + 2 * GRAVITY * (free.place[2] - BALL_M / 2)) > 0:
                choices.append((GRAVITY, float(free.speed[2] + np.sqrt(rise)) / GRAVITY))  # là où il retombe
        for gravity, bounce in choices:
            one = _fit(view, times[kept], seen[kept], start, gravity, bounce, slowing)
            if one and one.at(times[kept])[:, 2].min() > -0.25:
                error = float(np.sqrt(np.mean(np.minimum(_gaps(view, one, times[kept], seen[kept]), 1.0) ** 2)))
                options.append((error * (1.25 if bounce else 1.0) + 0.004, one, error))
        if not options:
            return best
        expected = shot.end
        _, shot, error = min(options, key=lambda option: option[0])
        best = replace(shot, seen=len(kept), error=error)
        # Arrivé à la ligne : au-delà, le filet freine le ballon et fausserait la vitesse.
        if until > start + 3 or until >= min(expected, shot.end) and abs(shot.end - expected) < 0.06:
            return best
        until += 0.05


def find_shots(times: np.ndarray, spots: list[np.ndarray], view: View, rolling: bool = False) -> list[Shot]:
    """`spots` : pour chaque image, ce qui a bougé (voir `moving_blobs`). `rolling` : seulement les ballons au sol."""
    when = np.concatenate([np.full(len(found), time) for time, found in zip(times, spots, strict=True)])
    seen = np.concatenate([*spots, np.empty((0, 3))])
    if not len(seen):
        return []
    # Le joueur cache souvent le ballon à la frappe : un tir peut n'apparaître qu'en route.
    places = view.place(seen[:, :2], seen[:, 2])
    starts = np.flatnonzero((places[:, 1] > 0.4 * view.distance) & (places[:, 1] < 1.25 * view.distance + 2)
                            & (np.abs(places[:, 0]) < view.goal[0] / 2 + view.aside))
    found, clear = [], []
    for first in starts:
        if any(shot.start + 0.05 < when[first] < shot.end for shot in clear):
            continue  # la suite d'un tir déjà bien suivi depuis son début
        later = np.flatnonzero((when > when[first] + 0.045) & (when < when[first] + 0.12))
        pace = (places[later] - places[first]) / (when[later] - when[first])[:, None]
        forward = -pace[:, 1]
        for second in later[(forward > 0.8 * view.slowest) & (forward < 1.3 * FASTEST) & (np.abs(pace[:, 0]) < 0.8 * forward)]:
            shot = _follow(view, when, seen, first, second, rolling)
            if shot is None or shot.error > TOLERANCE_M / 1.5 or not view.slowest < shot.mean_speed < FASTEST:
                continue
            if shot.at(np.linspace(shot.start, shot.end, 30))[:, 2].min() < -0.3:
                continue
            images = np.count_nonzero((times >= shot.start) & (times <= shot.end))
            # Vu dans la plupart des images, depuis la frappe jusque près du but.
            last = when[np.flatnonzero((when <= shot.end) & (when >= shot.start))].max()
            if shot.seen >= max(MIN_SEEN, 0.35 * images) and shot.at(last)[1] < 0.35 * view.distance:
                found.append(shot)
                if shot.seen > 0.85 * images and shot.error < 0.05:
                    clear.append(shot)

    def worth(shot: Shot) -> float:
        """Suivi depuis la frappe, vu dans chaque image et bien accordé à la physique du ballon."""
        images = np.count_nonzero((times >= shot.start) & (times <= shot.end))
        return min(1.0, shot.place[1] / view.distance) * min(1.0, shot.seen / images) * (1 - shot.error / TOLERANCE_M * 1.5)

    chosen = []
    for shot in sorted(found, key=worth, reverse=True):
        if all(abs(shot.start - other.start) > APART_S for other in chosen):
            chosen.append(shot)
    return sorted(chosen, key=lambda shot: shot.start)


def rate(shot: Shot, goal: tuple[float, float]) -> dict:
    """1 point au centre, 2 sur un côté, 3 près d'un poteau : dans le dernier sixième de la largeur."""
    x, z = -shot.crossing[0] / (goal[0] / 2), shot.crossing[1] / goal[1]
    points = 0 if abs(x) > 1 or z > 1 else 1 if abs(x) < 1 / 3 else 2 if abs(x) < 2 / 3 else 3
    return {"x": round(float(np.clip(x, -2, 2)), 2), "z": round(float(np.clip(z, 0, 2)), 2), "points": points,
            "vitesse_m_s": round(shot.mean_speed, 1)}


def measure_shots(track: ShotTrack) -> ShotResult:
    if not track.shots:
        raise VideoError("Aucun tir reconnu : but entier et marque de tir visibles, téléphone fixe derrière le joueur.")
    shots, alerts = track.shots[:SHOTS], []
    if track.moved:
        alerts.append("Le téléphone semble avoir bougé.")
    if track.view.error_m > 0.15:
        alerts.append("Les repères ne correspondent pas aux mesures du but et à la distance de tir.")
    if len(track.shots) != SHOTS:
        alerts.append(f"Nombre de tirs reconnus : {len(track.shots)} au lieu de {SHOTS}.")
    if track.fps < 28:
        alerts.append(f"Vidéo à {track.fps:.0f} images/s : filmer à 60 pour une vitesse fiable.")
    rated = [rate(shot, track.view.goal) for shot in shots]
    return ShotResult(
        statut="a_verifier" if alerts else "ok", alertes=alerts, points=sum(one["points"] for one in rated),
        tirs_cadres=sum(one["points"] > 0 for one in rated), vitesse_tir_m_s=float(np.mean([shot.mean_speed for shot in shots])),
        tirs=rated, depart_video_s=float(shots[0].start), images_par_seconde=track.fps)


def _area(view: View, shape) -> tuple[int, int, int, int]:
    """Partie de l'image où un tir peut passer."""
    wide, high = view.goal
    edges = [(side * (wide / 2 + 2.5), 0, z) for side in (-1, 1) for z in (0, high + 2)]
    edges += [(side * 2.5, view.distance + 1.5, z) for side in (-1, 1) for z in (0, 1)]
    edges = [edge for edge in edges if view.depth(edge) > 0.5]
    pixels = view.to_pixel(edges)
    left, top = np.maximum(pixels.min(0), 0).astype(int)
    right, bottom = np.minimum(pixels.max(0), [shape[1], shape[0]]).astype(int)
    return left, top, right, bottom


def _moved(samples: list[np.ndarray]) -> bool:
    """Le décor s'est décalé entre le début et un autre moment ; le joueur, petit et mobile, n'y change rien."""
    grays = [cv2.cvtColor(sample, cv2.COLOR_BGR2GRAY).astype(np.float32) for sample in samples]
    window = cv2.createHanningWindow(grays[0].shape[::-1], cv2.CV_32F)
    shifts = [cv2.phaseCorrelate(grays[0], gray, window)[0] for gray in grays[1:]]
    return bool(shifts) and float(np.median(np.sort(np.linalg.norm(shifts, axis=1))[-3:])) > 2.5


def track_shots(path: Path, marks: list[tuple[float, float]], setup: tuple[float, float, float]) -> ShotTrack:
    first = next(read_frames(path), None)
    if first is None:
        raise VideoError("La vidéo ne contient aucune image.")
    view = find_view(marks, first[1].shape[:2], setup)
    left, top, right, bottom = _area(view, first[1].shape)
    samples, all_times = [], []
    for time, image in read_frames(path):
        if time > LONGEST_S:
            break
        if time >= len(samples) * SAMPLE_S:
            samples.append(image[top:bottom, left:right].copy())
        all_times.append(time)
    times, spots, current, scenery = [], [], None, None
    for time, image in thin(read_frames(path), STEP_S):
        if time > LONGEST_S:
            break
        # Décor des secondes voisines : la lumière change au cours du test.
        near = int(np.clip(time / SAMPLE_S - 4, 0, max(0, len(samples) - 9))) // 3 * 3
        if near != current:
            current, scenery = near, np.median(samples[near : near + 9], axis=0).astype(np.uint8)
        found = moving_blobs(image[top:bottom, left:right], scenery)
        times.append(time)
        spots.append(found + [left, top, 0])
    shots = find_shots(np.array(times), spots, view)
    return ShotTrack(view, shots, float(1 / np.median(np.diff(all_times))), _moved(samples))


def analyse_shots(path: Path, cones=None, beep_distance_m: float = 0.0, placed=None, category: str = "u12"):
    """Mêmes sorties que les autres exercices. Les repères sont toujours placés à la main, sur la caméra ou sur l'image."""
    marks = cones or placed
    if marks is None:
        raise ConesNotFound("Les 4 coins du but et la marque de tir sont à placer.")
    track = track_shots(path, marks, SETUPS[category])
    return measure_shots(track), track, None
