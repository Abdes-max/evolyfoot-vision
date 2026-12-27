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
        times = self._times(rng)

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

    def _times(self, rng):
        count = int((self.start + self.finish + 0.6) * self.fps)
        return np.maximum(0, (np.arange(count) + rng.uniform(-self.jitter, self.jitter, count)) / self.fps)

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
class Dashes(Scene):
    """Sprints répétés : part d'un bout, freine après l'autre, y revient en marchant, attend, puis repart en sens inverse."""

    top_speeds: tuple = (6.0, 6.0, 5.8, 5.6, 5.4, 5.4)
    every: float = 25.0
    first: float = 3.0
    fps: float = 30
    sound: bool = False

    def __post_init__(self):
        step, places = 0.002, []
        for index, top in enumerate(self.top_speeds):
            begin = self.first + index * self.every
            ran = lambda t, top=top: top * (t - self.tau * (1 - np.exp(-t / self.tau)))
            t = np.arange(0, self.every, step)
            out = np.minimum(ran(t), 17.0)
            stop = float(t[np.argmax(out >= 17.0)])
            out = np.where(t > stop + 1, np.maximum(15.0, 17.0 - (t - stop - 1)), out)
            places.append((begin, out if index % 2 == 0 else 15 - out))
        self._clock = np.concatenate([[0.0], *[begin + np.arange(len(out)) * step for begin, out in places]])
        self._places = np.concatenate([[0.0], *[out for _, out in places]])

    def position(self, time):
        return np.interp(np.asarray(time, float), self._clock, self._places)

    @property
    def truth(self) -> list[float]:
        grid = np.linspace(0, 8, 80001)
        return [float(np.interp(15, top * (grid - self.tau * (1 - np.exp(-grid / self.tau))), grid)) for top in self.top_speeds]

    @property
    def start(self) -> float:
        return self.first

    @property
    def finish(self) -> float:
        return self.every * (len(self.top_speeds) - 1) + 5

    def _times(self, rng):
        """Peu d'images pendant les repos : la vidéo de test se fait trois fois plus vite."""
        times = super()._times(rng)
        since = (times - self.first) % self.every
        return times[(since < 5.5) | (since > self.every - 3.5) | (np.arange(len(times)) % 6 == 0)]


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
class Slalom(Shuttle):
    """Slalom aller-retour : départ 1 m avant le premier plot, demi-tour derrière le dernier, d'un côté puis de l'autre."""

    top_speed: float = 2.5
    turn: float = 9.6  # depuis le départ : 60 cm après le dernier plot
    marks: tuple = (0, 2, 4, 6, 8)
    center: float = 4.0
    knocked: int | None = None  # plot déplacé de 40 cm au premier passage du joueur

    def position(self, time):
        return super().position(time) - 1

    def split(self, meters: float, back: bool = False) -> float:
        return super().split(meters + 1, back)

    @property
    def finish(self) -> float:
        return self.split(0, back=True) + 3 / self.top_speed  # filmé 3 m après le premier plot

    def write(self, path):
        self._kept = self.visible_cones
        self.visible_cones = False  # dessinés à part : l'un d'eux peut bouger
        try:
            return super().write(path)
        finally:
            self.visible_cones = self._kept

    def _extras(self, image, time):
        for index, meters in enumerate(self.marks if self._kept else ()):
            moved = index == self.knocked and time > self.start + self.split(meters)
            x, y = self.project(meters + 0.4 * moved)
            cv2.circle(image, (int(x), int(y)), 11, (0, 110, 255), -1)

    def _runner(self, image, meters, time):
        way = float(self.position(time + 0.05) - meters) / 0.05 / self.top_speed  # 1 à l'aller, -1 au retour
        self.lane_offset = float(0.45 * np.cos(np.pi * meters / 2)) * (way if time > self.start + 1 else 1)
        super()._runner(image, meters, time)


@dataclass
class Juggling:
    """Joueur de profil, à 4 m. Chaque série : hauteurs des touches ; entre deux, le ballon rebondit au sol puis est repris."""

    runs: tuple = ((0.5, 0.45, 0.55, 0.5), (0.5, 0.6, 0.5))
    rise: float = 0.45  # hauteur gagnée après chaque touche, en m
    fps: float = 60
    ball: tuple = (240, 240, 240)
    distance: float = 4.0
    seed: int = 1

    def __post_init__(self):
        """Suite de vols : (début, fin, hauteur de départ, vitesse verticale, place, vitesse latérale)."""
        rng, time, self.flights, self.touches, self.series = np.random.default_rng(self.seed), 1.0, [], [], []
        for heights in self.runs:
            level, speed, x = 1.0, 0.0, 0.45  # lâché des mains
            for target, following in zip(heights, [*heights[1:], 0.0], strict=True):
                time, level, speed, x = self._fly(time, level, speed, x, target, 0.45 + rng.uniform(-0.12, 0.12))
                self.touches.append(time)
                speed = np.sqrt(2 * 9.81 * (max(0.0, following - level) + self.rise * rng.uniform(0.75, 1.3)))
            self.series.append(len(heights))
            for _ in range(3):
                time, level, down, x = self._fly(time, level, speed, x, 0.11, x + 0.1)
                speed = -0.7 * down
            time += 1.5  # ramassé
        self.finish = time

    def _fly(self, time, level, speed, x, target, goal):
        length = (speed + np.sqrt(speed**2 + 2 * 9.81 * (level - target))) / 9.81
        self.flights.append((time, time + length, level, speed, x, (goal - x) / length))
        return time + length, target, speed - 9.81 * length, goal

    def ball_at(self, time):
        for start, end, level, speed, x, drift in self.flights:
            if start <= time < end:
                t = time - start
                return x + drift * t, level + speed * t - 9.81 * t**2 / 2
        return None  # dans les mains, cachées par le corps

    def _point(self, x, up):
        focal = 1250
        return int(WIDTH / 2 + focal * x / self.distance), int(0.55 * HEIGHT - focal * (up - 0.6) / self.distance)

    def write(self, path: Path) -> Path:
        rng = np.random.default_rng(self.seed)
        texture = cv2.GaussianBlur(rng.integers(0, 255, (HEIGHT, WIDTH, 3), np.uint8), (0, 0), 3)
        field = np.clip(np.full_like(texture, (70, 130, 80)) + (texture.astype(int) - 127), 0, 255).astype(np.uint8)
        field[: HEIGHT // 3] = np.clip(field[: HEIGHT // 3].astype(int) + 60, 0, 255)
        noise = [np.repeat(rng.normal(0, 4, (HEIGHT, WIDTH, 1)).astype(np.int16), 3, 2) for _ in range(4)]
        ppm = 1250 / self.distance

        def frames():
            for index in range(int((self.finish + 0.5) * self.fps)):
                time, image = index / self.fps, field.copy()
                sway = 0.03 * np.sin(1.7 * time)
                near = min((abs(time - touch) for touch in self.touches), default=1)
                lift = max(0, 1 - near / 0.18)  # la jambe monte vers le ballon
                nearest = min(self.touches, key=lambda touch: abs(time - touch))
                level = self.ball_at(nearest + 1e-6)[1] - 0.16
                knee, foot = (0.2 + sway, 0.45 + 0.25 * lift), (0.05 + 0.38 * lift, 0.05 + (level - 0.05) * lift)
                line = lambda a, b, colour, width, image=image: cv2.line(
                    image, self._point(*a), self._point(*b), colour, int(width * ppm), cv2.LINE_AA)
                line((sway, 0.75), (0, 0.05), (40, 40, 40), 0.13)
                line((sway, 0.75), knee, (40, 40, 40), 0.13)
                line(knee, foot, (225, 225, 225), 0.1)  # chaussette claire, comme le ballon
                line((sway, 0.75), (sway, 1.15), (200, 40, 30), 0.26)
                cv2.circle(image, self._point(sway, 1.32), int(0.11 * ppm), (150, 170, 220), -1, cv2.LINE_AA)
                if place := self.ball_at(time):
                    cv2.circle(image, self._point(*place), int(0.105 * ppm), self.ball, -1, cv2.LINE_AA)
                    cv2.circle(image, self._point(place[0] + 0.03, place[1]), int(0.035 * ppm), (30, 30, 30), -1, cv2.LINE_AA)
                yield time, cv2.add(image, noise[index % 4], dtype=cv2.CV_8U)

        write_video(path, frames())
        return path


@dataclass
class Jumps:
    """Sauts sur place vus de côté : un joueur clair sur fond sombre, que `detect` retrouve dans l'image."""

    heights_cm: tuple[float, ...] = (18, 22, 20)
    fps: float = 60.0
    tall_m: float = 1.4
    first: float = 2.5
    pause: float = 3.0
    tuck: float = 0.0  # genoux remontés en l'air, en mètres
    arms: float = 0.0  # bras levés au-dessus de la tête, en mètres
    slow: float = 1.0  # vidéo au ralenti
    shake: float = 0.0  # tremblement du téléphone, en pixels
    meter: float = 380.0

    def flights(self) -> list[tuple[float, float, float]]:
        lasts = [(8 * height / 981) ** 0.5 for height in self.heights_cm]
        return [(self.first + i * self.pause, self.first + i * self.pause + last, last) for i, last in enumerate(lasts)]

    @property
    def finish(self) -> float:
        return self.first + len(self.heights_cm) * self.pause

    def body(self, time: float) -> tuple[float, float]:
        """Hauteur des pieds et de la tête, en mètres."""
        for start, end, last in self.flights():
            if start <= time <= end:
                up, part = 9.81 / 2 * (time - start) * (end - time), np.sin(np.pi * (time - start) / last)
                return up + self.tuck * part, self.tall_m + 0.06 + up + self.arms * part
            for moment, direction in ((start, 1), (end, -1)):  # flexion avant l'envol et à la réception
                away = direction * (moment - time)
                if 0 < away < 0.5:
                    return 0.0, self.tall_m + 0.06 * (1 - away / 0.5) - 0.3 * np.sin(np.pi * away / 0.5)
        return 0.0, self.tall_m

    def write(self, path: Path) -> Path:
        rng = np.random.default_rng(1)

        def frames():
            for index in range(int(self.finish * self.slow * self.fps)):
                feet, head = self.body(index / self.fps / self.slow)
                image = np.full((960, 720, 3), 40, np.uint8)
                off = rng.normal(0, self.shake) if self.shake else 0
                top, bottom = (int(round(860 - up * self.meter + off)) for up in (head, feet))
                cv2.rectangle(image, (310, top), (410, bottom), (230, 230, 230), -1)
                yield index / self.fps, image

        write_video(path, frames())
        return path

    @staticmethod
    def detect(image, area=None):
        """Remplace le modèle : la place du joueur est lue dans l'image, à un pixel près."""
        rows, columns = np.flatnonzero(image[:, 360, 0] > 130), np.flatnonzero((image[..., 0] > 130).any(0))
        if not len(rows):
            return {1: np.empty((0, 5)), 37: np.empty((0, 5))}
        top, bottom, left, right = rows[0], rows[-1], columns[0], columns[-1]
        return {1: np.array([[(left + right) / 2, (top + bottom) / 2, right - left, bottom - top, 0.95]]), 37: np.empty((0, 5))}


@dataclass(frozen=True)
class Bounds:
    """Sauts en longueur sans élan vus de côté : pieds dessinés à l'échelle, ombres, terrain granuleux."""

    lengths_cm: tuple[float, ...] = (120, 140, 130)
    fps: float = 60.0
    first: float = 2.5
    pause: float = 5.0  # d'un envol au suivant : le joueur revient à sa place en marchant
    way: int = 1
    ground: tuple[int, int, int] = (60, 120, 70)
    shoe: tuple[int, int, int] = (40, 40, 200)
    shadow: float = 0.0  # part de lumière retirée au sol près des pieds
    step: float = 0.0  # pas en avant après la réception, en mètres
    run_up: float = 0.0  # pas d'élan avant l'envol, en mètres
    yaw: float = 0.0  # téléphone de biais, en radians
    cones: bool = True
    distance: float = 6.0
    foot: float = 0.24
    start: float = 1.45  # pointe des pieds au départ, en mètres sur la ligne des plots
    size: tuple[int, int] = (1280, 720)

    FLIGHT = 0.42

    def to_pixel(self, meters):
        """Droite vue par un téléphone tourné de `yaw` : une projection, sans déformation de l'objectif."""
        away, focal = np.asarray(meters, float) - 2.5, 0.66 * self.size[0] * self.distance / 4.0
        depth = self.distance + away * np.sin(self.yaw)
        x = self.size[0] / 2 + focal * away * np.cos(self.yaw) / depth
        return x if self.way > 0 else self.size[0] - x

    def cone_pixels(self) -> list[tuple[float, float]]:
        return [(float(self.to_pixel(meters)), 0.78 * self.size[1]) for meters in (0, 1, 4, 5)]

    def toes(self, time: float) -> tuple[float, float]:
        """Pointe des pieds le long de la ligne et hauteur de la semelle, en mètres."""
        place = self.start
        for index, length in enumerate(self.lengths_cm):
            take_off = self.first + index * self.pause
            landed, reached = take_off + self.FLIGHT, self.start + length / 100 + self.foot
            if time < take_off:
                early = take_off - time
                return place - self.run_up * min(1.0, early / 0.25) * (early < 1.0), 0.0
            if time < landed:
                part = (time - take_off) / self.FLIGHT
                return self.start + part * (reached - self.start), 0.7 * part * (1 - part)
            if time < take_off + self.pause - 1.2:
                back = np.clip((time - landed - 1.2) / 1.6, 0, 1)
                on = reached + self.step * np.clip((time - landed - 0.25) / 0.2, 0, 1)
                return float(on + back * (self.start - on)), 0.0
        return self.start, 0.0

    def write(self, path: Path) -> Path:
        rng = np.random.default_rng(2)
        width, height = self.size
        grain = cv2.GaussianBlur(rng.normal(0, 26, (height, width, 1)).astype(np.float32), (0, 0), 1.2)[..., None]
        field = np.float32(self.ground) + grain * 2
        scale, floor = float(abs(self.to_pixel(3.0) - self.to_pixel(2.0))), 0.78 * height
        if self.cones:
            for x, y in self.cone_pixels():
                corners = np.int32([[x - 0.1 * scale, y], [x + 0.1 * scale, y], [x, y - 0.17 * scale]])
                cv2.fillPoly(field, [corners], (30, 110, 250))

        def frames():
            for index in range(int((self.first + len(self.lengths_cm) * self.pause) * self.fps)):
                toe, up = self.toes(index / self.fps)
                image = field.copy()
                left, right = sorted((float(self.to_pixel(toe - self.foot)), float(self.to_pixel(toe))))
                sole = floor - up * scale
                if self.shadow:
                    dark = np.zeros((height, width, 1), np.float32)
                    cv2.ellipse(dark, (int((left + right) / 2) + 30, int(floor) + 2), (int(0.42 * scale), 10), 0, 0, 360, 1.0, -1)
                    image *= 1 - self.shadow * cv2.GaussianBlur(dark, (0, 0), 3)[..., None]
                cv2.rectangle(image, (round(left), round(sole - 0.09 * scale)), (round(right), round(sole)), self.shoe, -1)
                body = (left + right) / 2
                head, ankle = round(sole - 1.4 * scale), round(sole - 0.09 * scale)
                cv2.rectangle(image, (round(body - 0.12 * scale), head), (round(body + 0.12 * scale), ankle), (230, 225, 235), -1)
                yield index / self.fps, np.clip(image + rng.normal(0, 3, (height, width, 1)), 0, 255).astype(np.uint8)

        write_video(path, frames())
        return path

    @staticmethod
    def detect(image, area=None):
        """Remplace le modèle : le corps clair, élargi à la longueur du pied."""
        body = image.min(axis=2) > 190
        columns, rows = np.flatnonzero(body.sum(0) > 60), np.flatnonzero(body.sum(1) > 30)
        if not len(rows) or not len(columns):
            return {1: np.empty((0, 5)), 37: np.empty((0, 5))}
        left, right, top = columns[0] - 12, columns[-1] + 12, rows[0]
        bottom = rows[-1] + 0.09 / 1.31 * (rows[-1] - rows[0])
        return {1: np.array([[(left + right) / 2, (top + bottom) / 2, right - left, bottom - top, 0.95]]), 37: np.empty((0, 5))}
