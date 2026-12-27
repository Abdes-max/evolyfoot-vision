"""Repérage automatique des plots : petites taches de couleur vive au sol, alignées et à intervalles égaux."""

from itertools import combinations, pairwise
from pathlib import Path

import cv2
import numpy as np

from .calibration import CONE_METERS, LineCalibration
from .stabilise import camera_motion
from .video import read_frames

COLOUR_GAP = 14  # écart de couleur (Lab, sans la luminosité) d'un pixel avec le sol autour
CONE_GAP = 19  # même écart, en moyenne sur le plot : au moins 21 sur nos vidéos, 17 au plus pour l'herbe
VIVID = 15  # distance au gris : écarte les lignes blanches et les chaussures
GROUND_GAP = 12  # écart de couleur toléré entre deux zones du même terrain
MAX_CANDIDATES = 20
MAX_SPACING_ERROR = 0.05  # en part de l'écart entre deux plots ; pour 5 m, au-delà, l'analyse refuserait ces plots
MIN_SPAN = 0.35  # part de la largeur de l'image entre le premier et le dernier plot


def _candidates(image: np.ndarray) -> list[tuple[float, float, float, np.ndarray, float]]:
    """Taches posées sur le terrain et d'une autre couleur que lui : (x, base, largeur, couleur, netteté)."""
    height, width = image.shape[:2]
    unit = width / 1920
    colour = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)[:, :, 1:]
    small = cv2.resize(colour, (240, max(1, round(240 * height / width))), interpolation=cv2.INTER_AREA)
    around = np.dstack([cv2.medianBlur(small[:, :, i].copy(), 15) for i in (0, 1)])
    # Le bas de l'image montre toujours le terrain : sa couleur écarte bâtiments, grillages et public.
    ground = np.median(small[-small.shape[0] // 3 :].reshape(-1, 2), axis=0)
    around = cv2.resize(around, (width, height), interpolation=cv2.INTER_LINEAR)
    gap = np.linalg.norm(colour.astype(np.float32) - around, axis=2)
    mask = cv2.morphologyEx((gap > COLOUR_GAP).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 5), np.uint8))
    _, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
    found = []
    for label, (x, y, w, h, area) in enumerate(stats[1:], 1):
        if not (8 * unit <= w <= 110 * unit and 4 * unit <= h <= 1.8 * w and area >= 0.4 * w * h):
            continue
        margin = max(3, int(w * 0.6))
        top, left = max(0, y - margin), max(0, x - margin)
        box = slice(top, y + h + margin), slice(left, x + w + margin)
        ring = colour[box][labels[box] != label].astype(np.float32)
        if (np.linalg.norm(ring - ground, axis=1) < GROUND_GAP).mean() < 0.7:
            continue
        inside = labels[y : y + h, x : x + w] == label
        shade = np.median(colour[y : y + h, x : x + w][inside], axis=0)
        contrast = float(gap[y : y + h, x : x + w][inside].mean())
        if contrast >= CONE_GAP and np.linalg.norm(shade - 128) >= VIVID:
            found.append((x + (w - 1) / 2, float(y + h - 1), float(w), shade, contrast))
    found.sort(key=lambda spot: -spot[4])
    return found[:MAX_CANDIDATES]


def find_cones(image: np.ndarray, meters: tuple[float, ...] = CONE_METERS) -> list[tuple[float, float]] | None:
    """Les plots de gauche à droite, ou None si rien ne correspond nettement."""
    width, gaps = image.shape[1], np.diff(meters)
    best, tolerance = None, MAX_SPACING_ERROR * (meters[1] - meters[0])
    for group in combinations(sorted(_candidates(image), key=lambda spot: spot[0]), len(meters)):
        steps = [after[0] - before[0] for before, after in pairwise(group)]
        scales = [step / gap for step, gap in zip(steps, gaps, strict=True)]  # pixels par mètre
        if sum(steps) < MIN_SPAN * width or max(scales) > 2 * min(scales):
            continue  # écarte vite la plupart des groupes
        x, y, size = (np.array([spot[i] for spot in group]) for i in range(3))
        colours = np.array([spot[3] for spot in group], float)
        if size.max() > 2.5 * size.min():
            continue
        if np.linalg.norm(colours - np.median(colours, axis=0), axis=1).max() > 25:
            continue
        slope, start = np.polyfit(x, y, 1)
        off_line = np.abs(slope * x + start - y).max() / width
        if abs(slope) > 0.25 or off_line > 0.006:
            continue
        error = LineCalibration.from_cones(list(zip(x, y, strict=True)), meters).max_error_m
        if error > tolerance:
            continue
        # À espacement égal, les taches les plus nettes : un plot l'est plus qu'une touffe d'herbe.
        score = error / tolerance + off_line / 0.006 - min(spot[4] for spot in group) / 20
        if best is None or score < best[0]:
            best = score, [(float(a), float(b)) for a, b in zip(x, y, strict=True)]
    return best[1] if best else None


def cones_in_video(path: Path, camera: dict[float, np.ndarray] | None = None,
                   meters: tuple[float, ...] = CONE_METERS) -> list[tuple[float, float]] | None:
    """Les plots, de gauche à droite, dans le repère de la première image.

    Le joueur peut cacher un plot, au départ surtout : on cherche deux fois par seconde et on garde l'avis
    majoritaire parmi les images où tous les plots sont visibles.
    """
    camera = camera_motion(path)[0] if camera is None else camera
    seen, following = [], 0.0
    for time, image in read_frames(path):
        if time < following:
            continue
        following = time + 0.5
        cones = find_cones(image, meters)
        if cones:
            points = np.float32(cones)[None]
            seen.append(cv2.perspectiveTransform(points, camera[time])[0] if camera else points[0])
        width = image.shape[1]
    if not seen:
        return None
    seen = np.array(seen)
    agree = np.linalg.norm(seen[:, None] - seen[None], axis=3).max(axis=2) < 0.01 * width
    group = agree[agree.sum(axis=1).argmax()]
    if group.sum() < max(3, 0.6 * len(seen)):
        return None
    return [(float(x), float(y)) for x, y in np.median(seen[group], axis=0)]
