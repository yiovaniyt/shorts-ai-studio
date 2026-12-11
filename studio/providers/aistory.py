"""AI story writer for the 3D series: Claude writes a brand-new 3-part story for every series, each on a different
theme (hunters in the jungle, a soccer final, pirates, a bakery contest...). One API call per story (= 3 videos);
the whole story is saved in the video's `series` field so Part 2 and Part 3 reuse it without new calls.

Themes rotate (a theme never comes back until many others have been used) and the titles/summaries of recent
stories are sent to the model so it doesn't repeat a plot. Every line uses only the actions, places and props the
3D engine knows, enforced by the JSON schema. If there is no API key or the call fails, the pipeline falls back to
the free story library."""
from __future__ import annotations

import json
import random
import time

from .llm import Scene, Script

# Theme -> places it fits (3D sets). Family-friendly framing for every theme.
THEMES: dict[str, list[str]] = {
    "cazadores en la selva que siguen huellas de un animal misterioso (sin lastimar animales)": ["forest", "park"],
    "la gran final de fútbol del barrio": ["playground", "park", "school"],
    "piratas buscando un tesoro en una isla": ["beach", "coast"],
    "un viaje en cohete a la Luna": ["moon", "city"],
    "dinosaurios que aparecen en el museo de noche": ["museum", "city"],
    "un concurso de cocina y pasteles": ["home", "school"],
    "una carrera de bicicletas por la ciudad": ["city", "park"],
    "detectives que resuelven el robo de un trofeo": ["school", "classroom", "city"],
    "superhéroes novatos en su primer día": ["city", "school"],
    "un campamento en el bosque con fogata y tormenta": ["forest", "park"],
    "una competencia de surf y castillos de arena": ["beach", "coast"],
    "una aldea en la nieve y la carrera de trineos": ["snow"],
    "un robot que se escapa de la feria de ciencias": ["school", "classroom", "city"],
    "un mago aprendiz cuyos trucos salen mal": ["home", "school", "park"],
    "una granja donde desaparecen las gallinas": ["garden", "park"],
    "un zoológico donde un animal se escapó": ["park", "city"],
    "el show de talentos de la escuela": ["school", "classroom"],
    "un partido de básquetbol decisivo": ["playground", "school"],
    "un partido de béisbol bajo la lluvia": ["park", "playground"],
    "una excursión de pesca y un pez gigante": ["coast", "beach"],
    "bomberos y rescatistas de la ciudad": ["city", "home"],
    "una veterinaria para mascotas con un paciente raro": ["city", "home"],
    "un caballero y un dragón amistoso": ["forest", "snow"],
    "exploradores de una pirámide en el desierto": ["desert"],
    "un faro en la costa con luces misteriosas": ["coast", "beach"],
    "una biblioteca donde los libros cobran vida": ["library"],
    "un ático lleno de juguetes antiguos": ["attic", "home"],
    "una carrera de karts hechos en casa": ["city", "park"],
    "espías que protegen un plan secreto de cumpleaños": ["home", "school"],
    "un concurso de cometas en el viento": ["park", "beach"],
    "una banda de música que prepara su primer concierto": ["school", "city"],
    "una noche de Halloween en el barrio": ["city", "home"],
    "una competencia de ajedrez con un rival tramposo": ["school", "library"],
    "un huerto mágico que crece de noche": ["garden"],
    "astronautas que encuentran un planeta de gelatina": ["moon"],
    "una tormenta de nieve y un perro perdido": ["snow", "home"],
    "un circo que llega al pueblo": ["park", "city"],
    "un concurso de inventos locos": ["classroom", "school"],
    "un mapa del tesoro escondido en la escuela": ["school", "classroom"],
    "una carrera de natación en la playa": ["beach", "coast"],
}

PLACES = ["garden", "playground", "park", "classroom", "home", "school", "forest", "coast", "beach", "desert",
          "snow", "library", "attic", "museum", "moon", "city"]
PROPS = ["ball", "compass", "drawing", "key", "letter", "lunch", "musicbox", "plant", "trophy", "map", "mirror",
         "radio", "clock", "robot"]
ACTIONS = ["hook", "intro", "walk", "run", "chase", "talk", "think", "react", "sad", "argue", "decide", "discover",
           "inspect", "flashlight", "point", "kick", "give", "help", "group", "hug", "celebrate", "grow", "meet", "pet",
           "power", "adultin", "cliff", "lesson",
           "twist:crash", "twist:lights", "twist:countdown", "twist:glow", "twist:footsteps", "twist:eyes",
           "twist:voice", "twist:star", "twist:map", "twist:clock", "twist:compass"]
WHO = ["h", "f", "k", "a"]

_LINE = {
    "type": "object", "additionalProperties": False, "required": ["text", "action", "who", "place"],
    "properties": {
        "text": {"type": "string", "description": "One short narrated sentence (max ~14 words)."},
        "action": {"type": "string", "enum": ACTIONS},
        "who": {"type": "string", "enum": WHO, "description": "Character on screen / speaking: h hero, f friend, k third kid, a adult"},
        "place": {"type": "string", "enum": PLACES},
    },
}
_PERSON = {"type": "object", "additionalProperties": False, "required": ["name", "gender"],
           "properties": {"name": {"type": "string"}, "gender": {"type": "string", "enum": ["m", "f"]}}}

SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["title", "summary", "trend", "prop", "hero", "friend", "kid", "adult", "lesson", "parts"],
    "properties": {
        "title": {"type": "string", "description": "Series title without 'Parte N', max 60 chars"},
        "summary": {"type": "string", "description": "One-sentence summary of the whole plot (used to avoid repeats)"},
        "prop": {"type": "string", "enum": PROPS, "description": "The one object that matters most in the story"},
        "hero": _PERSON, "friend": _PERSON, "kid": _PERSON, "adult": _PERSON,
        "trend": {"type": "string", "description": "The trending topic the story is built on, or empty string if the THEME was used"},
        "lesson": {"type": "string", "description": "Short moral for the end of part 3, or empty string if none"},
        "parts": {"type": "array", "description": "Exactly 3 parts", "items": {
            "type": "object", "additionalProperties": False, "required": ["lines", "recap"],
            "properties": {
                "recap": {"type": "string", "description": "Part 2/3: one sentence recapping the previous part. Part 1: empty."},
                "lines": {"type": "array", "items": _LINE, "description": "11-14 lines"},
            }}},
    },
}

SYSTEM = """You write original 3-part stories for animated YouTube Shorts for kids and families, in neutral Latin American Spanish.
The video is a 3D animation with blocky kid characters (like Roblox). Each line is narrated aloud and shown on screen.

Rules:
- The story must really be about the given THEME: its world, its stakes, its problem. Not a generic "find a strange object behind a wall" mystery.
- Do NOT reuse any plot listed under "Recent stories". Different problem, different twist, different ending.
- Part 1 opens with a hook (a question or surprising line) and ends on a cliffhanger. Part 2 raises the stakes and ends on a cliffhanger. Part 3 resolves everything with a satisfying, surprising ending.
- Each part: 11-14 short lines (max ~14 words each), spoken style, one idea per line, about 40-45 seconds read aloud.
- First line of each part uses action "hook". Last line of parts 1 and 2 uses action "cliff" and ends with "¿...? Parte 2." / "Parte 3.". Last line of part 3 uses "lesson" if there is a lesson, otherwise "celebrate".
- Use "talk" (hero speaks), and set who=f / k / a for lines where the friend, third kid or adult speaks; put spoken words in «comillas».
- Use 1-2 "twist:..." actions per part at surprising moments. Use places only from the list that fit the theme; a part can move to a second place.
- Give the 4 characters fresh, varied Spanish names (not Sofía, Leo, Mateo or Luna). The adult can be a coach, a captain, a grandma, a zookeeper... fitting the theme.
- Family-friendly: suspense and humor yes; violence, weapons used on living beings, gore or real brands no. Original characters only, no copyrighted ones.
- The title must make people curious and mention the theme.
- If "Trending now" topics are given: pick the ONE that kids and families would find most exciting and that can safely inspire
  a kids' story (a sport, a game, an animal, a holiday, a science or space event, a movie-style idea...). Build the story's world
  around it and write it in "trend". Never use real people's names, real brands, politics, crime, accidents, deaths, disasters,
  wars or anything sad or scary as the topic. If none fits, ignore them, use the THEME and leave "trend" empty."""


def recent_ai(series_list: list[dict]) -> tuple[list[str], list[str]]:
    """(themes, 'title: summary' lines) of recent AI stories, newest first, without duplicates."""
    themes, plots, seen = [], [], set()
    for sr in series_list:
        if sr.get("kind") != "ai" or sr.get("key") in seen:
            continue
        seen.add(sr.get("key"))
        themes.append(sr.get("theme", ""))
        plots.append(f"{sr.get('title', '')}: {sr.get('summary', '')}")
    return themes, plots


def pick_theme(recent_themes: list[str], rng: random.Random | None = None) -> str:
    r = rng or random.Random(time.time_ns())
    blocked = set(recent_themes[: len(THEMES) - 5])
    choices = [t for t in THEMES if t not in blocked] or list(THEMES)
    return r.choice(choices)


def _validate(d: dict) -> None:
    parts = d.get("parts") or []
    if len(parts) < 3 or any(len(p.get("lines") or []) < 6 for p in parts[:3]):
        raise ValueError("historia incompleta (faltan partes o escenas)")


def new_series(client, model: str, recent_series: list[dict], guard=None, lessons: bool = True,
               rng: random.Random | None = None, trending: list[str] | None = None) -> dict:
    """Ask Claude for a new 3-part story and return a series spec (kind 'ai') with the whole story inside."""
    r = rng or random.Random(time.time_ns())
    themes, plots = recent_ai(recent_series)
    theme = pick_theme(themes, r)
    user = (f"THEME: {theme}\nPlaces that fit this theme: {', '.join(THEMES[theme])} (you may also use others from the list if they fit).\n"
            f"Lesson: {'include a short, natural moral at the end of part 3' if lessons else 'no moral; pure adventure (lesson = empty string)'}.\n"
            "Recent stories (do NOT repeat these plots):\n- " + "\n- ".join(plots[:30] or ["(none)"]))
    trending = [t.strip() for t in (trending or []) if t and t.strip()][:25]
    if trending:   # what people search and watch right now; the model picks a family-safe one or falls back to THEME
        user += ("\nTrending now (Google Trends / YouTube, pick at most one, only if family-safe):\n- " + "\n- ".join(trending)
                 + "\nIf you use a trend, choose the places that fit it from the full list.")
    if guard:
        guard.reserve(0.25, "Claude story")
    kwargs = dict(model=model, max_tokens=16000, system=SYSTEM, messages=[{"role": "user", "content": user}],
                  output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}})
    try:   # server-side fallback if the main model declines (opt-in beta)
        resp = client.beta.messages.create(betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kwargs)
    except TypeError:
        resp = client.messages.create(**kwargs)
    if resp.stop_reason == "refusal":
        raise RuntimeError("El modelo rechazó el tema de la historia.")
    if guard:
        from ..budget import claude_cost
        guard.record("anthropic", claude_cost(model, resp.usage), model)
    text = next(b.text for b in resp.content if b.type == "text")
    d = json.loads(text)
    _validate(d)
    key = f"ai · {d['title']} · {r.randint(1000, 9999)}"
    trend = (d.get("trend") or "").strip()
    return {"kind": "ai", "theme": f"tendencia: {trend}" if trend else theme, "trend": trend, "title": d["title"], "summary": d["summary"], "prop": d["prop"],
            "hero": d["hero"], "friend": d["friend"], "kid": d["kid"], "adult": d["adult"],
            "lesson": d["lesson"].strip(), "parts": d["parts"][:3], "lang": "es",
            "seed": r.randint(1, 99999), "key": key}


def episode(spec: dict, n: int) -> Script:
    """Script for part n (1..3) of an AI-written series."""
    part = spec["parts"][n - 1]
    names = {"h": spec["hero"]["name"], "f": spec["friend"]["name"], "k": spec["kid"]["name"], "a": spec["adult"]["name"]}
    lines = list(part["lines"])
    recap = (part.get("recap") or "").strip()
    if n > 1 and recap:
        lines.insert(1, {"text": recap, "action": "think", "who": "h", "place": lines[0]["place"]})
    scenes = []
    for ln in lines:
        t = ln["text"].strip()
        if not t:
            continue
        t = t[0].upper() + t[1:]
        act = ln["action"] if ln["action"] in ACTIONS else "think"
        if act == "lesson" and not spec.get("lesson"):
            act = "celebrate"
        who = ln.get("who") if ln.get("who") in WHO else "h"
        place = ln.get("place") if ln.get("place") in PLACES else lines[0].get("place", "park")
        if act in ("talk",) and who != "h":
            act = {"f": "talkf", "k": "talkk", "a": "talka"}[who]
        mood = "calm" if act in ("intro", "walk", "group", "hug", "give", "help", "grow", "lesson") else (
            "tense" if act in ("react", "argue", "run", "chase") or act.startswith("twist")
            else "wonder" if act in ("celebrate", "power") else "mystery")
        scenes.append(Scene(t, "kids adventure", mood, f"{act}@{who}", place))
    first_place = scenes[0].place if scenes else "park"
    base = spec["title"].strip()
    title = f"{base} | Parte {n}"
    tags = ["#Shorts", "#historias", "#animacion", "#cuentosinfantiles", f"#Parte{n}"]
    lesson = spec.get("lesson") or None
    desc = (f"{base} — Parte {n} de 3. Una historia animada original para toda la familia."
            + (f"\n\nEnseñanza: {lesson}" if n == 3 and lesson else ""))
    anim = {"set": first_place, "prop": spec.get("prop", "compass"), "twist": "glow", "note_text": None,
            "hero": spec["hero"], "friend": spec["friend"], "kid3": spec["kid"], "adult": spec["adult"],
            "episode": n, "parts": 3, "seed": spec["seed"], "lesson": lesson if n == 3 else None}
    return Script(topic=f"{spec['key']} · p{n}", title=title[:95], hook=scenes[0].narration if scenes else base,
                  scenes=scenes, description=desc + "\n\n" + " ".join(tags), hashtags=tags,
                  keywords=[names["h"], names["f"], names["k"]], language="es", provider="claude-story", anim=anim)
