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


def build_storyboard(script: Script, durations: list[float], seed: int, words=None, look: str = "3d") -> dict:
    """Fast cutting like popular Shorts: each scene is split into ~1.4 s shots that cycle camera variants."""
    import random
    a = script.anim or {}
    seed = a.get("seed", seed)            # series keep the same seed → same characters in every part
    rnd = random.Random(seed)
    shots, t = [], 0.0
    for i, (sc, d) in enumerate(zip(script.scenes, durations)):
        raw, _, who = (sc.anim or ("hook" if i == 0 else "talk")).partition("@")
        action, _, fx = raw.partition(":")
        if a.get("lesson") is not None or a.get("kid3"):
            action = {"hook": "opener"}.get(action, action)   # everyday stories open calmly, not with a scare
        cap = {"hook": 2, "twist": 2, "cliff": 1, "run": 2, "portal": 2, "meet": 2, "lesson": 1, "kick": 1, "decide": 1, "adultin": 1}.get(action, 4)
        n = max(1, min(cap, round(d / 1.4)))
        for k in range(n):
            sh = {"t0": round(t + d * k / n, 3), "action": action, "v": k, "set": sc.place or a.get("set", "forest")}
            if fx:
                sh["fx"] = fx
            if who:
                sh["who"] = who
            shots.append(sh)
        t += d
    total = round(t, 3)
    es = script.language == "es"
    ep, parts = a.get("episode"), a.get("parts")
    if ep and parts and ep >= parts:
        card = {"text": "FIN" if es else "THE END", "sub": "¡SUSCRÍBETE!" if es else "SUBSCRIBE!"}
    else:
        nxt = (ep or 1) + 1
        card = {"text": f"PARTE {nxt}" if es else f"PART {nxt}", "sub": "¿QUÉ PASARÁ?" if es else "WHAT HAPPENS NEXT?"}
    cards = [{"t0": round(total - END_CARD + 0.2, 3), "t1": total + 1, **card}]
    if a.get("lesson"):
        tl = next((sh["t0"] for sh in shots if sh["action"] == "lesson"), total - END_CARD)
        cards = [{"t0": round(tl, 3), "t1": total + 1, "text": "ENSEÑANZA", "sub": a["lesson"], "lesson": True}]
    if ep:
        cards.insert(0, {"t0": 0, "t1": 1.3, "text": f"PARTE {ep}" if es else f"PART {ep}", "sub": "", "small": True})
    return {"fps": FPS, "duration": total, "seed": seed, "set": a.get("set", "forest"), "prop": a.get("prop", "compass"),
            "twist": a.get("twist", "glow"), "note_text": a.get("note_text"), "hero": a.get("hero", {"gender": "m"}),
            "friend": a.get("friend") or {"gender": rnd.choice("fm")},
            "kid3": a.get("kid3"), "adult": a.get("adult"), "kind": "lesson" if a.get("kid3") else "adventure",
            "words": [[round(w.start, 3), round(w.end, 3)] for w in (words or [])],
            "shots": shots, "cards": cards, "episode": ep, "parts": parts, "look": "2d" if look == "2d" else "3d"}


def sound_events(sb: dict) -> list[dict]:
    """Effects synced to what happens on screen (matches the engine's shot behaviour)."""
    ev, shots, total = [], sb["shots"], sb["duration"]
    first_flash = True
    for i, sh in enumerate(shots):
        t0, a, v = sh["t0"], sh["action"], sh.get("v", 0)
        t1 = shots[i + 1]["t0"] if i + 1 < len(shots) else total
        d = t1 - t0
        if a == "hook":
            if v % 2 == 0:
                ev.append({"t": t0, "kind": "riser", "gain": .8})
                ev += [{"t": t0 + k * .18, "kind": "step", "gain": .6} for k in range(int(d / .18))]
            else:
                ev += [{"t": t0, "kind": "hit", "gain": 1.2}, {"t": t0 + .05, "kind": "pop", "gain": 1.0}]
        elif a == "intro":
            ev += [{"t": t0 + k * .45, "kind": "step", "gain": .35} for k in range(int(d / .45))] if v == 0 else []
            if v == 2:
                ev.append({"t": t0 + .05, "kind": "pop"})
        elif a == "flashlight":
            if first_flash:
                ev.append({"t": t0 + .05, "kind": "click", "gain": 1.2}); first_flash = False
            ev += [{"t": t0 + k * .5, "kind": "step", "gain": .45} for k in range(int(d / .5))]
        elif a == "discover":
            if v % 3 == 0:
                ev.append({"t": t0 + .1, "kind": "sparkle", "gain": 1.1})
            elif v % 3 == 2:
                ev += [{"t": t0, "kind": "pop", "gain": 1.1}, {"t": t0, "kind": "hit", "gain": .7}]
        elif a == "inspect" and v % 3 == 1:
            ev.append({"t": t0 + .05, "kind": "pop"})
        elif a == "twist":
            ev += [{"t": t0, "kind": "boom", "gain": 1.2}] if v % 2 == 0 else [{"t": t0, "kind": "hit", "gain": 1.3}, {"t": t0, "kind": "whoosh", "gain": 1.0}]
        elif a == "run":
            stop = d * .6
            ev += [{"t": t0 + k * .17, "kind": "step", "gain": .7} for k in range(int(stop / .17))]
            if v % 2:
                ev += [{"t": t0 + stop, "kind": "hit", "gain": 1.2}, {"t": t0 + stop, "kind": "pop"}]
        elif a == "cliff":
            ev.append({"t": t0, "kind": "riser", "gain": .7})
        elif a == "portal":
            ev += [{"t": t0, "kind": "riser", "gain": .6}, {"t": t0 + d * .45, "kind": "whoosh", "gain": 1.3}, {"t": t0 + d * .5, "kind": "sparkle"}] if v == 0 else []
        elif a == "meet":
            ev += [{"t": t0, "kind": "hit", "gain": 1.1}, {"t": t0 + .1, "kind": "riser", "gain": .5}] if v == 0 else [{"t": t0, "kind": "pop"}]
        elif a == "chase":
            ev += [{"t": t0 + k * .17, "kind": "step", "gain": .7} for k in range(int(d / .17))]
        elif a == "power":
            ev += [{"t": t0, "kind": "riser", "gain": .6}, {"t": t0 + .3, "kind": "sparkle", "gain": 1.1}] if v % 2 == 0 else []
        elif a == "celebrate":
            ev += [{"t": t0, "kind": "sparkle", "gain": 1.2}, {"t": t0 + .1, "kind": "pop"}, {"t": t0 + .5, "kind": "pop"}]
        elif a == "kick":
            ev += [{"t": t0 + d * .45, "kind": "hit", "gain": .9}, {"t": t0 + d * .47, "kind": "whoosh", "gain": 1.1}]
        elif a in ("react", "decide"):
            ev += [{"t": t0, "kind": "hit", "gain": .8}, {"t": t0 + .05, "kind": "pop", "gain": .9}]
        elif a == "think":
            ev += [{"t": t0 + .1, "kind": "pop", "gain": .6}] if v == 0 else []
        elif a in ("hug", "give", "grow"):
            ev += [{"t": t0 + .2, "kind": "sparkle", "gain": .9}] if v == 0 else []
        elif a == "argue":
            ev += [{"t": t0, "kind": "hit", "gain": .7}]
        elif a in ("walk", "opener", "adultin"):
            ev += [{"t": t0 + k * .45, "kind": "step", "gain": .35} for k in range(int(d / .45))]
        elif a == "help":
            ev += [{"t": t0 + k * .5, "kind": "click", "gain": .7} for k in range(int(d / .5))]
        elif a == "group":
            ev += [{"t": t0 + .1, "kind": "pop", "gain": .6}]
        elif a == "pet":
            ev += [{"t": t0 + .1, "kind": "pop", "gain": .8}, {"t": t0 + .6, "kind": "click", "gain": .8}]
    for c in sb.get("cards", []):
        if c.get("small"):
            continue
        ev += [{"t": c["t0"], "kind": "sparkle", "gain": 1.0}, {"t": c["t0"], "kind": "sting", "gain": 1.0}] if c.get("lesson") else \
              [{"t": c["t0"], "kind": "boom", "gain": 1.0}, {"t": c["t0"], "kind": "sting", "gain": 1.0}]
    return ev


def render_frames(storyboard: dict, work: Path, workers: int | None = None, log=print) -> Path:
    sb_path = work / "storyboard.json"
    sb_path.write_text(json.dumps(storyboard, ensure_ascii=False))
    frames = work / "frames"
    if frames.exists():
        shutil.rmtree(frames)
    cmd = ["node", str(ANIMATOR / "render.mjs"), str(sb_path), str(frames), str(workers or os.cpu_count() or 2)]
    expected = int(storyboard["duration"] * FPS + 0.999)
    # CPU rendering takes ~2 s per frame on a 4-core runner: allow 3 s per frame (+10 min) so long videos never time out
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=max(60 * 40, expected * 3 + 600))
    if p.returncode != 0 or "PAGE ERROR" in p.stderr:
        raise RuntimeError(f"Animación 3D falló: {(p.stderr or p.stdout)[-1500:]}")
    log((p.stdout.strip().splitlines() or [""])[-1])
    n = len(list(frames.glob("f*.jpg")))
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
