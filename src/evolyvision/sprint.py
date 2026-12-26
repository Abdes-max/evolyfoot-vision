"""Mesures du sprint de 15 m."""

from dataclasses import asdict, dataclass
from pathlib import Path
from typing import ClassVar

import numpy as np

from .audio import find_beeps
from .calibration import CONE_METERS, LineCalibration
from .cones import cones_in_video
from .stabilise import camera_motion
from .tracking import Track, track_player
from .video import VideoError, read_audio

SPEED_OF_SOUND = 343.0


class ConesNotFound(VideoError):
    """À pointer à la main."""


@dataclass(frozen=True)
class SprintResult:
    famille: ClassVar[str] = "Vitesse"
    familles: ClassVar[dict[str, str]] = {  # mesures d'une autre famille
        "temps_10m_s": "Accélération", "vitesse_depart_m_s": "Accélération", "reaction_s": "Agilité"}

    statut: str  # « ok » ou « a_verifier »
    alertes: list[str]
    temps_10m_s: float
    temps_15m_s: float
    vitesse_max_m_s: float
    vitesse_depart_m_s: float
    reaction_s: float | None
    depart_video_s: float
    bip_video_s: float | None
    images_par_seconde: float
    erreur_plots_m: float

    @property
    def passages(self) -> list[tuple[float, float, str]]:
        """Pour la vidéo annotée : temps depuis le départ, plot atteint, texte affiché."""
        splits = ((10, self.temps_10m_s), (15, self.temps_15m_s))
        return [(split, meters, f"{meters} m : {split:.2f} s") for meters, split in splits]

    def to_dict(self) -> dict:
        return rounded(self)


def rounded(result) -> dict:
    return {key: round(value, 3) if isinstance(value, float) else value for key, value in asdict(result).items()}


def _local_fit(t: np.ndarray, y: np.ndarray, at: np.ndarray, half: float) -> tuple[np.ndarray, np.ndarray]:
    """Position et vitesse lissées par une parabole glissante ; accepte une cadence variable."""
    values, slopes = np.full(len(at), np.nan), np.full(len(at), np.nan)
    for index, moment in enumerate(at):
        near = np.abs(t - moment) <= half
        if near.sum() >= 5:
            _, slopes[index], values[index] = np.polyfit(t[near] - moment, y[near], 2)
    return values, slopes


def _movement_start(t: np.ndarray, m: np.ndarray, speed: np.ndarray, pace: float) -> float:
    """Premier mouvement. Au départ x ~ a·t²/2, donc √x est une droite dont on cherche le zéro.

    Attendre un déplacement visible donnerait un départ systématiquement en retard.
    `pace` : vitesse, en m/s, à partir de laquelle le joueur est parti.
    """
    fast = None
    for index in np.flatnonzero(speed > pace):
        following = speed[(t >= t[index]) & (t <= t[index] + 0.4)]
        if np.nanmin(following) > 0.8 * pace:
            fast = index
            break
    if fast is None:
        raise VideoError("Aucune course détectée dans le sens des plots.")
    rest = (t < t[fast] - 0.6) & (t > t[fast] - 1.6)
    if rest.sum() < 15:
        raise VideoError("Départ non exploitable : filmer au moins 2 s de joueur immobile avant le départ.")
    base, noise = float(np.median(m[rest])), float(np.std(m[rest]))
    if noise > 0.08:
        raise VideoError("Le joueur bouge avant le départ : refaire le passage.")
    gained = m - base
    still = np.flatnonzero((gained < max(0.04, 4 * noise)) & (t < t[fast] + 0.2))
    first = int(still[-1]) + 1
    window = np.arange(first, len(t))
    window = window[: max(5, int(np.argmax(gained[first:] > 0.6)))]
    slope, intercept = np.polyfit(t[window], np.sqrt(np.clip(gained[window], 0, None)), 1)
    return float(np.clip(-intercept / slope, t[first] - 0.35, t[first]))


@dataclass(frozen=True)
class Run:
    """Course lue le long des plots, et ce que toute analyse vérifie avant de mesurer."""

    t: np.ndarray
    position: np.ndarray
    speed: np.ndarray
    start: float
    fps: float
    alerts: list[str]

    def crossing(self, meters: float, after: float, back: bool = False) -> float:
        """Premier passage à cette distance après l'instant `after`, à l'aller ou au retour."""
        way = -1 if back else 1
        reached = np.flatnonzero((self.t > after) & (way * self.position >= way * meters))
        where = f"{meters:.0f} m{' au retour' if back else ''}"
        if not len(reached) or reached[0] == 0:
            raise VideoError(f"Passage à {where} non visible.")
        j = reached[0]
        if self.t[j] - self.t[j - 1] > 0.1:
            raise VideoError(f"Joueur perdu au passage à {where}.")
        order = [j - 1, j] if way > 0 else [j, j - 1]
        return float(np.interp(meters, self.position[order], self.t[order]))

    def lost_before(self, end: float) -> bool:
        return bool(np.diff(self.t[(self.t >= self.start) & (self.t <= end)]).max() > 0.1)


def read_run(track: Track, calibration: LineCalibration, pace: float = 1.5) -> Run:
    t, m = track.times, calibration.to_meters(track.torso_x)
    alerts = list(track.notes)
    if calibration.max_error_m > 0.25:
        raise VideoError(f"Plots incohérents (écart de {calibration.max_error_m:.2f} m) : vérifier leurs positions.")
    if calibration.max_error_m > 0.08:
        alerts.append(f"Plots imprécis : écart de {calibration.max_error_m:.2f} m.")
    # Assez d'images de chaque côté, même à 30 images/s.
    smooth, _ = _local_fit(t, m, t, max(0.07, 2.3 * float(np.median(np.diff(track.frame_times)))))
    _, speed = _local_fit(t, m, t, 0.2)
    fps = float(1 / np.median(np.diff(track.frame_times)))
    if fps < 50:
        alerts.append(f"Vidéo à {fps:.0f} images/s : filmer à 60 pour des temps fiables.")
    if track.camera_shift_px > 3:
        alerts.append("Le téléphone semble avoir bougé.")
    if track.crowded_ratio > 0.2:
        alerts.append("Une autre personne semble présente sur le parcours.")
    return Run(t, smooth, speed, _movement_start(t, m, speed, pace), fps, alerts)


def measure_sprint(track: Track, calibration: LineCalibration, beeps: list[float] | None,
                   beep_distance_m: float = 0.0) -> SprintResult:
    """`beeps` vaut None sans piste audio. `beep_distance_m` : distance entre le son et le joueur."""
    run = read_run(track, calibration)
    start, alerts = run.start, run.alerts
    at5, at10, at15 = (run.crossing(meters, start) for meters in (5, 10, 15))
    top_speed = float(np.nanmax(run.speed[(run.t >= start) & (run.t <= at15)]))
    if run.lost_before(at15):
        alerts.append("Joueur perdu un instant pendant la course.")
    if top_speed > 11 or at10 - start < 1.4:
        alerts.append("Résultat improbable : vérifier les plots et la vidéo.")

    reaction = beep = None
    before = [b for b in beeps or [] if start - 3 < b < start + 0.3]
    if beeps is None:
        alerts.append("Pas de son : réaction non mesurée.")
    elif not before:
        alerts.append("Bip de départ non trouvé : réaction non mesurée.")
    else:
        beep = before[-1]
        value = start - beep - beep_distance_m / SPEED_OF_SOUND
        if value < 0.1:
            alerts.append("Départ anticipé : le joueur part avant ou pendant le bip.")
        else:
            reaction = value
    return SprintResult(
        statut="a_verifier" if alerts else "ok", alertes=alerts,
        temps_10m_s=at10 - start, temps_15m_s=at15 - start, vitesse_max_m_s=top_speed,
        vitesse_depart_m_s=5 / (at5 - start), reaction_s=reaction, depart_video_s=start,
        bip_video_s=beep, images_par_seconde=run.fps, erreur_plots_m=calibration.max_error_m)


def in_running_order(cones: list[tuple[float, float]], track: Track) -> list[tuple[float, float]]:
    """Remet dans le sens de la course des plots donnés de gauche à droite : la course est le moment le plus rapide."""
    t, x = track.times, track.torso_x
    _, speed = _local_fit(t, x, t, 0.3)
    return cones if speed[np.nanargmax(np.abs(speed))] > 0 else cones[::-1]


def _settle(found: list | None, placed: list, meters: tuple[float, ...] = CONE_METERS) -> tuple[list, list[str]]:
    """Plots posés au doigt sur la caméra : le repérage automatique les affine s'il tombe au même endroit."""
    if found is None:
        return placed, []
    found = found if placed[0][0] < placed[-1][0] else found[::-1]
    gaps = LineCalibration.from_cones(placed, meters).to_meters([x for x, _ in found]) - np.array(meters)
    if np.abs(gaps).max() < 0.2 * (meters[1] - meters[0]):
        return found, []
    return placed, ["Les plots placés sur la caméra ne tombent pas sur ceux de la vidéo : refaire le calibrage."]


def follow(path: Path, cones: list[tuple[float, float]] | None, in_order,
           placed: list[tuple[float, float]] | None = None,
           meters: tuple[float, ...] = CONE_METERS) -> tuple[Track, LineCalibration]:
    """Suit le joueur. Sans plots donnés, ils sont repérés dans la vidéo, puis `in_order` les remet dans le sens de course.

    `placed` : plots posés sur la caméra avant de filmer, déjà dans le sens de course.
    """
    camera, notes = camera_motion(path)[0], []
    found = cones_in_video(path, camera, meters) if cones is None else cones
    if cones is None and placed:
        found, notes = _settle(found, placed, meters)
        cones = found
    if found is None:
        raise ConesNotFound(f"Les {len(meters)} plots n'ont pas été reconnus automatiquement.")
    calibration = LineCalibration.from_cones(found, meters)
    track = track_player(path, calibration, camera)
    track.notes += notes
    if cones is None:
        calibration = LineCalibration.from_cones(in_order(found, track), meters)
    return track, calibration


def analyse_sprint(path: Path, cones: list[tuple[float, float]] | None = None, beep_distance_m: float = 0.0,
                   placed: list[tuple[float, float]] | None = None):
    track, calibration = follow(path, cones, in_running_order, placed)
    audio = read_audio(path)
    result = measure_sprint(track, calibration, find_beeps(*audio) if audio else None, beep_distance_m)
    return result, track, calibration
