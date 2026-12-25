"""Mesures du sprint de 15 m."""

from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np

from .audio import find_beeps
from .calibration import LineCalibration
from .cones import cones_in_video
from .stabilise import camera_motion
from .tracking import Track, track_player
from .video import VideoError, read_audio

SPEED_OF_SOUND = 343.0


class ConesNotFound(VideoError):
    """À pointer à la main."""


@dataclass(frozen=True)
class SprintResult:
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

    def to_dict(self) -> dict:
        return {key: round(value, 3) if isinstance(value, float) else value for key, value in asdict(self).items()}


def _local_fit(t: np.ndarray, y: np.ndarray, at: np.ndarray, half: float) -> tuple[np.ndarray, np.ndarray]:
    """Position et vitesse lissées par une parabole glissante ; accepte une cadence variable."""
    values, slopes = np.full(len(at), np.nan), np.full(len(at), np.nan)
    for index, moment in enumerate(at):
        near = np.abs(t - moment) <= half
        if near.sum() >= 5:
            _, slopes[index], values[index] = np.polyfit(t[near] - moment, y[near], 2)
    return values, slopes


def _movement_start(t: np.ndarray, m: np.ndarray, speed: np.ndarray) -> float:
    """Premier mouvement. Au départ x ~ a·t²/2, donc √x est une droite dont on cherche le zéro.

    Attendre un déplacement visible donnerait un départ systématiquement en retard.
    """
    fast = None
    for index in np.flatnonzero(speed > 1.5):
        following = speed[(t >= t[index]) & (t <= t[index] + 0.4)]
        if np.nanmin(following) > 1.2:
            fast = index
            break
    if fast is None:
        raise VideoError("Aucun sprint détecté dans le sens des plots.")
    rest = (t < t[fast] - 0.6) & (t > t[fast] - 1.6)
    if rest.sum() < 15:
        raise VideoError("Départ non exploitable : filmer au moins 2 s de joueur immobile avant le sprint.")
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


def measure_sprint(track: Track, calibration: LineCalibration, beeps: list[float] | None,
                   beep_distance_m: float = 0.0) -> SprintResult:
    """`beeps` vaut None sans piste audio. `beep_distance_m` : distance entre le son et le joueur."""
    t, m = track.times, calibration.to_meters(track.torso_x)
    alerts: list[str] = []
    if calibration.max_error_m > 0.25:
        raise VideoError(f"Plots incohérents (écart de {calibration.max_error_m:.2f} m) : vérifier leurs positions.")
    if calibration.max_error_m > 0.08:
        alerts.append(f"Plots imprécis : écart de {calibration.max_error_m:.2f} m.")
    # Assez d'images de chaque côté, même à 30 images/s.
    smooth, _ = _local_fit(t, m, t, max(0.07, 2.3 * float(np.median(np.diff(track.frame_times)))))
    _, speed = _local_fit(t, m, t, 0.2)
    start = _movement_start(t, m, speed)

    def crossing(distance: float) -> float:
        after = np.flatnonzero((t > start) & (smooth >= distance))
        if not len(after) or after[0] == 0:
            raise VideoError(f"Passage à {distance:.0f} m non visible.")
        j = after[0]
        if t[j] - t[j - 1] > 0.1:
            raise VideoError(f"Joueur perdu au passage à {distance:.0f} m.")
        return float(np.interp(distance, [smooth[j - 1], smooth[j]], [t[j - 1], t[j]]))

    at5, at10, at15 = crossing(5), crossing(10), crossing(15)
    run = (t >= start) & (t <= at15)
    top_speed = float(np.nanmax(speed[run]))
    fps = float(1 / np.median(np.diff(track.frame_times)))
    if fps < 50:
        alerts.append(f"Vidéo à {fps:.0f} images/s : filmer à 60 pour des temps fiables.")
    if np.diff(t[run]).max() > 0.1:
        alerts.append("Joueur perdu un instant pendant la course.")
    if track.camera_shift_px > 3:
        alerts.append("Le téléphone semble avoir bougé.")
    if track.crowded_ratio > 0.2:
        alerts.append("Une autre personne semble présente sur le parcours.")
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
        bip_video_s=beep, images_par_seconde=fps, erreur_plots_m=calibration.max_error_m)


def _in_running_order(cones: list[tuple[float, float]], track: Track) -> list[tuple[float, float]]:
    """Remet dans le sens de la course des plots donnés de gauche à droite : le sprint est le moment le plus rapide."""
    t, x = track.times, track.torso_x
    _, speed = _local_fit(t, x, t, 0.3)
    return cones if speed[np.nanargmax(np.abs(speed))] > 0 else cones[::-1]


def analyse_sprint(path: Path, cones: list[tuple[float, float]] | None = None, beep_distance_m: float = 0.0):
    """Sans plots donnés, ils sont repérés dans la vidéo."""
    camera = camera_motion(path)[0]
    found = cones_in_video(path, camera) if cones is None else cones
    if found is None:
        raise ConesNotFound("Les 4 plots n'ont pas été reconnus automatiquement.")
    calibration = LineCalibration.from_cones(found)
    track = track_player(path, calibration, camera)
    if cones is None:
        calibration = LineCalibration.from_cones(_in_running_order(found, track))
    audio = read_audio(path)
    result = measure_sprint(track, calibration, find_beeps(*audio) if audio else None, beep_distance_m)
    return result, track, calibration
