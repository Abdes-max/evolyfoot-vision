"""Vidéo annotée et fiche « Vitesse »."""

import html
from pathlib import Path

import cv2
import numpy as np

from .broad import BroadTrack
from .calibration import LineCalibration
from .circuit import CircuitTrack
from .exercises import Result
from .juggling import DURATION_S, BallTrack, count
from .jump import JUMPS, JumpTrack
from .langue import translate
from .repeated import RepeatedTrack
from .shot import SHOTS, ShotTrack
from .sprint import SprintResult
from .stabilise import steady_frames
from .tracking import Track
from .video import Clip, read_frames, thin, write_video
from .wall import WallTrack
from .wall import count as count_passes

# Vidéo annotée : 720p à 30 images/s suffisent pour vérifier, et se préparent et se chargent bien plus vite.
SIDE, STEP_S = 720, 1 / 30
GREEN, ORANGE, WHITE = (60, 190, 30), (40, 140, 255), (255, 255, 255)


def _text(image, text, origin, scale, color=WHITE):
    cv2.putText(image, text, origin, cv2.FONT_HERSHEY_SIMPLEX, scale, (0, 0, 0), int(scale * 6) + 1, cv2.LINE_AA)
    cv2.putText(image, text, origin, cv2.FONT_HERSHEY_SIMPLEX, scale, color, int(scale * 2) + 1, cv2.LINE_AA)


def _reduced(image):
    ratio = SIDE / min(image.shape[:2])
    return cv2.resize(image, None, fx=ratio, fy=ratio, interpolation=cv2.INTER_AREA) if ratio < 1 else image


def _write_ball(source: Path, target: Path, track: BallTrack | WallTrack, start: float, language: str) -> None:
    """Jonglage et passes : le ballon suivi, chaque contact compté, le total et le temps."""
    wall = isinstance(track, WallTrack)
    kicks, word = (count_passes(track.contacts), "passe") if wall else (count(track.contacts)[0], "touche")

    def frames():
        for time, image in thin(read_frames(source), STEP_S):
            if time > start + DURATION_S + 2:
                return
            image = image.copy()
            flight = next((flight for flight in track.flights if flight.start <= time <= flight.end), None)
            if flight:
                cv2.circle(image, tuple(int(v) for v in flight.at(time)), int(0.6 * flight.size), ORANGE, 3, cv2.LINE_AA)
            if wall:
                x, y, meter = int(kicks[0].x), int(track.setup.ground), int(track.setup.meter)
                cv2.line(image, (x, y), (x, y - meter), WHITE, 2, cv2.LINE_AA)
            for kick in kicks:
                if 0 <= time - kick.time < 0.25:
                    cv2.circle(image, (int(kick.x), int(kick.y)), int(track.flights[0].size), GREEN, 4, cv2.LINE_AA)
            touches = sum(kick.time <= time for kick in kicks)
            _text(image, translate(f"{touches} {word}{'s' if touches > 1 else ''}", language), (30, 70), 2)
            _text(image, f"{min(max(0.0, time - start), DURATION_S):.0f} s", (30, 125), 1.1)
            yield time, _reduced(image)

    write_video(target, frames())


def _write_shots(source: Path, target: Path, track: ShotTrack, result: Result, language: str) -> None:
    """Le but, la trajectoire de chaque tir et son point d'arrivée avec ses points."""
    shots = list(zip(track.shots[:SHOTS], result.tirs, strict=True))

    def frames():
        for time, image in thin(read_frames(source), STEP_S):
            if time > shots[-1][0].end + 3:
                return
            image = image.copy()
            cv2.polylines(image, [track.view.corners.astype(int)], True, WHITE, 2, cv2.LINE_AA)
            for shot, rated in shots:
                if time < shot.start:
                    continue
                color = GREEN if rated["points"] else ORANGE
                path = track.view.to_pixel(shot.at(np.linspace(shot.start, min(time, shot.end), 40)))
                if time < shot.end + 1.5:
                    cv2.polylines(image, [path.astype(int)], False, color, 3, cv2.LINE_AA)
                if time >= shot.end:
                    x, y = map(int, path[-1])
                    cv2.circle(image, (x, y), 12, color, 3, cv2.LINE_AA)
                    _text(image, f"{rated['points']} pt{'s' if rated['points'] > 1 else ''}", (x + 16, y - 12), 1, color)
            done = [(shot, rated) for shot, rated in shots if shot.end <= time]
            _text(image, f"{sum(rated['points'] for _, rated in done)} / {3 * SHOTS}", (30, 70), 2)
            if done:
                _text(image, f"{done[-1][0].mean_speed * 3.6:.0f} km/h", (30, 125), 1.1)
            yield time, _reduced(image)

    write_video(target, frames())


def _write_circuit(source: Path, target: Path, track: CircuitTrack, result: Result, language: str) -> None:
    """Le slalom, la porte, le but, le chrono, le temps de chaque étape, la passe et le tir."""
    start, moment, stages = result.depart_video_s, result.depart_video_s, []
    for name, lasted in (("Sprint", result.etape_sprint_s), ("Slalom", result.etape_slalom_s),
                         ("Passe", result.etape_passe_s), ("Tir", result.etape_tir_s)):
        if lasted is None:
            break
        moment += lasted
        stages.append((moment, f"{translate(name, language)} : {lasted:.2f} s"))
    cones, gate = np.array(track.line.cones).astype(int), track.gate_pixels.astype(int)
    balls = [(shot, view, good) for shots, view, good in (
        (track.passes, track.gate, result.passe_reussie), (track.shots, track.view, any(one["points"] for one in result.tirs)))
        for shot in shots]
    stop = max([moment, *(shot.end for shot, _, _ in balls)]) + 2

    def frames():
        for time, image in thin(read_frames(source), STEP_S):
            if time > stop:
                return
            image = image.copy()
            cv2.polylines(image, [track.view.corners.astype(int)], True, WHITE, 2, cv2.LINE_AA)
            for x, y in cones:
                cv2.line(image, (x, y), (x, y - 40), WHITE, 2, cv2.LINE_AA)
            passed = bool(track.passes) and time >= track.passes[0].end
            cv2.line(image, gate[0], gate[1], (GREEN if result.passe_reussie else ORANGE) if passed else WHITE, 3, cv2.LINE_AA)
            for shot, view, good in balls:
                if shot.start <= time < shot.end + 1.5:
                    path = view.to_pixel(shot.at(np.linspace(shot.start, min(time, shot.end), 40)))
                    cv2.polylines(image, [path.astype(int)], False, GREEN if good else ORANGE, 3, cv2.LINE_AA)
            _text(image, f"{min(max(0.0, time - start), moment - start):.2f} s", (30, 70), 2)
            for row, (end, text) in enumerate(stages):
                if time >= end:
                    _text(image, text, (30, 125 + 45 * row), 1.1)
            yield time, _reduced(image)

    write_video(target, frames())


def _write_jumps(source: Path, target: Path, track: JumpTrack, language: str) -> None:
    """Le sol, la hauteur de chaque saut dessinée à côté du joueur et la meilleure en grand."""
    leaps = track.leaps[:JUMPS]

    def frames():
        for time, image in thin(read_frames(source), STEP_S):
            if time > leaps[-1].end + 2:
                return
            image = image.copy()
            leap = next((leap for leap in leaps if time < leap.end + 1.5), leaps[-1])
            x, ground, side = int(leap.x), int(leap.ground), int(0.35 * leap.tall)
            cv2.line(image, (x - side, ground), (x + side, ground), WHITE, 3, cv2.LINE_AA)
            if time >= leap.start:
                top = int(ground - leap.rise)
                color = ORANGE if time < leap.end else GREEN
                cv2.line(image, (x - side, top), (x + side, top), color, 3, cv2.LINE_AA)
                cv2.line(image, (x + side, ground), (x + side, top), color, 3, cv2.LINE_AA)
            done = [leap for leap in leaps if leap.end <= time]
            for row, one in enumerate(done):
                best = one is max(done, key=lambda leap: leap.height_cm)
                text = f"{translate('Saut', language)} {row + 1} : {one.height_cm:.0f} cm"
                _text(image, text, (30, 70 + 55 * row), 1.4, GREEN if best else WHITE)
            yield time, _reduced(image)

    write_video(target, frames())


def _write_bounds(source: Path, target: Path, track: BroadTrack, line: LineCalibration, language: str) -> None:
    """Les plots, et pour chaque saut un trait à la pointe des pieds, un au talon, et la longueur entre les deux."""
    bounds, cones = track.bounds, np.array(line.cones).astype(int)
    tick = int(0.25 * line.pixels_per_meter)

    def frames():
        for time, image in steady_frames(source, track.camera, STEP_S):
            if time > bounds[-1].end + 2:
                return
            image = image.copy()
            for x, y in cones:
                cv2.line(image, (x, y), (x, y - tick), WHITE, 2, cv2.LINE_AA)
            bound = next((bound for bound in bounds if time < bound.end + 1.5), bounds[-1])
            toe, heel, ground = int(bound.toe), int(bound.heel), int(bound.ground)
            if time >= bound.start - 0.5:
                cv2.line(image, (toe, ground + tick // 3), (toe, ground - tick), ORANGE, 3, cv2.LINE_AA)
            if time >= bound.end:
                cv2.line(image, (heel, ground + tick // 3), (heel, ground - tick), GREEN, 3, cv2.LINE_AA)
                cv2.line(image, (toe, ground + tick // 3), (heel, ground + tick // 3), GREEN, 3, cv2.LINE_AA)
            done = [bound for bound in bounds if bound.end <= time]
            for row, one in enumerate(done):
                best = one is max(done, key=lambda bound: bound.length_cm)
                text = f"{translate('Saut', language)} {row + 1} : {one.length_cm:.0f} cm"
                _text(image, text, (30, 70 + 55 * row), 1.4, GREEN if best else WHITE)
            yield time, _reduced(image)

    write_video(target, frames())


def _write_dashes(source: Path, target: Path, track: RepeatedTrack, language: str) -> None:
    """Les six sprints bout à bout, sans les repos : les plots, le joueur suivi, le chrono et les temps déjà faits."""
    dashes = track.dashes

    def frames():
        shown = 0.0
        for index, dash in enumerate(dashes):
            first = max(0.0, dash.start - 1)
            last = first
            height = int(2 * dash.line.pixels_per_meter)
            for time, image in steady_frames(Clip(source, first, dash.start + dash.lasted + 1), dash.track.camera, STEP_S):
                image, last = image.copy(), time
                for meters in dash.line.meters:
                    x, y = map(int, dash.line.to_pixel(meters))
                    cv2.line(image, (x, y), (x, y - height), WHITE, 2, cv2.LINE_AA)
                    _text(image, f"{meters:.0f} m", (x - 25, y + 35), 0.8)
                if time in dash.track.boxes:
                    x, y, w, h = dash.track.boxes[time]
                    cv2.rectangle(image, (x, y), (x + w, y + h), ORANGE, 2)
                clock = min(max(0.0, time - dash.start), dash.lasted)
                _text(image, f"{index + 1} / {len(dashes)} : {clock:.2f} s", (30, 70), 2)
                for row, one in enumerate(dashes[: index + (clock == dash.lasted)]):
                    text = f"{translate('Sprint', language)} {row + 1} : {one.lasted:.2f} s"
                    _text(image, text, (30, 125 + 45 * row), 1.1, GREEN)
                yield shown + time - first, _reduced(image)
            shown += last - first + STEP_S

    write_video(target, frames())


def write_annotated(source: Path, target: Path, track: Track | BallTrack | WallTrack | ShotTrack | CircuitTrack | JumpTrack
                    | BroadTrack | RepeatedTrack,
                    calibration: LineCalibration | None, result: Result, language: str = "fr") -> None:
    if isinstance(track, ShotTrack):
        return _write_shots(source, target, track, result, language)
    if isinstance(track, CircuitTrack):
        return _write_circuit(source, target, track, result, language)
    if isinstance(track, JumpTrack):
        return _write_jumps(source, target, track, language)
    if isinstance(track, BroadTrack):
        return _write_bounds(source, target, track, calibration, language)
    if isinstance(track, RepeatedTrack):
        return _write_dashes(source, target, track, language)
    if isinstance(track, BallTrack | WallTrack):
        return _write_ball(source, target, track, result.depart_video_s, language)
    start, height = result.depart_video_s, int(2 * calibration.pixels_per_meter)
    passages = result.passages

    def frames():
        for time, image in steady_frames(source, track.camera, STEP_S):
            image = image.copy()
            for meters in calibration.meters:
                x, y = map(int, calibration.to_pixel(meters))
                passed = any(meters == cone and time - start >= moment for moment, cone, _ in passages)
                cv2.line(image, (x, y), (x, y - height), GREEN if passed else WHITE, 2, cv2.LINE_AA)
                _text(image, f"{meters:.0f} m", (x - 25, y + 35), 0.8)
            if time in track.boxes:
                x, y, w, h = track.boxes[time]
                cv2.rectangle(image, (x, y), (x + w, y + h), ORANGE, 2)
            clock = min(max(0.0, time - start), passages[-1][0])
            _text(image, f"{clock:.2f} s", (30, 70), 2)
            for row, (moment, _, text) in enumerate(passages):
                if time - start >= moment:
                    _text(image, translate(text, language), (30, 120 + 45 * row), 1.1, GREEN)
            yield time, _reduced(image)

    write_video(target, frames())


def write_card(target: Path, result: SprintResult, advice: dict | None = None) -> None:
    def number(value, unit, digits=2):
        return "non mesurée" if value is None else f"{value:.{digits}f}".replace(".", ",") + f" {unit}"

    def card(title, rows):
        lines = "".join(f"<div><dt>{name}</dt><dd>{value}</dd></div>" for name, value in rows)
        return f"<section><h2>{title}</h2><dl>{lines}</dl></section>"

    proposal = ""
    if advice:
        text = {key: html.escape(value) for key, value in advice.items() if isinstance(value, str)}
        origin = "Proposé par une IA" if advice["source"] == "ia" else "Proposé par des règles automatiques"
        exercises = "".join(f"<li><strong>{html.escape(e['titre'])}</strong><br>{html.escape(e['raison'])}</li>"
                            for e in advice["exercices"])
        proposal = (f"<section><h2>Conseil</h2><p><small>{origin}, à valider par le coach</small></p>"
                    f"<p>{text['constat']}</p><p><strong>Priorité :</strong> {text['priorite']}</p><ul>{exercises}</ul>"
                    f"<p><strong>À observer :</strong> {text['a_observer']}</p>"
                    f"<p><strong>Prochain test :</strong> {text['prochain_test']}</p></section>")
    alerts = "".join(f"<li>{html.escape(alert)}</li>" for alert in result.alertes)
    target.write_text(f"""<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sprint 15 m</title><style>
body{{margin:0;padding:24px 16px;background:#f2f4f8;color:#15181c;font:17px/1.4 system-ui,sans-serif}}
main{{max-width:440px;margin:auto}} h1{{font-size:26px;margin:0 0 16px}}
section,aside{{background:#fff;border-radius:20px;padding:20px 24px;margin-bottom:16px}}
h2{{font-size:20px;margin:0 0 8px;text-transform:uppercase}} dl{{margin:0}}
dl div{{display:flex;justify-content:space-between;gap:16px;padding:10px 0;border-top:1px solid #e4e7ec}}
dt{{color:#4b525c}} dd{{margin:0;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}}
aside{{background:#fff3e0}} ul{{margin:4px 0 0;padding-left:20px}} li{{margin-bottom:8px}} small{{color:#4b525c}}
</style></head><body><main><h1>Sprint 15 m</h1>
{card("Vitesse", [("Temps à 10 m", number(result.temps_10m_s, "s")), ("Temps à 15 m", number(result.temps_15m_s, "s")),
    ("Vitesse maximale <small>(estimation)</small>", number(result.vitesse_max_m_s, "m/s", 1)),
    ("Vitesse de départ", number(result.vitesse_depart_m_s, "m/s", 1))])}
{card("Agilité", [("Réaction", number(result.reaction_s, "s"))])}
{f"<aside><strong>À vérifier</strong><ul>{alerts}</ul></aside>" if alerts else ""}
{proposal}
</main></body></html>
""", encoding="utf-8")
