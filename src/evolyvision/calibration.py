"""Conversion pixels -> mètres le long de la ligne de course."""

from dataclasses import dataclass

import numpy as np

CONE_METERS = (0.0, 5.0, 10.0, 15.0)


@dataclass(frozen=True)
class LineCalibration:
    """Projection d'une droite vue en perspective : m = (a·u + b) / (c·u + 1).

    Au moins quatre plots pour trois inconnues : l'écart restant révèle un plot mal placé ou mal pointé.
    """

    a: float
    b: float
    c: float
    center: float
    scale: float
    cones: tuple[tuple[float, float], ...]
    max_error_m: float
    meters: tuple[float, ...] = CONE_METERS

    @classmethod
    def from_cones(cls, cones: list[tuple[float, float]], meters: tuple[float, ...] = CONE_METERS) -> "LineCalibration":
        places = ", ".join(f"{m:.0f}" for m in meters)
        if len(cones) != len(meters):
            raise ValueError(f"Il faut exactement {len(meters)} plots : {places} m.")
        x = np.array([cone[0] for cone in cones], float)
        steps = np.diff(x)
        if not (np.all(steps > 0) or np.all(steps < 0)):
            raise ValueError(f"Les plots doivent être donnés dans l'ordre : {places} m.")
        center, scale = float(x.mean()), float(np.ptp(x) / 2)
        u, m = (x - center) / scale, np.array(meters)
        a, b, c = np.linalg.lstsq(np.stack([u, np.ones(len(m)), -m * u], 1), m, rcond=None)[0]
        error = float(np.abs((a * u + b) / (c * u + 1) - m).max())
        return cls(float(a), float(b), float(c), center, scale, tuple(map(tuple, cones)), error, tuple(meters))

    def to_meters(self, x):
        u = (np.asarray(x, float) - self.center) / self.scale
        return (self.a * u + self.b) / (self.c * u + 1)

    def to_pixel(self, meters: float) -> tuple[float, float]:
        u = (self.b - meters) / (self.c * meters - self.a)
        x = u * self.scale + self.center
        xs, ys = np.array(self.cones).T
        slope, intercept = np.polyfit(xs, ys, 1)
        return float(x), float(slope * x + intercept)

    @property
    def pixels_per_meter(self) -> float:
        """Échelle la plus fine du parcours, là où le joueur paraît le plus grand."""
        x = np.array([cone[0] for cone in self.cones])
        return float((np.abs(np.diff(x)) / np.diff(self.meters)).max())
