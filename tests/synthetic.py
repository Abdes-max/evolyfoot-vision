"""Sprint de synthèse vu en perspective, avec des temps exacts connus."""

from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from evolyvision.audio import make_beep
from evolyvision.video import write_video

WIDTH, HEIGHT = 1920, 1080


@dataclass
class Scene:
    top_speed: float = 7.0
    tau: float = 0.9
    beep: float = 2.5
    reaction: float = 0.4
    fps: float = 60
    jitter: float = 0.0  # cadence variable, en fraction d'image
    leftward: bool = False
    yaw_deg: float = 0.0
    sound: bool = True
    lane_offset: float = 0.0  # joueur décalé derrière les plots
    visible_cones: bool = True
    marks: tuple = (0, 5, 10, 15)
    center: float = 7.5
    distance: float = 14.0
    shake_px: float = 0.0  # téléphone tenu à la main : lente dérive et tremblement

    @property
    def start(self) -> float:
        return self.beep + self.reaction

    def position(self, time):
        t = np.maximum(0, np.asarray(time, float) - self.start)
        return self.top_speed * (t - self.tau * (1 - np.exp(-t / self.tau)))

    def split(self, meters: float) -> float:
        grid = np.linspace(0, 8, 80001)
        return float(np.interp(meters, self.position(grid + self.start), grid))

    @property
    def finish(self) -> float:
        return self.split(15)

    def speed_at(self, meters: float) -> float:
        return self.top_speed * (1 - np.exp(-self.split(meters) / self.tau))

    def project(self, meters: float, up: float = 0.0, depth: float = 0.0) -> tuple[float, float]:
        """Caméra à `distance` de la ligne, à 1,5 m de hauteur, tournée de yaw_deg."""
        x, z = (meters - self.center) * (-1 if self.leftward else 1), self.distance + depth
        yaw = np.radians(self.yaw_deg)
        x, z = x * np.cos(yaw) - z * np.sin(yaw), x * np.sin(yaw) + z * np.cos(yaw)
        focal = 1250
        return WIDTH / 2 + focal * x / z, HEIGHT / 2 - focal * (up - 1.5) / z

    @property
    def cones(self):
        return [self.project(meters) for meters in self.marks]

    def write(self, path: Path) -> Path:
        rng = np.random.default_rng(1)
        texture = cv2.GaussianBlur(rng.integers(0, 255, (HEIGHT, WIDTH, 3), np.uint8), (0, 0), 3)
        field = np.clip(np.full_like(texture, (70, 130, 80)) + (texture.astype(int) - 127), 0, 255).astype(np.uint8)
        field[: HEIGHT // 2] = np.clip(field[: HEIGHT // 2].astype(int) + 60, 0, 255)
        for x, y in self.cones if self.visible_cones else []:
            cv2.circle(field, (int(x), int(y)), 9, (0, 110, 255), -1)
        noise = [np.repeat(rng.normal(0, 4, (HEIGHT, WIDTH, 1)).astype(np.int16), 3, 2) for _ in range(4)]
        count = int((self.start + self.finish + 0.6) * self.fps)
        times = (np.arange(count) + rng.uniform(-self.jitter, self.jitter, count)) / self.fps
        times = np.maximum(times, 0)

        def frames():
            for index, time in enumerate(times):
                image = field.copy()
                self._extras(image, time)
                self._runner(image, float(self.position(time)), time)
                if self.shake_px:
                    image = cv2.warpAffine(image, self._hand(time), (WIDTH, HEIGHT), borderMode=cv2.BORDER_REFLECT)
                yield float(time), cv2.add(image, noise[index % 4], dtype=cv2.CV_8U)

        audio = None
        if self.sound:
            signal = make_beep(self.beep)
            signal = np.pad(signal, (0, max(0, int(times[-1] * 48000) - len(signal))))
            audio = (48000, 0.4 * signal + rng.normal(0, 0.02, len(signal)))
        write_video(path, frames(), audio)
        return path

    def _extras(self, image, time):
        """Ce qui bouge en plus du joueur."""

    def _hand(self, time):
        """Nul à la première image, où les plots sont pointés."""
        x = self.shake_px * (0.8 * np.sin(0.9 * time) + 0.2 * np.sin(11 * time))
        y = self.shake_px * (0.5 * np.sin(0.6 * time) + 0.1 * np.sin(13 * time))
        matrix = cv2.getRotationMatrix2D((WIDTH / 2, HEIGHT / 2), 0.02 * x, 1)
        matrix[:, 2] += x, y
        return matrix

    def _runner(self, image, meters, time):
        depth = self.lane_offset
        swing = 0.35 * np.sin(meters * 4) * min(1, meters)
        point = lambda dx, up: tuple(int(round(v * 16)) for v in self.project(meters + dx, up, depth))
        ppm = 1250 / self.distance
        line = lambda a, b, color, width: cv2.line(image, point(*a), point(*b), color, max(1, int(width * ppm)), cv2.LINE_AA, 4)
        for side in (1, -1):
            line((0, 0.9), (side * swing, 0.08), (40, 40, 40), 0.13)
            line((0, 1.4), (-side * swing, 1.0), (150, 170, 220), 0.09)
        line((0, 0.9), (0, 1.4), (200, 40, 30), 0.3)
        cv2.circle(image, point(0, 1.65), int(0.12 * ppm * 16), (150, 170, 220), -1, cv2.LINE_AA, 4)


@dataclass
class Shuttle(Scene):
    """Aller-retour avec ballon : accélère, freine jusqu'au demi-tour, puis franchit le départ sans ralentir."""

    top_speed: float = 4.5
    push: float = 3.0  # accélération et freinage, en m/s²
    turn: float = 15.2

    def __post_init__(self):
        self._clock = np.linspace(0, 30, 30001)
        step, place, speed, back, places = self._clock[1], 0.0, 0.0, False, []
        for _ in self._clock:
            places.append(place)
            back = back or self.turn - place <= speed**2 / (2 * self.push)
            speed = max(-self.top_speed, speed - self.push * step) if back else min(self.top_speed, speed + self.push * step)
            place += speed * step
        self._places = np.array(places)

    def position(self, time):
        return np.interp(np.asarray(time, float) - self.start, self._clock, self._places)

    def split(self, meters: float, back: bool = False) -> float:
        peak = int(self._places.argmax())
        if back:
            return float(np.interp(-meters, -self._places[peak:], self._clock[peak:]))
        return float(np.interp(meters, self._places[: peak + 1], self._clock[: peak + 1]))

    @property
    def finish(self) -> float:
        return self.split(0, back=True)

    def _runner(self, image, meters, time):
        ahead = 0.6 * np.sign(self.position(time + 0.05) - meters or 1)
        ball = tuple(int(v) for v in self.project(meters + ahead, 0.11, self.lane_offset))
        cv2.circle(image, ball, 10, (240, 240, 240), -1, cv2.LINE_AA)
        super()._runner(image, meters, time)


@dataclass
class Slalom(Scene):
    """Slalom : le joueur part 1 m avant le premier plot et passe d'un côté puis de l'autre des suivants."""

    top_speed: float = 2.5
    tau: float = 0.5
    marks: tuple = (0, 2, 4, 6, 8)
    center: float = 4.0
    distance: float = 14.0
    knocked: int | None = None  # plot déplacé de 40 cm au passage du joueur

    def position(self, time):
        return super().position(time) - 1

    @property
    def finish(self) -> float:
        return self.split(8) + 0.5  # filmé un peu après le dernier plot

    def write(self, path):
        self._kept = self.visible_cones
        self.visible_cones = False  # dessinés à part : l'un d'eux peut bouger
        try:
            return super().write(path)
        finally:
            self.visible_cones = self._kept

    def _extras(self, image, time):
        for index, meters in enumerate(self.marks if self._kept else ()):
            moved = index == self.knocked and self.position(time) > meters
            x, y = self.project(meters + 0.4 * moved)
            cv2.circle(image, (int(x), int(y)), 11, (0, 110, 255), -1)

    def _runner(self, image, meters, time):
        self.lane_offset = float(0.45 * np.cos(np.pi * meters / 2))
        cv2.circle(image, tuple(int(v) for v in self.project(meters + 0.4, 0.11, self.lane_offset)), 14, (240, 240, 240), -1)
        super()._runner(image, meters, time)
