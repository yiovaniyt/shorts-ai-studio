"""Story library: 10,000+ ready 3-part stories, used one by one (one story = Part 1, 2 and 3).
Each entry is a full series spec (plot + characters + places), built from the lesson stories and classic fables
(lessons.STORIES) and the adventure genres (series.GENRES). Plots rotate so the same plot never comes back
until many others have been told. Rebuild with: python -m studio build-library"""
from __future__ import annotations

import gzip
import json
import random
from functools import lru_cache
from pathlib import Path

PATH = Path(__file__).resolve().parent.parent / "data" / "story_library.json.gz"
SIZE = 10_000


def _rotation(plots: list[str], n: int, window: int, r: random.Random) -> list[str]:
    """n plots in cycles; each cycle tells every plot once, never repeating one of the last `window`."""
    out: list[str] = []
    while len(out) < n:
        cycle = plots[:]
        r.shuffle(cycle)
        for _ in range(len(cycle)):
            recent = set(out[-window:])
            pick = next((p for p in cycle if p not in recent), cycle[0])
            cycle.remove(pick)
            out.append(pick)
    return out[:n]


def build(size: int = SIZE, seed: int = 2026) -> list[dict]:
    from . import lessons, series
    r = random.Random(seed)
    half = size // 2 + 1
    lesson_plots = _rotation(list(lessons.STORIES), half, min(len(lessons.STORIES) - 1, 12), r)
    adv_plots = _rotation(list(series.GENRES), half, len(series.GENRES) - 2, r)
    keys: set[str] = set()
    out: list[dict] = []

    def unique(make):
        for _ in range(200):
            spec = make()
            if spec["key"] not in keys:
                keys.add(spec["key"])
                return spec
        raise RuntimeError("could not build a unique story")

    for i in range(half):
        story = lesson_plots[i]
        out.append(unique(lambda: _lesson(lessons, story, r)))
        genre = adv_plots[i]
        out.append(unique(lambda: _adventure(series, genre, r)))
    for i, spec in enumerate(out[:size]):
        spec["lib"] = i
    return out[:size]


def _lesson(lessons, story: str, r: random.Random) -> dict:
    spec = lessons.new_lesson_series([], r)
    spec["story"] = story
    spec["key"] = f"{spec['hero']} · {story} · {spec['friend']} · {spec['kid']} · {spec['adult']}"
    return spec


def _adventure(series, genre: str, r: random.Random) -> dict:
    spec = series.new_series("es", [], r)
    if spec["genre"] != genre:
        allowed = series.GENRE_OBJECTS.get(genre)
        objs = [o[0] for o in series.OBJECTS if (o[0] in allowed if allowed else o[0] not in ("robot", "clock"))]
        spec.update(genre=genre, obj=r.choice(objs))
        if genre in series.PLACE_FOR_B and series.PLACE_FOR_B[genre] != spec["A"]:
            spec["B"] = series.PLACE_FOR_B[genre]
    spec["key"] = f"{spec['hero']} · {genre} · {spec['obj']} · {spec['A']} · {spec['friend']} · {spec['B']}"
    return spec


def save(stories: list[dict], path: Path = PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(path, "wt", encoding="utf-8") as fh:
        json.dump(stories, fh, ensure_ascii=False, separators=(",", ":"))


@lru_cache(maxsize=1)
def load() -> list[dict]:
    if not PATH.exists():
        return build()
    with gzip.open(PATH, "rt", encoding="utf-8") as fh:
        return json.load(fh)


def next_story(last_index: int | None, style: str, language: str) -> dict | None:
    """The next library story after `last_index` that fits the channel's story style (None if none fits)."""
    if language != "es":
        return None
    stories = load()
    start = -1 if last_index is None else last_index
    want = {"lessons": "lesson", "adventure": "adventure"}.get(style)
    for step in range(1, len(stories) + 1):
        spec = stories[(start + step) % len(stories)]
        kind = "lesson" if spec.get("kind") == "lesson" else "adventure"
        if want is None or kind == want:
            return dict(spec)
    return None
