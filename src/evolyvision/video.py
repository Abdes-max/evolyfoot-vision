"""Lecture vidéo et audio avec les horodatages réels.

Un iPhone filme à cadence variable : calculer le temps avec « numéro d'image / 60 » fausserait
les chronos. Tout passe donc par l'horodatage de chaque image.
"""

from collections.abc import Iterator
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path

import av
import numpy as np


class VideoError(Exception):
    """Vidéo illisible ou inexploitable ; le message est destiné à l'utilisateur."""


@dataclass(frozen=True)
class Clip:
    """Moment d'une longue vidéo : se lit comme une vidéo entière, sans changer les horodatages."""

    path: Path
    start: float
    end: float


def read_frames(path: Path | Clip, step: float = 0.0) -> Iterator[tuple[float, np.ndarray]]:
    """Donne (temps en secondes, image BGR redressée), une image toutes les `step` secondes au plus."""
    clip = path if isinstance(path, Clip) else Clip(path, float("-inf"), float("inf"))
    following = clip.start
    try:
        with av.open(str(clip.path)) as container:
            if not container.streams.video:
                raise VideoError("Le fichier ne contient pas de vidéo.")
            stream = container.streams.video[0]
            stream.codec_context.thread_type = "AUTO"
            if clip.start > 0:
                container.seek(int(clip.start * av.time_base))  # à l'image clé d'avant
            for frame in container.decode(stream):
                if frame.time is None or frame.time < following - 1e-3:
                    continue  # sans la convertir : c'est le plus long
                if frame.time > clip.end:
                    return
                following = max(following + step, frame.time) if following > float("-inf") else frame.time + step
                image = frame.to_ndarray(format="bgr24")
                turns = round((getattr(frame, "rotation", 0) or 0) / 90) % 4
                yield frame.time, np.ascontiguousarray(np.rot90(image, turns)) if turns else image
    except av.error.FFmpegError as error:
        raise VideoError(f"Vidéo illisible : {error}") from error


def thin(frames: Iterator[tuple[float, np.ndarray]], step: float) -> Iterator[tuple[float, np.ndarray]]:
    """Saute des images pour en garder une toutes les `step` secondes au plus."""
    following = None
    for time, image in frames:
        if following is None or time >= following - 1e-3:
            following = time + step if following is None else max(following + step, time)
            yield time, image


def read_audio(path: Path) -> tuple[float, int, np.ndarray] | None:
    """Donne (temps du premier échantillon, fréquence, signal mono), ou None sans piste audio."""
    with av.open(str(path)) as container:
        if not container.streams.audio:
            return None
        start, rate, chunks = None, 0, []
        resampler = av.AudioResampler(format="fltp", layout="mono")
        for frame in container.decode(container.streams.audio[0]):
            if start is None:
                start, rate = frame.time or 0.0, frame.sample_rate
            chunks += [out.to_ndarray()[0] for out in resampler.resample(frame)]
    return (start, rate, np.concatenate(chunks)) if chunks else None


def write_video(path: Path, frames: Iterator[tuple[float, np.ndarray]],
                audio: tuple[int, np.ndarray] | None = None) -> None:
    """Écrit un MP4 H.264 en conservant les horodatages fournis."""
    base = Fraction(1, 90000)
    with av.open(str(path), "w") as container:
        stream = container.add_stream("libx264", rate=60, options={"crf": "23", "preset": "veryfast"})
        stream.codec_context.pix_fmt = "yuv420p"
        stream.time_base = base
        sound = container.add_stream("aac", rate=audio[0], layout="mono") if audio else None
        for index, (time, image) in enumerate(frames):
            image = image[: image.shape[0] // 2 * 2, : image.shape[1] // 2 * 2]
            if index == 0:
                stream.codec_context.height, stream.codec_context.width = image.shape[:2]
            frame = av.VideoFrame.from_ndarray(np.ascontiguousarray(image), format="bgr24")
            frame.pts, frame.time_base = round(time / base), base
            container.mux(stream.encode(frame))
        container.mux(stream.encode())
        if sound:
            rate, signal = audio
            for begin in range(0, len(signal), 1024):
                chunk = signal[begin : begin + 1024].astype(np.float32)[None]
                frame = av.AudioFrame.from_ndarray(chunk, format="fltp", layout="mono")
                frame.sample_rate, frame.pts, frame.time_base = rate, begin, Fraction(1, rate)
                container.mux(sound.encode(frame))
            container.mux(sound.encode())
