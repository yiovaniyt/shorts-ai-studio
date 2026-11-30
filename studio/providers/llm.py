"""Script writers. Swap providers by implementing `ScriptProvider.write()`."""
from __future__ import annotations

import json
import random
import re
from dataclasses import dataclass, field

from ..budget import BudgetGuard, claude_cost


@dataclass
class Scene:
    narration: str
    visual_query: str          # English search query for stock footage / image prompt
    mood: str = "mystery"
    anim: str | None = None    # 3D action (optionally "action:fx"), e.g. hook|intro|discover|twist:lights|portal|meet|cliff
    place: str | None = None   # 3D set for this scene (series can travel between places)


@dataclass
class Script:
    topic: str
    title: str
    hook: str
    scenes: list[Scene]
    description: str
    hashtags: list[str]
    keywords: list[str] = field(default_factory=list)   # words to highlight in captions
    language: str = "es"
    provider: str = "template"
    anim: dict = field(default_factory=dict)   # 3D: {"set", "prop", "twist", "note_text", "hero": {"name","gender"}}

    @property
    def narration(self) -> str:
        return " ".join(s.narration.strip() for s in self.scenes)

    def to_dict(self) -> dict:
        d = self.__dict__.copy()
        d["scenes"] = [s.__dict__ for s in self.scenes]
        return d

    @classmethod
    def from_dict(cls, d: dict) -> "Script":
        d = dict(d)
        d["scenes"] = [Scene(**s) for s in d["scenes"]]
        return cls(**d)


SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["topic", "title", "hook", "scenes", "description", "hashtags", "keywords"],
    "properties": {
        "topic": {"type": "string", "description": "Short unique topic label (3-8 words)"},
        "title": {"type": "string", "description": "YouTube title, max 90 chars, no clickbait lies"},
        "hook": {"type": "string", "description": "The first sentence, spoken in the first 3 seconds"},
        "scenes": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["narration", "visual_query", "mood"],
                "properties": {
                    "narration": {"type": "string"},
                    "visual_query": {"type": "string", "description": "2-5 English words to search vertical stock footage"},
                    "mood": {"type": "string", "enum": ["mystery", "epic", "calm", "funny", "tense", "wonder"]},
                },
            },
        },
        "description": {"type": "string"},
        "hashtags": {"type": "array", "items": {"type": "string"}},
        "keywords": {"type": "array", "items": {"type": "string"}, "description": "6-12 important words from the narration to highlight"},
    },
}

SYSTEM = """You write original scripts for vertical YouTube Shorts.
Rules:
- 100% original story or explanation. Never retell another creator's video, never use real people's private info, no copyrighted characters.
- The first scene's first sentence is the hook: a question or a surprising statement that makes people keep watching. It must be paid off by the end.
- Short sentences, spoken style, one idea per scene, 6-10 scenes. Build curiosity, give a twist, end with a line that loops or invites the next part.
- No false claims presented as facts. If it is fiction, keep it clearly a story.
- Family-friendly: suspense yes, gore or real-world harm no.
- Hashtags: 3-6, always include #Shorts.
Write everything (except visual_query) in the requested language."""


class ScriptProvider:
    name = "base"

    def write(self, theme: str, language: str, seconds: int, avoid: list[str], inspiration: list[str]) -> Script:
        raise NotImplementedError


class ClaudeScriptProvider(ScriptProvider):
    name = "claude"

    def __init__(self, api_key: str, model: str, guard: BudgetGuard | None):
        import anthropic

        self.client = anthropic.Anthropic(api_key=api_key)
        self.model, self.guard = model, guard

    def write(self, theme, language, seconds, avoid, inspiration):
        words = int(seconds * (2.5 if language == "es" else 2.6))
        lang = "Spanish (neutral Latin American)" if language == "es" else "English"
        user = (
            f"Channel theme: {theme}\nLanguage: {lang}\nTarget length: about {seconds} seconds (~{words} spoken words total).\n"
            f"Do NOT repeat or closely resemble any of these previous topics:\n- " + "\n- ".join(avoid[:60] or ["(none)"]) +
            "\nTrending ideas you may draw inspiration from (create something original, do not copy):\n- " + "\n- ".join(inspiration[:15] or ["(none)"])
        )
        if self.guard:
            self.guard.reserve(0.08, "Claude script")
        kwargs = dict(
            model=self.model,
            max_tokens=16000,
            system=SYSTEM,
            messages=[{"role": "user", "content": user}],
            output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
        )
        try:
            # Server-side fallback if the main model declines (opt-in beta).
            resp = self.client.beta.messages.create(betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kwargs)
        except TypeError:
            resp = self.client.messages.create(**kwargs)
        if resp.stop_reason == "refusal":
            raise RuntimeError("El modelo rechazó el tema; prueba otra temática.")
        if self.guard:
            self.guard.record("anthropic", claude_cost(self.model, resp.usage), self.model)
        text = next(b.text for b in resp.content if b.type == "text")
        d = json.loads(text)
        d["scenes"] = [Scene(**s) for s in d["scenes"]]
        return Script(language=language, provider=f"claude:{self.model}", **d)


class TemplateScriptProvider(ScriptProvider):
    """Offline writer used for demos/tests when no API key is set. Deterministic per seed."""
    name = "template"

    ES = [
        ("El bosque que nadie se atreve a visitar", "forest", [
            ("¿Por qué nadie entra a este bosque después de las seis?", "dark forest fog", "mystery"),
            ("En un pueblo pequeño, todos tienen la misma regla: al bosque, solo de día.", "small village sunset", "calm"),
            ("Una noche, Sofía vio una luz azul moviéndose entre los árboles.", "blue light forest night", "mystery"),
            ("La siguió, paso a paso, hasta un claro lleno de piedras brillantes.", "glowing stones night", "wonder"),
            ("Las piedras formaban un camino… que no aparecía en ningún mapa.", "old map candle", "tense"),
            ("Al final del camino había una puerta antigua, en medio de la nada.", "ancient door forest", "mystery"),
            ("Sofía tocó la puerta. Y desde adentro, alguien tocó de vuelta.", "door knock dark", "tense"),
            ("¿Quién vive del otro lado? Mañana lo descubrimos.", "forest moon night", "mystery"),
        ]),
        ("La ciudad perdida bajo el océano", "ocean", [
            ("¿Y si te dijera que hay una ciudad entera bajo el mar?", "underwater ocean blue", "wonder"),
            ("Un buzo llamado Leo bajó más profundo que nunca.", "scuba diver deep", "calm"),
            ("A cuarenta metros, la arena se abrió y apareció una torre.", "underwater ruins", "mystery"),
            ("Tenía ventanas… y una de ellas estaba encendida.", "light window night", "tense"),
            ("Leo se acercó y vio dibujos de peces que no existen.", "strange fish deep sea", "wonder"),
            ("Entonces su linterna se apagó.", "darkness water", "tense"),
            ("Y en la oscuridad, la torre empezó a brillar más fuerte.", "glowing underwater", "mystery"),
            ("¿Qué despertó Leo? Comenta tu teoría.", "ocean waves night", "mystery"),
        ]),
    ]
    EN = [
        ("The forest nobody dares to enter", "forest", [
            ("Why does nobody enter this forest after six?", "dark forest fog", "mystery"),
            ("In a tiny town, everyone follows one rule: the forest is for daytime only.", "small village sunset", "calm"),
            ("One night, Sofia saw a blue light moving between the trees.", "blue light forest night", "mystery"),
            ("She followed it to a clearing full of glowing stones.", "glowing stones night", "wonder"),
            ("The stones made a path that wasn't on any map.", "old map candle", "tense"),
            ("At the end stood an ancient door in the middle of nowhere.", "ancient door forest", "mystery"),
            ("Sofia knocked. And from the other side, someone knocked back.", "door knock dark", "tense"),
            ("Who lives on the other side? Find out tomorrow.", "forest moon night", "mystery"),
        ]),
    ]

    def __init__(self, seed: int | None = None):
        self.rng = random.Random(seed)

    def write(self, theme, language, seconds, avoid, inspiration):
        pool = self.ES if language == "es" else self.EN
        fresh = [p for p in pool if p[0] not in avoid] or pool
        title, tag, scenes = self.rng.choice(fresh)
        sc = [Scene(n, q, m) for n, q, m in scenes]
        kws = sorted({w.strip("¿?¡!.,…") for s in scenes for w in s[0].split() if len(w.strip("¿?¡!.,…")) >= 6})[:10]
        tags = ["#Shorts", "#misterio" if language == "es" else "#mystery", "#historias" if language == "es" else "#story", f"#{tag}"]
        desc = (f"{title}. Una historia original de misterio." if language == "es" else f"{title}. An original mystery story.") + "\n\n" + " ".join(tags)
        return Script(topic=title, title=title, hook=scenes[0][0], scenes=sc, description=desc, hashtags=tags,
                      keywords=kws, language=language, provider="template")


STOP = {"para", "pero", "como", "with", "that", "this", "from", "nadie", "nobody"} - {"nadie", "nobody"}


def normalize(text: str) -> set[str]:
    """Word roots (first 5 letters) of meaningful words, so 'visita'/'visitar' match."""
    return {w[:5] for w in re.findall(r"[a-záéíóúñü0-9]+", text.lower()) if len(w) > 3 and w not in STOP}


def too_similar(topic: str, previous: list[str], threshold: float = 0.6) -> bool:
    a = normalize(topic)
    for p in previous:
        b = normalize(p)
        if len(a) >= 2 and len(b) >= 2 and len(a & b) / min(len(a), len(b)) >= threshold:
            return True
    return False
