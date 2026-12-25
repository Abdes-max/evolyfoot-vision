"""Passes contre un mur : reconnaissance du ballon simulée, avec des oublis, des erreurs et du bruit ; le compte est réel."""

import itertools
from dataclasses import dataclass

import cv2
import numpy as np
import pytest

from evolyvision import wall
from evolyvision.detection import BALL, PERSON
from evolyvision.video import VideoError, write_video
from evolyvision.wall import analyse_wall, count, find_bounces

METER, LINE = 250, 480 + 750  # mur en x = 480, ballon posé à 3 m


@dataclass
class Passes:
    """Ballon passé au mur puis repris. `speeds` : vitesses possibles d'une passe, en m/s."""

    speeds: tuple = (4, 9)
    length: float = 30
    mirrored: bool = False
    seed: int = 0

    def __post_init__(self):
        rng, time, self.trips, self.hits = np.random.default_rng(self.seed), 3.0, [], []
        while time < 3 + self.length:
            speed = rng.uniform(*self.speeds)
            hit = time + 3 / speed
            back = hit + 3 / (speed * rng.uniform(0.4, 0.65))
            self.trips.append((time, hit, back))
            self.hits.append(hit)
            time = back + rng.uniform(0.05, 0.6)
        self.finish = time + 1

    def ball_at(self, time):
        x = LINE
        for start, hit, back in self.trips:
            if start <= time < hit:
                x = LINE - (time - start) / (hit - start) * 3 * METER
            elif hit <= time < back:
                x = 480 + (time - hit) / (back - hit) * 3 * METER
        return (1920 - x if self.mirrored else x), 850

    def detect(self, times, missed=0.25, wrong=0.2):
        """Remplace le modèle : ne voit que la zone demandée, à l'instant suivant de `times`."""
        rng, clock = np.random.default_rng(self.seed), iter(times)

        def detect(image=None, area=None):
            (x, y), balls = self.ball_at(next(clock)), []
            left, top, width, height = area or (0, 0, 1920, 1080)
            if left < x < left + width and top < y < top + height and rng.random() > missed:
                size = 0.21 * METER * rng.uniform(0.9, 1.15)
                balls.append([x + rng.normal(0, 3), y + rng.normal(0, 3), size, size, rng.uniform(0.2, 0.95)])
            if rng.random() < wrong:
                balls.append([left + rng.uniform(0, width), top + rng.uniform(0, height), 50, 55, rng.uniform(0.03, 0.5)])
            player = 1920 - LINE - 80 if self.mirrored else LINE + 80
            return {PERSON: np.array([[player, 600, 180, 520, 0.9]]), BALL: np.array(balls).reshape(-1, 5)}
        return detect

    def write(self, path):
        """Ballon flou avec son ombre, lumière qui change, bruit, et jambe du joueur qui entre dans la zone toutes les 5 s."""
        rng = np.random.default_rng(self.seed)
        texture = cv2.GaussianBlur(rng.integers(0, 255, (1080, 1920, 3), np.uint8), (0, 0), 3)
        field = np.clip(np.full_like(texture, (70, 130, 80)) + (texture.astype(int) - 127), 0, 255).astype(np.uint8)
        edge = slice(1440, None) if self.mirrored else slice(0, 480)
        field[:800, edge] = (150, 165, 175)
        noise = [rng.normal(0, 4, (1080, 1920, 1)).astype(np.int16).repeat(3, 2) for _ in range(3)]

        def frames():
            for index in range(int(self.finish * 30)):
                time, image = index / 30, field.copy()
                for x, y in (self.ball_at(time + late) for late in np.linspace(0, 0.008, 4)):
                    cv2.ellipse(image, (int(x) + 15, int(y) + 26), (30, 7), 0, 0, 360, (35, 65, 40), -1)
                blurred = np.mean([cv2.circle(image.copy(), (int(x), int(y)), 26, (235, 235, 235), -1)[800:900]
                                   for x, y in (self.ball_at(time + late) for late in np.linspace(0, 0.008, 4))], axis=0)
                image[800:900] = blurred
                if time % 5 < 0.4:
                    x = 1920 - 950 if self.mirrored else 950
                    cv2.line(image, (x, 300), (x, 880), (60, 40, 40), 70)
                light = 1 + 0.15 * np.sin(time / 6)
                yield time, cv2.add(cv2.convertScaleAbs(image, alpha=light), noise[index % 3], dtype=cv2.CV_8U)

        write_video(path, frames())
        return path


SETUP = wall.Setup(480, -1, 850, 0.21 * METER)
SCENES = {"normal": Passes(), "rapide": Passes(speeds=(9, 13), seed=1), "lent": Passes(speeds=(2, 4), seed=2)}


@pytest.mark.parametrize("missed", [0.0, 0.25])
@pytest.mark.parametrize("name", SCENES)
def test_passes_are_counted(name, missed):
    scene = SCENES[name]
    times = np.arange(0, scene.finish, wall.STEP_S)
    detect, area = scene.detect(times, missed), SETUP.area((1080, 1920))
    bounces = find_bounces(times, [detect(None, area)[BALL] for _ in times], SETUP)[1]
    expected = [hit for hit in scene.hits if hit <= scene.hits[0] + 30]
    print(name, missed, len(count(bounces)), len(expected))
    assert abs(len(count(bounces)) - len(expected)) <= (1 if missed else 0)


@pytest.mark.parametrize("mirrored", [False, True])
def test_full_analysis_finds_the_wall_on_either_side(tmp_path, monkeypatch, mirrored):
    scene = Passes(length=12, mirrored=mirrored, seed=3)
    # Le modèle ne sert qu'à la mise en place : joueur, puis ballon posé.
    monkeypatch.setattr(wall, "detect", scene.detect(itertools.repeat(0.0), 0, 0))
    result, track, _ = analyse_wall(scene.write(tmp_path / "m.mp4"))
    assert track.setup.side == (1 if mirrored else -1)
    assert track.setup.wall == pytest.approx(1440 if mirrored else 480, abs=90)
    print(result.passes, len(scene.hits))
    assert abs(result.passes - len(scene.hits)) <= 1 and "trop courte" in result.alertes[0]


def test_unusable_videos_are_refused(tmp_path, monkeypatch):
    path = tmp_path / "m.mp4"
    write_video(path, ((i / 30, np.full((360, 640, 3), 90, np.uint8)) for i in range(90)))
    monkeypatch.setattr(wall, "detect", lambda *_: {PERSON: np.empty((0, 5)), BALL: np.empty((0, 5))})
    with pytest.raises(VideoError, match="Joueur introuvable"):
        analyse_wall(path)
    monkeypatch.setattr(wall, "detect", lambda *_: {PERSON: np.array([[500, 200, 60, 200, 0.9]]), BALL: np.empty((0, 5))})
    with pytest.raises(VideoError, match="Ballon introuvable au départ"):
        analyse_wall(path)
