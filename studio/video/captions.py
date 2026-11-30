"""Animated word-by-word captions as an ASS subtitle file (rendered by FFmpeg/libass)."""
from __future__ import annotations

import re
from pathlib import Path

from ..providers.tts import Word

HIGHLIGHTS = ["&H003BD4FF&", "&H004A4AFF&", "&H00FFD87F&"]   # ASS is &HBBGGRR: yellow, red, cyan
WHITE = "&H00FFFFFF&"


def clean(w: str) -> str:
    return re.sub(r"[^\wáéíóúñü]", "", w.lower())


def group_words(words: list[Word], max_chars: int = 14, max_words: int = 3) -> list[list[Word]]:
    groups, cur = [], []
    for w in words:
        cur.append(w)
        text = " ".join(x.text for x in cur)
        short = max_words == 1 and len(clean(w.text)) <= 3 and len(cur) < 2 and not re.search(r"[.,!?:;…]$", w.text)
        if short:
            continue   # one-word captions: glue tiny words ("de", "la", "un") to the next word
        if len(cur) >= max_words or len(text) >= max_chars or re.search(r"[.,!?:;…]$", w.text):
            groups.append(cur)
            cur = []
    if cur:
        groups.append(cur)
    return groups


def ts(t: float) -> str:
    t = max(0.0, t)
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h)}:{int(m):02d}:{s:05.2f}"


def build_ass(words: list[Word], keywords: list[str], out: Path, font: str = "Luckiest Guy", hook_text: str | None = None,
              max_words: int = 3) -> Path:
    keys = {clean(k) for k in keywords if k}
    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,{font},{132 if max_words == 1 else 118},&H00FFFFFF,&H00FFFFFF,&H00101010,&H96000000,0,0,0,0,100,100,2,0,1,9,5,5,60,60,0,1
Style: Hook,{font},84,&H003BD4FF,&H00FFFFFF,&H00101010,&H96000000,0,0,0,0,100,100,1,0,1,8,4,8,60,60,170,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lines = []
    groups = group_words(words, max_words=max_words)
    hi = 0
    for gi, g in enumerate(groups):
        start = g[0].start
        end = groups[gi + 1][0].start if gi + 1 < len(groups) and groups[gi + 1][0].start - g[-1].end < 0.6 else g[-1].end + 0.25
        parts = []
        for w in g:
            word = w.text.upper().replace("{", "").replace("}", "")
            k = clean(w.text)
            if k in keys or re.fullmatch(r"\d+", k or "x"):
                parts.append(f"{{\\c{HIGHLIGHTS[hi % len(HIGHLIGHTS)]}}}{word}{{\\c{WHITE}}}")
                hi += 1
            else:
                parts.append(word)
        text = " ".join(parts)
        pop = r"{\pos(540,1290)\fscx70\fscy70\t(0,90,\fscx112\fscy112)\t(90,160,\fscx100\fscy100)}"
        lines.append(f"Dialogue: 0,{ts(start)},{ts(end)},Cap,,0,0,0,,{pop}{text}")
    if hook_text:
        hook_end = min(3.0, words[-1].end if words else 3.0)
        lines.append(f"Dialogue: 1,{ts(0)},{ts(hook_end)},Hook,,0,0,0,,{{\\fad(120,200)}}{hook_text.upper()}")
    out.write_text(header + "\n".join(lines) + "\n", encoding="utf-8")
    return out
