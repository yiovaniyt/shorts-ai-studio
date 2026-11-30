"""Text-to-speech with word timings. ElevenLabs (paid, natural) or Kokoro (free, runs in GitHub Actions)."""
from __future__ import annotations

import base64
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

import httpx

from ..budget import PRICES, BudgetGuard
from ..config import WORK


@dataclass
class Word:
    text: str
    start: float
    end: float


@dataclass
class Speech:
    audio: Path          # wav, 44.1 kHz mono
    words: list[Word]
    duration: float
    provider: str


def ffprobe_duration(p: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def to_wav(src: Path, dst: Path) -> Path:
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(src), "-ac", "1", "-ar", "44100", str(dst)], check=True)
    return dst


def chars_to_words(chars: list[str], starts: list[float], ends: list[float]) -> list[Word]:
    words, cur, s, e = [], "", None, None
    for c, a, b in zip(chars, starts, ends):
        if c.isspace():
            if cur:
                words.append(Word(cur, s, e))
            cur, s = "", None
            continue
        if s is None:
            s = a
        cur += c
        e = b
    if cur:
        words.append(Word(cur, s, e))
    return words


class TTSProvider:
    name = "base"

    def speak(self, text: str, language: str, voice: str, out_dir: Path) -> Speech:
        raise NotImplementedError


class ElevenLabsTTS(TTSProvider):
    name = "elevenlabs"
    DEFAULT_VOICES = {"es": "pNInz6obpgDQGcFmaJgB", "en": "pNInz6obpgDQGcFmaJgB"}  # premade "Adam"; change in dashboard

    def __init__(self, api_key: str, guard: BudgetGuard | None, model_id: str = "eleven_multilingual_v2"):
        self.key, self.guard, self.model_id = api_key, guard, model_id

    def speak(self, text, language, voice, out_dir):
        voice = voice if voice and voice != "auto" else self.DEFAULT_VOICES.get(language, self.DEFAULT_VOICES["en"])
        cost = len(text) * PRICES["elevenlabs_per_char"]
        if self.guard:
            self.guard.reserve(cost, "ElevenLabs")
        r = httpx.post(
            f"https://api.elevenlabs.io/v1/text-to-speech/{voice}/with-timestamps",
            params={"output_format": "mp3_44100_128"},
            headers={"xi-api-key": self.key},
            json={"text": text, "model_id": self.model_id, "language_code": language,
                  "voice_settings": {"stability": 0.45, "similarity_boost": 0.8, "style": 0.35, "use_speaker_boost": True}},
            timeout=180,
        )
        r.raise_for_status()
        d = r.json()
        mp3 = out_dir / "voice.mp3"
        mp3.write_bytes(base64.b64decode(d["audio_base64"]))
        wav = to_wav(mp3, out_dir / "voice.wav")
        al = d.get("normalized_alignment") or d["alignment"]
        words = chars_to_words(al["characters"], al["character_start_times_seconds"], al["character_end_times_seconds"])
        if self.guard:
            self.guard.record("elevenlabs", cost, f"{len(text)} chars")
        return Speech(wav, words, ffprobe_duration(wav), self.name)


class KokoroTTS(TTSProvider):
    """Free local neural TTS (Apache-2.0 model). Timings are estimated per sentence."""
    name = "kokoro"
    VOICES = {"es": "em_alex", "en": "am_michael"}
    MODEL_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"

    def __init__(self, model_dir: Path | None = None):
        self.dir = Path(model_dir or WORK / "models")

    def _ensure(self):
        self.dir.mkdir(parents=True, exist_ok=True)
        for f, remote in (("kokoro.onnx", "kokoro-v1.0.int8.onnx"), ("voices.bin", "voices-v1.0.bin")):
            p = self.dir / f
            if not p.exists():
                with httpx.stream("GET", self.MODEL_URL + remote, follow_redirects=True, timeout=600) as r:
                    r.raise_for_status()
                    with open(p, "wb") as fh:
                        for chunk in r.iter_bytes():
                            fh.write(chunk)

    def speak(self, text, language, voice, out_dir):
        import numpy as np
        import soundfile as sf
        from kokoro_onnx import Kokoro

        self._ensure()
        k = Kokoro(str(self.dir / "kokoro.onnx"), str(self.dir / "voices.bin"))
        v = voice if voice in k.get_voices() else self.VOICES.get(language, "am_michael")
        sentences = [s for s in re.split(r"(?<=[.!?…])\s+", text.strip()) if s]
        sr, chunks, words, t = 24000, [], [], 0.0
        for s in sentences:
            audio, sr = k.create(s, voice=v, speed=1.08, lang="es" if language == "es" else "en-us")
            audio = trim_silence(audio)
            dur = len(audio) / sr
            toks = s.split()
            weights = [len(w) + 1 for w in toks]
            tot, acc = sum(weights), 0.0
            for w, wt in zip(toks, weights):
                a = t + dur * acc / tot
                acc += wt
                words.append(Word(w, round(a, 3), round(t + dur * acc / tot, 3)))
            chunks += [audio, np.zeros(int(0.18 * sr), dtype=audio.dtype)]
            t += dur + 0.18
        raw = out_dir / "voice_raw.wav"
        sf.write(raw, np.concatenate(chunks), sr)
        wav = to_wav(raw, out_dir / "voice.wav")
        return Speech(wav, words, ffprobe_duration(wav), self.name)


def trim_silence(a, thr: float = 0.01):
    import numpy as np

    idx = np.where(np.abs(a) > thr)[0]
    return a[max(0, idx[0] - 200): idx[-1] + 400] if len(idx) else a


class ToneTTS(TTSProvider):
    """Test double: a quiet tone with evenly spaced word timings (no network, no model)."""
    name = "tone"

    def speak(self, text, language, voice, out_dir):
        import numpy as np
        import soundfile as sf

        toks = text.split()
        dur = max(2.0, len(toks) * 0.35)
        t = np.arange(int(dur * 44100)) / 44100
        sf.write(out_dir / "voice.wav", 0.05 * np.sin(2 * np.pi * 220 * t), 44100)
        words = [Word(w, i * 0.35, i * 0.35 + 0.3) for i, w in enumerate(toks)]
        return Speech(out_dir / "voice.wav", words, dur, self.name)
