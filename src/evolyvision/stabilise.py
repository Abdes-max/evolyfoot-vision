"""Recale chaque image sur la première quand le téléphone bouge pendant la prise."""

from collections.abc import Iterator
from pathlib import Path

import cv2
import numpy as np

from .video import VideoError, read_frames, thin

SCALE = 0.5
STILL_PX = 1.5  # en dessous, le téléphone est considéré comme fixe et les images restent intactes
MIN_POINTS = 25


def camera_motion(path: Path) -> tuple[dict[float, np.ndarray], float]:
    """Donne, par horodatage, la transformation vers la première image, et le déplacement maximal en pixels.

    Un téléphone qui pivote sur place transforme toute l'image par une homographie, sans effet de profondeur.
    """
    motion: dict[float, np.ndarray] = {}
    reference = points = guess = None
    last, corners, largest, lost = np.eye(3), None, 0.0, 0
    zoom = np.diag([SCALE, SCALE, 1.0])
    for time, image in read_frames(path):
        gray = cv2.resize(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY), None, fx=SCALE, fy=SCALE, interpolation=cv2.INTER_AREA)
        if reference is None:
            reference = gray
            height, width = image.shape[:2]
            corners = np.float32([[[0, 0]], [[width, 0]], [[width, height]], [[0, height]]])
            # Seuil bas : un ballon blanc, très contrasté, ne doit pas éclipser les points du décor.
            points = cv2.goodFeaturesToTrack(gray, 500, 0.002, 12)
            if points is None or len(points) < MIN_POINTS:
                return {}, 0.0  # décor uni : rien à quoi se raccrocher
            guess = points.copy()
            motion[time] = np.eye(3)
            continue
        moved, found, _ = cv2.calcOpticalFlowPyrLK(reference, gray, points, guess.copy(), winSize=(21, 21), maxLevel=3,
                                                   flags=cv2.OPTFLOW_USE_INITIAL_FLOW)
        good = found.ravel() == 1
        back = None
        if good.sum() >= MIN_POINTS:
            back, inliers = cv2.findHomography(moved[good], points[good], cv2.RANSAC, 1.5)
            if back is not None and inliers.sum() < max(MIN_POINTS, 0.4 * good.sum()):
                back = None
        if back is None:
            lost += 1
        else:
            last = np.linalg.inv(zoom) @ back @ zoom
            guess = cv2.perspectiveTransform(points, np.linalg.inv(back)).astype(np.float32)
        motion[time] = last
        largest = max(largest, float(np.linalg.norm(cv2.perspectiveTransform(corners, last) - corners, axis=2).max()))
    if largest < STILL_PX:
        return {}, largest
    if lost > 0.1 * len(motion):
        raise VideoError("Le téléphone bouge trop : le poser ou le caler, puis refaire le passage.")
    return motion, largest


def steady_frames(path: Path, motion: dict[float, np.ndarray], step: float = 0.0) -> Iterator[tuple[float, np.ndarray]]:
    for time, image in thin(read_frames(path), step):
        if motion:
            image = cv2.warpPerspective(image, motion[time], image.shape[1::-1], borderMode=cv2.BORDER_REPLICATE)
        yield time, image
