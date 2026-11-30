"""Background music and sound effects.
Default music is synthesized here, so it is copyright-free by construction. You may also drop
licensed tracks (e.g. from the YouTube Audio Library) into assets/music/<mood>/*.mp3."""
from __future__ import annotations

import random
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf

from ..config import ASSETS

SR = 44100
rng = np.random.default_rng(7)


def _t(d):
    return np.arange(int(d * SR)) / SR


def _lp(x, k):
    from scipy.signal import lfilter
    return lfilter([k], [1, k - 1], x)


def pluck(f, d=0.5, v=0.3):
    t = _t(d)
    return (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t)) * np.exp(-t * 7) * v


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


MOODS = {  # (root midi, scale, bpm, brightness)
    "mystery": (57, [0, 3, 7, 10, 12, 15], 92, 0.6),
    "tense": (52, [0, 1, 5, 7, 8, 12], 110, 0.5),
    "wonder": (60, [0, 4, 7, 11, 14, 16], 84, 0.9),
    "calm": (60, [0, 2, 4, 7, 9, 12], 76, 0.8),
    "epic": (50, [0, 3, 7, 10, 12, 14], 100, 0.7),
    "funny": (64, [0, 2, 4, 7, 9, 12], 124, 1.0),
}


def synth_music(duration: float, mood: str, seed: int = 0) -> np.ndarray:
    root, scale, bpm, bright = MOODS.get(mood, MOODS["mystery"])
    r = random.Random(seed)
    out = np.zeros(int((duration + 2) * SR))
    beat = 60 / bpm
    t = _t(duration + 2)
    pad = sum(np.sin(2 * np.pi * hz(root - 12 + i) * t * (1 + 0.002 * k)) for k, i in enumerate([0, 7, 12]))
    out += pad * 0.05 * (1 + 0.3 * np.sin(2 * np.pi * 0.2 * t))
    pattern = [r.choice(scale) for _ in range(8)]
    n = 0
    tt = 0.0
    while tt < duration:
        s = int(tt * SR)
        p = pluck(hz(root + pattern[n % 8]), beat * 2, 0.12 * bright)
        out[s:s + len(p)] += p[: len(out) - s]
        if n % 4 == 0:
            b = pluck(hz(root - 24 + pattern[(n // 4) % 8] % 12), beat * 4, 0.25)
            out[s:s + len(b)] += b[: len(out) - s]
        if n % 2 == 1:
            h = _lp(rng.standard_normal(int(0.03 * SR)), 0.7) * np.linspace(1, 0, int(0.03 * SR)) * 0.03
            out[s:s + len(h)] += h[: len(out) - s]
        tt += beat / 2
        n += 1
    fade = np.minimum(1, np.minimum(t / 1.0, (duration - t + 1e-3) / 1.5).clip(0))
    return (out[: len(t)] * fade)[: int(duration * SR)]


def licensed_track(mood: str) -> Path | None:
    folder = ASSETS / "music" / mood
    files = sorted(folder.glob("*.mp3")) if folder.exists() else []
    return random.choice(files) if files else None


def load_audio(p: Path) -> np.ndarray:
    tmp = p.with_suffix(".tmp.wav")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(p), "-ac", "1", "-ar", str(SR), str(tmp)], check=True)
    a, _ = sf.read(tmp)
    tmp.unlink(missing_ok=True)
    return a


def whoosh(d=0.45):
    t = _t(d)
    return _lp(rng.standard_normal(len(t)), 0.06) * np.sin(np.pi * t / d) ** 2 * 2.2


def pop(d=0.08):
    t = _t(d)
    f = np.geomspace(400, 1200, len(t))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.linspace(1, 0, len(t)) * 0.5


def hit(d=0.6):
    t = _t(d)
    f = np.geomspace(120, 45, len(t))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7) * 0.9


def mix(voice_wav: Path, duration: float, mood: str, cuts: list[float], out: Path, seed: int = 0) -> Path:
    voice, sr = sf.read(voice_wav)
    if voice.ndim > 1:
        voice = voice.mean(axis=1)
    n = int(duration * SR)
    v = np.zeros(n)
    v[: min(n, len(voice))] = voice[:n]
    lic = licensed_track(mood)
    m = load_audio(lic) if lic else synth_music(duration, mood, seed)
    if len(m) < n:
        m = np.tile(m, int(np.ceil(n / len(m))))
    m = m[:n]
    # duck music under the voice
    env = np.convolve(np.abs(v) > 0.02, np.ones(int(0.3 * SR)) / int(0.3 * SR), "same")
    m *= 1 - 0.55 * np.clip(env * 3, 0, 1)
    fx = np.zeros(n)
    for i, c in enumerate(cuts):
        s = whoosh() if i % 2 == 0 else pop() * 0.6
        a = max(0, int((c - 0.2) * SR))
        fx[a:a + len(s)] += s[: max(0, n - a)]
    h = hit()
    fx[: len(h)] += h[:n] * 0.6
    mixd = v * 1.0 + m * 0.35 + fx * 0.25
    raw = out.with_suffix(".raw.wav")
    sf.write(raw, mixd / (np.abs(mixd).max() + 1e-9) * 0.9, SR)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(raw), "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", str(SR), str(out)], check=True)
    raw.unlink(missing_ok=True)
    return out
