"""Suivi du joueur : images recalées sur la première, un seul joueur, donc différence avec le décor vide."""

from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np

from .calibration import LineCalibration
from .stabilise import camera_motion, steady_frames
from .video import VideoError, read_frames

BACKGROUND_SAMPLES = 31
DIFFERENCE_THRESHOLD = 30


@dataclass
class Track:
    frame_times: np.ndarray
    times: np.ndarray  # images où le joueur est mesuré
    torso_x: np.ndarray
    boxes: dict[float, tuple[int, int, int, int]]
    camera_shift_px: float
    crowded_ratio: float
    size: tuple[int, int] = field(default=(0, 0))
    camera: dict[float, np.ndarray] = field(default_factory=dict)  # recalage appliqué, vide si téléphone fixe
    notes: list[str] = field(default_factory=list)  # alertes sur les plots, à joindre au résultat


def _region(calibration: LineCalibration, height: int) -> slice:
    """Bande de l'image autour de la ligne de course : écarte ciel, arbres et public."""
    ys, ppm = [cone[1] for cone in calibration.cones], calibration.pixels_per_meter
    top, bottom = max(0, int(min(ys) - 2.4 * ppm)), min(height, int(max(ys) + 0.3 * ppm))
    if bottom - top < 40:
        raise VideoError("Les plots sont hors de l'image ou trop proches les uns des autres.")
    return slice(top, bottom)


def _background(path: Path, region: slice, camera: dict) -> tuple[np.ndarray, np.ndarray, list[np.ndarray], tuple[int, int]]:
    """Décor sans le joueur, première et dernière images : médiane d'images réparties selon le mouvement, pas selon le temps.

    Un joueur qui attend longtemps au départ apparaîtrait sinon dans le décor.
    """
    times, motion, previous, size = [], [], None, (0, 0)
    first = last = None
    for time, image in steady_frames(path, camera):
        size = image.shape[:2]
        gray = cv2.cvtColor(image[region], cv2.COLOR_BGR2GRAY)
        small = cv2.GaussianBlur(cv2.resize(gray, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA), (5, 5), 0)
        motion.append(0.0 if previous is None else float((cv2.absdiff(small, previous) > 12).mean()))
        times.append(time)
        previous, last = small, gray
        first = gray if first is None else first
    if len(times) < 30:
        raise VideoError("Vidéo trop courte.")
    energy = np.array(motion)
    energy = np.clip(energy - np.percentile(energy, 10), 0, None)
    if energy.sum() == 0:
        raise VideoError("Aucun mouvement détecté sur le parcours.")
    progress = np.cumsum(energy) / energy.sum()
    wanted = set(np.searchsorted(progress, np.linspace(0.02, 0.98, BACKGROUND_SAMPLES)).tolist())
    samples = [image[region].copy() for index, (_, image) in enumerate(steady_frames(path, camera)) if index in wanted]
    return np.array(times), np.median(samples, axis=0).astype(np.uint8), [first, last], size


def _camera_shift(ends: list[np.ndarray], background: np.ndarray, boxes: dict, top: int, margin: int) -> float:
    """Décalage du décor entre la première et la dernière image. Le joueur, qui a changé de place, est effacé des deux."""
    plain, seen = cv2.cvtColor(background, cv2.COLOR_BGR2GRAY), [min(boxes), max(boxes)]
    for image, time in zip(ends, seen, strict=True):
        x, y, w, h = boxes[time]
        area = np.s_[max(0, y - top - margin) : y - top + h + margin, max(0, x - margin) : x + w + margin]
        image[area] = plain[area]
    window = cv2.createHanningWindow(plain.shape[::-1], cv2.CV_32F)
    return float(np.hypot(*cv2.phaseCorrelate(np.float32(ends[0]), np.float32(ends[1]), window)[0]))


def track_player(path: Path, calibration: LineCalibration, camera: dict[float, np.ndarray] | None = None) -> Track:
    height = next(read_frames(path))[1].shape[0]
    region = _region(calibration, height)
    camera = camera_motion(path)[0] if camera is None else camera
    frame_times, background, ends, size = _background(path, region, camera)
    ppm = calibration.pixels_per_meter
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (max(3, int(0.08 * ppm)) | 1,) * 2)
    minimum_area = 0.06 * ppm**2
    times, xs, boxes, crowded = [], [], {}, 0
    for time, image in steady_frames(path, camera):
        difference = cv2.absdiff(image[region], background).max(axis=2)
        mask = (cv2.medianBlur(difference, 5) > DIFFERENCE_THRESHOLD).astype(np.uint8)
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
        _, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
        areas = stats[1:, cv2.CC_STAT_AREA]
        if not len(areas) or areas.max() < minimum_area:
            continue
        best = int(areas.argmax()) + 1
        crowded += int((areas > 0.5 * areas.max()).sum() > 1)
        x, y, w, h = stats[best, :4]
        if x <= 1 or x + w >= size[1] - 1:
            continue  # joueur coupé par le bord : position faussée
        # Buste seul : bras et jambes font osciller le centre de la silhouette.
        band = labels[y + int(0.2 * h) : y + int(0.5 * h) + 1, x : x + w] == best
        columns = np.nonzero(band)[1]
        if not len(columns):
            continue
        times.append(time)
        xs.append(x + float(np.median(columns)))
        boxes[time] = (int(x), int(y + region.start), int(w), int(h))
    if len(times) < 30:
        raise VideoError("Joueur introuvable sur le parcours.")
    shift = _camera_shift(ends, background, boxes, region.start, int(0.6 * ppm))
    return Track(frame_times, np.array(times), np.array(xs), boxes, shift, crowded / len(times), size, camera)
