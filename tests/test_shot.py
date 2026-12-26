"""Tirs au but : scènes de synthèse vues par une caméra connue, avec freinage de l'air, rebonds, joueur et bruit."""

from dataclasses import dataclass

import cv2
import numpy as np
import pytest

from evolyvision.render import write_annotated
from evolyvision.shot import SETUPS, analyse_shots, find_view
from evolyvision.sprint import ConesNotFound
from evolyvision.video import VideoError, read_frames, write_video

SIZE = (1080, 1920)
# Vitesse au départ (m/s), point visé (x, z) sur la ligne de but.
AIMS = {"mixte": ((15, 2.6, 0.5), (12, -0.4, 0.1), (17, -2.2, 1.7)), "dehors": ((14, 3.9, 0.6), (18, 0.5, 3.0), (13, 1.6, 0.11))}


def camera(distance, focal=1450.0, place=(3.0, 5.0, 1.5)):
    """Téléphone 5 m derrière la ligne de tir, décalé de 3 m, tourné vers le but."""
    here = np.array([place[0], distance + place[1], place[2]])
    ahead = np.array([0.3, 0, 0.6]) - here
    ahead /= np.linalg.norm(ahead)
    right = np.cross(ahead, [0, 0, 1])
    right /= np.linalg.norm(right)
    turn = np.stack([right, np.cross(ahead, right), ahead])
    lens = np.array([[focal, 0, SIZE[1] / 2], [0, focal, SIZE[0] / 2], [0, 0, 1]])
    return lens @ np.hstack([turn, -(turn @ here)[:, None]]), focal


def seen(matrix, point):
    x, y, depth = matrix @ [*point, 1]
    return np.array([x / depth, y / depth]), depth


def flight(start, speed, aim_x, aim_z):
    """Positions toutes les 1/240 s, avec l'air, la pesanteur et les rebonds, réglées pour viser le point voulu."""
    def run(side, up, path=None):
        place, move = np.array([*start, 0.105]), np.array([side, -np.sqrt(speed**2 - side**2 - up**2), up])
        while place[1] > 0:
            if path is not None:
                path.append(place.copy())
            move = move - (0.013 * np.linalg.norm(move) * move + [0, 0, 9.81]) / 240
            place = place + move / 240
            if place[2] < 0.105:
                place[2], move[2] = 0.105, -0.55 * move[2] if move[2] < -0.6 else 0
        return place
    ups = np.linspace(0, 0.55 * speed, 60) if aim_z > 0.12 else [0.0]
    up = min(ups, key=lambda up: abs(run(0, up)[2] - aim_z))
    side = 0.0
    for _ in range(6):
        side += (aim_x - run(side, up)[0]) * speed / start[1]
    path = []
    end = run(side, up, path)
    return np.array(path), end


@dataclass
class Shots:
    category: str = "u10"
    aims: tuple = AIMS["mixte"]
    fps: int = 60
    seed: int = 0
    dribbled: bool = False  # le ballon arrive à 4 m/s depuis 5 m derrière la ligne

    def __post_init__(self):
        self.setup = SETUPS[self.category]
        self.matrix, self.focal = camera(self.setup[2])
        self.paths = [(2.5 + 3 * i, *flight(((i - 1) * 0.5, self.setup[2]), *aim)) for i, aim in enumerate(self.aims)]
        self.speeds = [np.linalg.norm(end - path[0]) / (len(path) / 240) for _, path, end in self.paths]
        wide, high, distance = self.setup
        rng = np.random.default_rng(self.seed)
        points = [(wide / 2, 0, 0), (wide / 2, 0, high), (-wide / 2, 0, high), (-wide / 2, 0, 0), (0, distance, 0)]
        self.marks = [tuple(seen(self.matrix, point)[0] + rng.normal(0, 1.5, 2)) for point in points]

    def ball(self, rank, time):
        start, path, end = self.paths[rank]
        index = (time - start) * 240
        if index < 0:
            return path[0] + ([0, 4 * (start - time), 0] if self.dribbled else [0, 0, 0])
        if index < len(path):
            return path[int(index)]
        late = time - start - len(path) / 240  # dans le filet, ou plus loin s'il est à côté
        inside = abs(end[0]) < self.setup[0] / 2 and end[2] < self.setup[1]
        return np.array([end[0], -min(0.8 if inside else 12, late * 10), max(0.105, end[2] - 5 * late**2)])

    def write(self, path):
        rng = np.random.default_rng(self.seed)
        texture = cv2.GaussianBlur(rng.integers(0, 255, (*SIZE, 3), np.uint8), (0, 0), 3).astype(int) - 127
        field = np.clip(np.full((*SIZE, 3), (70, 130, 80)) + texture, 0, 255).astype(np.uint8)
        horizon = int(seen(self.matrix, (0, -40, 0))[0][1])
        field[:horizon] = np.clip(np.full((horizon, SIZE[1], 3), (150, 140, 120)) + texture[:horizon], 0, 255)
        corners = np.int32(self.marks[:4])
        cv2.polylines(field, [corners], False, (240, 240, 240), 9, cv2.LINE_AA)
        noise = [rng.normal(0, 4, (*SIZE, 1)).astype(np.int16).repeat(3, 2) for _ in range(3)]

        def frames():
            for index in range(int(11 * self.fps)):
                time, image = index / self.fps, field.copy()
                for rank, (start, _, _) in enumerate(self.paths):
                    # Le joueur arrive de derrière, frappe et s'arrête, puis revient sur le côté.
                    run = [start - 0.9, start, start + 0.4, start + 1.6]
                    ahead = np.interp(time, run, [4.0 if self.dribbled else 3.2, 0.35, -0.3, 1.2])
                    if start - 0.9 < time < start + 1.6:
                        aside = (rank - 1) * 0.5 - 0.25
                        foot, depth = seen(self.matrix, (aside, self.setup[2] + ahead, 0))
                        meter = self.focal / depth
                        x, y = map(int, foot)
                        cv2.line(image, (x, y), (x, int(y - 0.7 * meter)), (60, 40, 40), int(0.14 * meter))
                        cv2.line(image, (x, int(y - 0.7 * meter)), (x, int(y - 1.2 * meter)), (40, 40, 190), int(0.34 * meter))
                        cv2.circle(image, (x, int(y - 1.35 * meter)), int(0.11 * meter), (110, 140, 190), -1)
                    if self.dribbled and time < start - 1:
                        continue
                    layers = []
                    for late in np.linspace(0, 1 / 180, 4):  # flou de bougé
                        centre, depth = seen(self.matrix, self.ball(rank, time + late))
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


def points(aim, goal):
    x, z = abs(aim[1]) / (goal[0] / 2), aim[2] / goal[1]
    return 0 if x > 1 or z > 1 else 1 if x < 1 / 3 else 2 if x < 2 / 3 else 3


@pytest.mark.parametrize("category, aims, fps", [
    ("u8", "mixte", 60), ("u10", "dehors", 60), ("u12", "mixte", 30), ("u14", "dehors", 60)])
def test_shots_are_placed_and_timed(tmp_path, category, aims, fps):
    scene = Shots(category, AIMS[aims], fps)
    result, track, _ = analyse_shots(scene.write(tmp_path / "t.mp4"), scene.marks, category=category)
    for shot, (start, _, end), speed in zip(track.shots, scene.paths, scene.speeds, strict=False):
        print(category, f"départ {shot.start - start:+.2f} x {shot.crossing[0] - end[0]:+.2f} z {shot.crossing[1] - end[2]:+.2f} "
              f"vitesse {shot.mean_speed:.1f}/{speed:.1f} vu {shot.seen} erreur {shot.error:.3f} rebond {shot.bounce:.2f}")
    assert len(track.shots) == 3 and result.alertes == []
    for shot, (_, _, end), speed in zip(track.shots, scene.paths, scene.speeds, strict=True):
        assert abs(shot.crossing[0] - end[0]) < 0.3 and abs(shot.crossing[1] - end[2]) < 0.3
        assert shot.mean_speed == pytest.approx(speed, rel=0.08)
    assert [one["points"] for one in result.tirs] == [points(aim, scene.setup[:2]) for aim in scene.aims]


def test_shots_after_a_dribble_ignore_the_dribble(tmp_path):
    scene = Shots(dribbled=True, seed=2)
    path = scene.write(tmp_path / "t.mp4")
    result, track, _ = analyse_shots(path, scene.marks, category="u10")
    assert len(track.shots) == 3 and result.alertes == []
    for shot, (start, _, end), speed in zip(track.shots, scene.paths, scene.speeds, strict=True):
        print(f"départ {shot.start - start:+.2f} x {shot.crossing[0] - end[0]:+.2f} z {shot.crossing[1] - end[2]:+.2f} "
              f"vitesse {shot.mean_speed:.1f}/{speed:.1f}")
        assert abs(shot.start - start) < 0.2 and abs(shot.crossing[0] - end[0]) < 0.3 and abs(shot.crossing[1] - end[2]) < 0.3
        assert shot.mean_speed == pytest.approx(speed, rel=0.08)
    write_annotated(path, tmp_path / "a.mp4", track, None, result)
    assert max(time for time, _ in read_frames(tmp_path / "a.mp4")) > track.shots[-1].end


def test_marks_are_needed_and_checked(tmp_path):
    scene = Shots()
    with pytest.raises(ConesNotFound):
        analyse_shots(tmp_path / "t.mp4")
    with pytest.raises(VideoError, match="mal placés"):
        find_view(scene.marks[::-1], SIZE, scene.setup)
    assert find_view(scene.marks, SIZE, scene.setup).error_m < 0.1
    # Un but d'une autre taille ne s'accorde pas aux repères. Une mauvaise distance de tir, elle, ne se voit presque pas.
    assert find_view(scene.marks, SIZE, (4.0, 2.1, 10.0)).error_m > 0.25


def test_video_without_a_shot_is_refused(tmp_path):
    path, scene = tmp_path / "v.mp4", Shots()
    rng = np.random.default_rng(0)
    still = rng.integers(60, 180, (*SIZE, 3), np.uint8)
    write_video(path, ((i / 30, still) for i in range(60)))
    with pytest.raises(VideoError, match="Aucun tir reconnu"):
        analyse_shots(path, scene.marks, category="u10")
