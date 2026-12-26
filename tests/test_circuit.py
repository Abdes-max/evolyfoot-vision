"""Parcours complet : une scène de synthèse vue par un seul téléphone derrière le joueur, avec des temps connus."""

from dataclasses import dataclass

import cv2
import numpy as np
import pytest
from synthetic import Slalom
from test_shot import SIZE, camera, flight, points, seen

from evolyvision.circuit import analyse_circuit
from evolyvision.render import write_annotated
from evolyvision.shot import SETUPS
from evolyvision.sprint import ConesNotFound
from evolyvision.video import read_frames, write_video


@dataclass
class Circuit:
    category: str = "u10"
    pass_aim: float = 0.0  # écart au milieu de la porte, large de 1,5 m
    shot: tuple = (15, 2.6, 0.5)
    fps: int = 60
    seed: int = 0

    def __post_init__(self):
        self.setup = wide, high, distance = SETUPS[self.category]
        self.matrix, self.focal = camera(distance, place=(3.0, 12.0, 1.7))
        self.lane, self.run = distance + 2, Slalom(top_speed=3.2)
        gate = distance - 4
        world = [(wide / 2, 0, 0), (wide / 2, 0, high), (-wide / 2, 0, high), (-wide / 2, 0, 0), (0, distance, 0),
                 (5.8, gate, 0), (4.3, gate, 0), (4, self.lane, 0), (-4, self.lane, 0)]
        rng = np.random.default_rng(self.seed)
        self.marks = [tuple(seen(self.matrix, point)[0] + rng.normal(0, 1.5, 2)) for point in world]
        self.cones = [world[5], world[6], *((4 - m, self.lane, 0) for m in (0, 2, 4, 6, 8))]
        self.sprint, self.back = self.run.split(7.7), self.run.split(0, back=True)
        self.kick = self.run.start + self.run.split(-0.9, back=True)
        self.strike = self.kick + 1.5
        self.origin = np.array([4 + 1.2, self.lane, 0.105])
        target = np.array([5.05 + self.pass_aim, gate, 0.105])
        self.way = (target - self.origin) / np.linalg.norm(target - self.origin)
        self.path, self.end = flight((0, distance), *self.shot)

    def player(self, time):
        """Position au sol du joueur."""
        if time < self.kick:
            m = float(self.run.position(time))
            back = time > self.run.start + self.run.split(8, back=True)
            return np.array([4 - m, self.lane + (0.45 * np.cos(np.pi * m / 2) if back else -0.5), 0])
        here = np.array([4.9, self.lane + 0.45 * np.cos(0.45 * np.pi), 0])
        there = np.array([0.35, self.setup[2] + 0.4, 0])
        return here + (there - here) * np.clip((time - self.kick - 0.2) / 1.3, 0, 1)

    def balls(self, time):
        """Le ballon conduit puis passé, et celui du tir."""
        turned = self.run.start + self.run.split(8.4)
        if time < turned:
            first = np.array([-4.9, self.lane, 0.105])
        elif time < self.kick:
            first = np.array([4 - float(self.run.position(time + 0.12)), self.player(time + 0.12)[1] - 0.15, 0.105])
            first = first + (self.origin - first) * np.clip((time - self.kick + 0.25) / 0.25, 0, 1)
        else:
            late = time - self.kick
            first = self.origin + self.way * min(7.5 * late - 0.4 * late**2, 14)
        index = int((time - self.strike) * 240)
        if index < 0:
            second = self.path[0]
        elif index < len(self.path):
            second = self.path[index]
        else:
            late = time - self.strike - len(self.path) / 240
            second = np.array([self.end[0], -min(0.8, late * 10), max(0.105, self.end[2] - 5 * late**2)])
        return first, second

    def write(self, path):
        rng = np.random.default_rng(self.seed)
        texture = cv2.GaussianBlur(rng.integers(0, 255, (*SIZE, 3), np.uint8), (0, 0), 3).astype(int) - 127
        field = np.clip(np.full((*SIZE, 3), (70, 130, 80)) + texture, 0, 255).astype(np.uint8)
        horizon = int(seen(self.matrix, (0, -40, 0))[0][1])
        field[:horizon] = np.clip(np.full((horizon, SIZE[1], 3), (150, 140, 120)) + texture[:horizon], 0, 255)
        cv2.polylines(field, [np.int32(self.marks[:4])], False, (240, 240, 240), 7, cv2.LINE_AA)
        for cone in self.cones:
            (x, y), depth = seen(self.matrix, cone)
            cv2.circle(field, (int(x), int(y)), int(0.09 * self.focal / depth), (0, 110, 255), -1, cv2.LINE_AA)
        noise = [rng.normal(0, 4, (*SIZE, 1)).astype(np.int16).repeat(3, 2) for _ in range(3)]

        def draw_player(image, time):
            place = self.player(time)
            (x, y), depth = seen(self.matrix, place)
            meter, x, y = self.focal / depth, int(x), int(y)
            swing = 0.3 * np.sin(8 * time) * min(1.0, 4 * np.linalg.norm(self.player(time + 0.05) - place))
            for side in (1, -1):
                foot = (int(x + side * swing * meter), int(y - 0.05 * meter))
                cv2.line(image, (x, int(y - 0.8 * meter)), foot, (60, 40, 40), int(0.12 * meter))
            cv2.line(image, (x, int(y - 0.8 * meter)), (x, int(y - 1.2 * meter)), (40, 40, 190), int(0.3 * meter))
            cv2.circle(image, (x, int(y - 1.4 * meter)), int(0.11 * meter), (110, 140, 190), -1)

        def frames():
            for index in range(int((self.strike + 2.2) * self.fps)):
                time, image = index / self.fps, field.copy()
                draw_player(image, time)
                for rank in (0, 1):
                    layers = []
                    for late in np.linspace(0, 1 / 180, 3):
                        centre, depth = seen(self.matrix, self.balls(time + late)[rank])
                        layers.append((centre, 0.105 * self.focal / depth))
                    low = np.maximum(np.min([c - r - 2 for c, r in layers], axis=0), 0).astype(int)
                    high = np.max([c + r + 3 for c, r in layers], axis=0).astype(int)
                    if (high <= 0).any() or low[0] >= SIZE[1] or low[1] >= SIZE[0]:
                        continue
                    part = image[low[1]:high[1], low[0]:high[0]]
                    part[:] = np.mean([cv2.circle(part.copy(), tuple(int(v * 16) for v in c - low), int(r * 16),
                                                  (235, 235, 235), -1, cv2.LINE_AA, 4) for c, r in layers], axis=0)
                yield time, cv2.add(image, noise[index % 3], dtype=cv2.CV_8U)

        write_video(path, frames())
        return path


SCENES = {"u8": Circuit("u8"), "à côté": Circuit("u10", pass_aim=1.3, shot=(13, -0.3, 0.11), seed=1),
          "u14": Circuit("u14", shot=(18, 0.5, 3.4), seed=2), "30 images/s": Circuit("u12", pass_aim=-0.4, fps=30, seed=3)}


@pytest.mark.parametrize("name", SCENES)
def test_circuit_times_pass_and_shot(tmp_path, name):
    scene = SCENES[name]
    path = scene.write(tmp_path / "p.mp4")
    result, track, _ = analyse_circuit(path, scene.marks, category=scene.category)
    assert [alert for alert in result.alertes if "images/s" not in alert] == []
    assert result.chrono_s == pytest.approx(scene.strike - scene.run.start, abs=0.15)
    # Le joueur court à 50 cm des plots, vu en biais : seule la limite entre les deux étapes en souffre.
    assert result.etape_sprint_s == pytest.approx(scene.sprint, abs=0.2)
    assert result.etape_slalom_s == pytest.approx(scene.back - scene.sprint, abs=0.2)
    assert result.passe_reussie == (abs(scene.pass_aim) < 0.75)
    assert result.tirs[0]["points"] == points(scene.shot, scene.setup[:2]) and result.plots_deplaces == 0
    assert result.parcours_s == pytest.approx(result.chrono_s + 2 * (not result.passe_reussie) + 3 - result.tirs[0]["points"])
    if name == "u8":
        write_annotated(path, tmp_path / "a.mp4", track, None, result, "de")
        assert sum(1 for _ in read_frames(tmp_path / "a.mp4")) > 300


def test_marks_are_needed(tmp_path):
    with pytest.raises(ConesNotFound):
        analyse_circuit(tmp_path / "p.mp4")
