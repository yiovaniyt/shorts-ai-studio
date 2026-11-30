"""3D animated videos: script + voice timings -> storyboard -> frames (three.js in headless Chromium) -> MP4."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path

from ..config import ASSETS, ROOT
from ..providers.llm import Script

ANIMATOR = ROOT / "animator"
FPS = 30
END_CARD = 1.8   # seconds of "PARTE 2" card after the narration


def available() -> bool:
    return shutil.which("node") is not None and (ANIMATOR / "engine.js").exists() and (ANIMATOR / "node_modules" / "three").exists()


def build_storyboard(script: Script, durations: list[float], seed: int, words=None) -> dict:
    """Fast cutting like popular Shorts: each scene is split into ~1.4 s shots that cycle camera variants."""
    import random
    rnd = random.Random(seed)
    shots, t = [], 0.0
    for i, (sc, d) in enumerate(zip(script.scenes, durations)):
        action = sc.anim or ("hook" if i == 0 else "talk")
        cap = {"hook": 2, "twist": 2, "cliff": 1, "run": 2}.get(action, 4)
        n = max(1, min(cap, round(d / 1.4)))
        for k in range(n):
            shots.append({"t0": round(t + d * k / n, 3), "action": action, "v": k})
        t += d
    total = round(t, 3)
    lang = script.language
    a = script.anim or {}
    hero = a.get("hero", {"gender": "m"})
    cards = [{"t0": round(total - END_CARD + 0.2, 3), "t1": total + 1,
              "text": "PARTE 2" if lang == "es" else "PART 2",
              "sub": "¿QUÉ PASARÁ?" if lang == "es" else "WHAT HAPPENS NEXT?"}]
    return {"fps": FPS, "duration": total, "seed": seed, "set": a.get("set", "forest"), "prop": a.get("prop", "compass"),
            "twist": a.get("twist", "glow"), "note_text": a.get("note_text"), "hero": hero,
            "friend": {"gender": rnd.choice("fm")},
            "words": [[round(w.start, 3), round(w.end, 3)] for w in (words or [])],
            "shots": shots, "cards": cards}


def render_frames(storyboard: dict, work: Path, workers: int | None = None, log=print) -> Path:
    sb_path = work / "storyboard.json"
    sb_path.write_text(json.dumps(storyboard, ensure_ascii=False))
    frames = work / "frames"
    if frames.exists():
        shutil.rmtree(frames)
    cmd = ["node", str(ANIMATOR / "render.mjs"), str(sb_path), str(frames), str(workers or os.cpu_count() or 2)]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=60 * 40)
    if p.returncode != 0 or "PAGE ERROR" in p.stderr:
        raise RuntimeError(f"Animación 3D falló: {(p.stderr or p.stdout)[-1500:]}")
    log((p.stdout.strip().splitlines() or [""])[-1])
    n = len(list(frames.glob("f*.jpg")))
    expected = int(storyboard["duration"] * FPS + 0.999)
    if n < expected:
        raise RuntimeError(f"Faltan cuadros: {n}/{expected}")
    return frames


def encode(frames: Path, ass: Path, audio: Path, out_mp4: Path, duration: float) -> Path:
    fonts = str(ASSETS / "fonts")
    ass_path = str(ass).replace("\\", "/").replace(":", "\\:")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(frames / "f%05d.jpg"), "-i", str(audio),
           "-vf", f"ass='{ass_path}':fontsdir='{fonts}',format=yuv420p", "-t", f"{duration:.3f}",
           "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", str(FPS),
           "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-movflags", "+faststart", str(out_mp4)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg (3D) falló: {r.stderr[-1500:]}")
    return out_mp4
