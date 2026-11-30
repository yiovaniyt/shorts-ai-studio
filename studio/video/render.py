"""FFmpeg renderer: scene clips with camera moves -> xfade transitions -> animated captions -> audio mix -> MP4."""
from __future__ import annotations

import subprocess
from dataclasses import dataclass
from pathlib import Path

from ..config import ASSETS
from ..providers.tts import Word

W, H, FPS = 1080, 1920, 30
TRANSITIONS = ["fade", "smoothleft", "circleopen", "slideup", "zoomin", "wipeleft", "radial", "smoothup"]
XF = 0.35  # transition seconds


@dataclass
class SceneClip:
    visual: Path
    kind: str        # "video" | "image"
    duration: float


def run(cmd: list[str]):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg failed: {' '.join(cmd[:6])}...\n{r.stderr[-2000:]}")


def scene_times(words: list[Word], scene_word_counts: list[int], total: float) -> list[float]:
    """Start time of each scene, from the index of its first narrated word."""
    starts, i = [], 0
    for n in scene_word_counts:
        starts.append(words[min(i, len(words) - 1)].start if words else 0.0)
        i += n
    starts[0] = 0.0
    durs = [b - a for a, b in zip(starts, starts[1:] + [total])]
    return [max(0.8, d) for d in durs]


def make_clip(sc: SceneClip, i: int, out: Path) -> Path:
    length = sc.duration + XF
    frames = int(round(length * FPS))
    dst = out / f"clip{i:02d}.mp4"
    enc = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", str(FPS), "-an"]
    if sc.kind == "image":
        moves = [
            ("min(1+0.0011*on,1.2)", "iw/2-(iw/zoom/2)", "ih/2-(ih/zoom/2)"),                 # push in
            ("max(1.2-0.0011*on,1.0)", "iw/2-(iw/zoom/2)", "ih/2-(ih/zoom/2)"),               # pull out
            ("1.15", f"(iw-iw/zoom)*on/{frames}", "ih/2-(ih/zoom/2)"),                        # pan right
            ("1.15", "iw/2-(iw/zoom/2)", f"(ih-ih/zoom)*(1-on/{frames})"),                    # tilt up
        ]
        z, x, y = moves[i % len(moves)]
        vf = f"scale=2160:3840,zoompan=z='{z}':x='{x}':y='{y}':d={frames}:s={W}x{H}:fps={FPS},setsar=1"
        run(["ffmpeg", "-y", "-loglevel", "error", "-loop", "1", "-i", str(sc.visual), "-vf", vf, "-frames:v", str(frames), *enc, str(dst)])
    else:
        # cover-crop to 9:16 then a slow drift + zoom (camera move on footage)
        zw, zh = int(W * 1.12), int(H * 1.12)
        vf = (f"scale={zw}:{zh}:force_original_aspect_ratio=increase,crop={zw}:{zh},"
              f"crop={W}:{H}:x='(iw-ow)*t/{length:.2f}':y='(ih-oh)/2',setsar=1,fps={FPS}")
        run(["ffmpeg", "-y", "-loglevel", "error", "-stream_loop", "-1", "-i", str(sc.visual), "-vf", vf,
             "-frames:v", str(frames), *enc, str(dst)])
    return dst


def render(scenes: list[SceneClip], ass: Path, audio: Path, out_mp4: Path, work: Path) -> Path:
    clips = [make_clip(sc, i, work) for i, sc in enumerate(scenes)]
    # the last clip doesn't need the extra transition tail but keeping it is harmless
    inputs, fc, prev, offset = [], [], "0:v", 0.0
    for c in clips:
        inputs += ["-i", str(c)]
    for i in range(1, len(clips)):
        offset += scenes[i - 1].duration
        tr = TRANSITIONS[(i - 1) % len(TRANSITIONS)]
        lab = f"x{i}"
        fc.append(f"[{prev}][{i}:v]xfade=transition={tr}:duration={XF}:offset={offset:.3f}[{lab}]")
        prev = lab
    fonts = str(ASSETS / "fonts")
    ass_path = str(ass).replace("\\", "/").replace(":", "\\:")
    fc.append(f"[{prev}]ass='{ass_path}':fontsdir='{fonts}',format=yuv420p[v]")
    total = sum(s.duration for s in scenes)
    cmd = ["ffmpeg", "-y", "-loglevel", "error", *inputs, "-i", str(audio), "-filter_complex", ";".join(fc),
           "-map", "[v]", "-map", f"{len(clips)}:a", "-t", f"{total:.3f}",
           "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", str(FPS),
           "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-movflags", "+faststart", str(out_mp4)]
    run(cmd)
    return out_mp4


def probe(mp4: Path) -> dict:
    import json
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name,width,height,r_frame_rate",
                          "-of", "json", str(mp4)], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def verify_playable(mp4: Path) -> dict:
    """Decode the whole file; any corrupt frame makes ffmpeg exit non-zero."""
    info = probe(mp4)
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    a = [s for s in info["streams"] if s["codec_type"] == "audio"]
    assert (v["width"], v["height"]) == (W, H), f"wrong size {v['width']}x{v['height']}"
    assert v["codec_name"] == "h264" and a and a[0]["codec_name"] == "aac", "codec mismatch"
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(mp4), "-f", "null", "-"], capture_output=True, text=True)
    assert r.returncode == 0 and not r.stderr.strip(), f"decode errors: {r.stderr[-500:]}"
    return {"duration": float(info["format"]["duration"]), "width": v["width"], "height": v["height"]}


def thumbnail(mp4: Path, out: Path, at: float = 1.0) -> Path:
    run(["ffmpeg", "-y", "-loglevel", "error", "-ss", str(at), "-i", str(mp4), "-frames:v", "1", "-q:v", "2", str(out)])
    return out
