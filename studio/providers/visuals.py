"""Visual sources. Pexels (free, license allows use in videos) or procedural art generated locally."""
from __future__ import annotations

import math
import random
from dataclasses import dataclass
from pathlib import Path

import httpx


@dataclass
class Visual:
    path: Path
    kind: str            # "video" | "image"
    source: str          # provider name
    credit: str = ""     # attribution (Pexels does not require it, but we keep it)
    url: str = ""


class VisualProvider:
    name = "base"

    def fetch(self, query: str, mood: str, out: Path, index: int) -> Visual:
        raise NotImplementedError


class PexelsVisuals(VisualProvider):
    name = "pexels"

    def __init__(self, api_key: str):
        self.h = {"Authorization": api_key}
        self.used: set[int] = set()

    def fetch(self, query, mood, out, index):
        try:
            return self._video(query, out, index)
        except LookupError:
            return self._photo(query, out, index)

    def _video(self, query, out, index):
        r = httpx.get("https://api.pexels.com/videos/search", headers=self.h, timeout=30,
                      params={"query": query, "orientation": "portrait", "size": "medium", "per_page": 15})
        r.raise_for_status()
        for v in r.json().get("videos", []):
            if v["id"] in self.used or v.get("duration", 0) < 3:
                continue
            files = [f for f in v["video_files"] if f.get("height") and f["height"] >= 1280 and f["width"] < f["height"]]
            if not files:
                continue
            f = min(files, key=lambda f: abs(f["height"] - 1920))
            self.used.add(v["id"])
            p = out / f"scene{index:02d}.mp4"
            _download(f["link"], p)
            return Visual(p, "video", self.name, credit=v.get("user", {}).get("name", ""), url=v.get("url", ""))
        raise LookupError(query)

    def _photo(self, query, out, index):
        r = httpx.get("https://api.pexels.com/v1/search", headers=self.h, timeout=30,
                      params={"query": query, "orientation": "portrait", "per_page": 15})
        r.raise_for_status()
        for ph in r.json().get("photos", []):
            if ph["id"] in self.used:
                continue
            self.used.add(ph["id"])
            p = out / f"scene{index:02d}.jpg"
            _download(ph["src"]["large2x"], p)
            return Visual(p, "image", self.name, credit=ph.get("photographer", ""), url=ph.get("url", ""))
        return ProceduralVisuals().fetch(query, "mystery", out, index)


def _download(url: str, dst: Path):
    with httpx.stream("GET", url, follow_redirects=True, timeout=120) as r:
        r.raise_for_status()
        with open(dst, "wb") as fh:
            for c in r.iter_bytes():
                fh.write(c)


PALETTES = {
    "mystery": [(10, 8, 30), (52, 24, 92), (230, 70, 80)],
    "tense": [(8, 6, 10), (80, 10, 20), (255, 90, 60)],
    "wonder": [(6, 20, 60), (30, 110, 170), (255, 220, 140)],
    "calm": [(20, 40, 70), (240, 150, 110), (255, 230, 180)],
    "epic": [(15, 10, 25), (140, 40, 30), (255, 190, 80)],
    "funny": [(255, 120, 150), (255, 210, 90), (255, 255, 255)],
}


class ProceduralVisuals(VisualProvider):
    """Generates an original illustrated background (no licenses needed). Used offline / as fallback."""
    name = "procedural"

    def fetch(self, query, mood, out, index):
        from PIL import Image, ImageDraw, ImageFilter

        W, H = 1296, 2304
        rnd = random.Random(f"{query}-{index}")
        top, mid, accent = PALETTES.get(mood, PALETTES["mystery"])
        img = Image.new("RGB", (W, H))
        d = ImageDraw.Draw(img)
        for y in range(H):
            k = y / H
            c = [int(top[i] + (mid[i] - top[i]) * min(1, k * 1.4)) for i in range(3)]
            d.line([(0, y), (W, y)], fill=tuple(c))
        q = query.lower()
        glow = Image.new("RGB", (W, H), (0, 0, 0))
        g = ImageDraw.Draw(glow)
        ox, oy, r = rnd.randint(300, W - 300), rnd.randint(350, 900), rnd.randint(140, 240)
        for i in range(12, 0, -1):
            a = 1 - i / 12
            g.ellipse([ox - r * i / 4, oy - r * i / 4, ox + r * i / 4, oy + r * i / 4],
                      fill=tuple(int(accent[j] * a * 0.5) for j in range(3)))
        img = Image.blend(img, Image.composite(glow, img, glow.convert("L")), 0.6)
        d = ImageDraw.Draw(img)
        for _ in range(140):  # stars / particles
            x, y, s = rnd.randint(0, W), rnd.randint(0, int(H * 0.6)), rnd.choice([1, 2, 2, 3])
            d.ellipse([x, y, x + s, y + s], fill=(255, 255, 240))
        dark = tuple(max(0, c // 4) for c in top)
        darker = tuple(max(0, c // 8) for c in top)
        # layered hills
        for layer, col in ((0, tuple((a + b) // 2 for a, b in zip(dark, mid))), (1, dark), (2, darker)):
            base = H * (0.62 + layer * 0.08)
            pts = [(0, H)]
            ph = rnd.random() * 6
            for x in range(0, W + 40, 40):
                pts.append((x, base + math.sin(x / (180 + layer * 60) + ph) * (60 + layer * 30)))
            pts.append((W, H))
            d.polygon(pts, fill=col)
        if any(w in q for w in ("forest", "tree", "woods", "jungle")):
            for _ in range(26):
                x, b = rnd.randint(-50, W + 50), H * rnd.uniform(0.7, 0.95)
                h = rnd.randint(300, 700)
                d.polygon([(x, b - h), (x - h * 0.22, b), (x + h * 0.22, b)], fill=darker)
        if any(w in q for w in ("ocean", "sea", "underwater", "water", "wave", "diver")):
            for i in range(30):
                y = int(H * 0.3 + i * 55)
                d.arc([-200, y, W + 200, y + 120], 200, 340, fill=tuple(min(255, c + 40) for c in mid), width=4)
        if any(w in q for w in ("city", "village", "town", "building", "window")):
            x = 0
            while x < W:
                w, h = rnd.randint(90, 200), rnd.randint(300, 900)
                d.rectangle([x, H * 0.78 - h, x + w, H], fill=darker)
                for wy in range(int(H * 0.78 - h) + 30, int(H * 0.78), 70):
                    for wx in range(x + 18, x + w - 30, 45):
                        if rnd.random() < 0.35:
                            d.rectangle([wx, wy, wx + 20, wy + 30], fill=accent)
                x += w + rnd.randint(5, 30)
        if any(w in q for w in ("door", "portal", "gate")):
            cx, by = W // 2, int(H * 0.8)
            d.rectangle([cx - 170, by - 560, cx + 170, by], fill=(25, 15, 20), outline=accent, width=10)
            d.ellipse([cx + 100, by - 300, cx + 130, by - 270], fill=accent)
        img = img.filter(ImageFilter.GaussianBlur(1.2))
        p = out / f"scene{index:02d}.jpg"
        img.save(p, quality=92)
        return Visual(p, "image", self.name)
