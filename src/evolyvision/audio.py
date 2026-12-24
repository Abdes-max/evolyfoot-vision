"""Bip de départ : génération et détection."""

import numpy as np

BEEP_HZ = 3000
BEEP_SECONDS = 0.3


def make_beep(delay: float, rate: int = 48000) -> np.ndarray:
    """Silence de `delay` secondes, bip, puis une seconde de silence."""
    t = np.arange(int(BEEP_SECONDS * rate)) / rate
    fade = np.minimum(1, np.minimum(t, BEEP_SECONDS - t) / 0.002)
    tone = 0.8 * np.sin(2 * np.pi * BEEP_HZ * t) * fade
    return np.concatenate([np.zeros(int(delay * rate)), tone, np.zeros(rate)])


def find_beeps(start: float, rate: int, signal: np.ndarray) -> list[float]:
    """Instants de début des sons purs à BEEP_HZ d'au moins 0,15 s."""
    width = int(0.01 * rate)
    if len(signal) < 10 * width:
        return []
    kernel = np.ones(width) / width
    time = np.arange(len(signal)) / rate
    wave = signal * np.exp(-2j * np.pi * BEEP_HZ * time)
    tone = np.hypot(np.convolve(wave.real, kernel, "same"), np.convolve(wave.imag, kernel, "same"))
    power = np.convolve(signal**2, kernel, "same")
    # Un son pur d'amplitude A donne tone = A/2 et power = A²/2 : le rapport vaut alors 1.
    purity = 2 * tone**2 / (power + 1e-12)
    active = (purity > 0.5) & (tone > max(1e-3, 6 * float(np.median(tone))))
    edges = np.flatnonzero(np.diff(np.concatenate([[0], active.astype(int), [0]])))
    beeps = []
    for begin, end in zip(edges[::2], edges[1::2], strict=True):
        if end - begin < 0.15 * rate:
            continue
        # La fenêtre est centrée : le début réel est au passage à mi-hauteur.
        level = float(np.median(tone[begin:end])) / 2
        low = max(0, begin - width)
        beeps.append(start + (low + int(np.argmax(tone[low:end] >= level))) / rate)
    return beeps
