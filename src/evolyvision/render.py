"""Vidéo annotée et fiche « Vitesse »."""

import html
from pathlib import Path

import cv2

from .calibration import CONE_METERS, LineCalibration
from .sprint import SprintResult
from .stabilise import steady_frames
from .tracking import Track
from .video import write_video

GREEN, ORANGE, WHITE = (60, 190, 30), (40, 140, 255), (255, 255, 255)


def _text(image, text, origin, scale, color=WHITE):
    cv2.putText(image, text, origin, cv2.FONT_HERSHEY_SIMPLEX, scale, (0, 0, 0), int(scale * 6) + 1, cv2.LINE_AA)
    cv2.putText(image, text, origin, cv2.FONT_HERSHEY_SIMPLEX, scale, color, int(scale * 2) + 1, cv2.LINE_AA)


def write_annotated(source: Path, target: Path, track: Track, calibration: LineCalibration, result: SprintResult) -> None:
    start, height = result.depart_video_s, int(2 * calibration.pixels_per_meter)
    splits = [(10, result.temps_10m_s), (15, result.temps_15m_s)]

    def frames():
        for time, image in steady_frames(source, track.camera):
            image = image.copy()
            for meters in CONE_METERS:
                x, y = map(int, calibration.to_pixel(meters))
                passed = any(meters == d and time - start >= s for d, s in splits)
                cv2.line(image, (x, y), (x, y - height), GREEN if passed else WHITE, 2, cv2.LINE_AA)
                _text(image, f"{meters:.0f} m", (x - 25, y + 35), 0.8)
            if time in track.boxes:
                x, y, w, h = track.boxes[time]
                cv2.rectangle(image, (x, y), (x + w, y + h), ORANGE, 2)
            clock = min(max(0.0, time - start), result.temps_15m_s)
            _text(image, f"{clock:.2f} s", (30, 70), 2)
            for row, (distance, split) in enumerate(splits):
                if time - start >= split:
                    _text(image, f"{distance} m : {split:.2f} s", (30, 120 + 45 * row), 1.1, GREEN)
            yield time, image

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
