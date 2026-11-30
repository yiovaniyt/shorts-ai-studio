"""Free offline story generator (no API key). Combines heroes, places, mysterious objects and twists
into thousands of original, family-friendly mystery shorts with a 3-second hook and a cliffhanger.
Every scene also carries an English visual query and a mood for the visual providers."""
from __future__ import annotations

import random
import time

from .llm import Scene, Script, ScriptProvider, too_similar

HEROES = {
    "es": [("Sofía", "f"), ("Leo", "m"), ("Mateo", "m"), ("Luna", "f"), ("Tomás", "m"), ("Valeria", "f"),
           ("Diego", "m"), ("Camila", "f"), ("Nico", "m"), ("Ana", "f")],
    "en": [("Sofia", "f"), ("Leo", "m"), ("Max", "m"), ("Luna", "f"), ("Tom", "m"), ("Mia", "f"),
           ("Noah", "m"), ("Emma", "f"), ("Nico", "m"), ("Ava", "f")],
}

# (key, es name, es "in" phrase, en name, en "in" phrase, visual query, opening mood)
PLACES = [
    ("lighthouse", "el faro abandonado", "en el faro abandonado", "the abandoned lighthouse", "in the abandoned lighthouse", "old lighthouse night sea", "mystery"),
    ("library", "la biblioteca antigua", "en la biblioteca antigua", "the old library", "in the old library", "old library books candle", "mystery"),
    ("attic", "el ático de la abuela", "en el ático de la abuela", "grandma's attic", "in grandma's attic", "dusty attic window light", "mystery"),
    ("forest", "el bosque de niebla", "en el bosque de niebla", "the foggy forest", "in the foggy forest", "foggy forest trees", "mystery"),
    ("desert", "el pueblo del desierto", "en el pueblo del desierto", "the desert town", "in the desert town", "desert town sunset", "calm"),
    ("snow", "la aldea de la nieve", "en la aldea de la nieve", "the snowy village", "in the snowy village", "snowy village night", "calm"),
    ("ocean", "la playa de las conchas", "en la playa de las conchas", "the seashell beach", "on the seashell beach", "beach waves sunset", "wonder"),
    ("museum", "el museo de noche", "en el museo de noche", "the museum at night", "in the museum at night", "museum hall night", "tense"),
    ("park", "el parque de diversiones cerrado", "en el parque de diversiones cerrado", "the closed amusement park", "in the closed amusement park", "empty amusement park night", "tense"),
    ("space", "la base lunar", "en la base lunar", "the moon base", "at the moon base", "moon surface space stars", "wonder"),
    ("school", "la escuela vacía", "en la escuela vacía", "the empty school", "in the empty school", "empty school hallway", "tense"),
    ("city", "la ciudad dormida", "en la ciudad dormida", "the sleeping city", "in the sleeping city", "city night lights window", "mystery"),
]

# (key, es with article, es gender, en, visual query)
OBJECTS = [
    ("compass", "una brújula dorada", "f", "a golden compass", "golden compass close up"),
    ("musicbox", "una caja de música", "f", "a music box", "vintage music box"),
    ("mirror", "un espejo antiguo", "m", "an old mirror", "antique mirror reflection"),
    ("radio", "una radio vieja", "f", "an old radio", "vintage radio glowing"),
    ("map", "un mapa que brillaba", "m", "a glowing map", "old treasure map candle"),
    ("key", "una llave de cristal", "f", "a crystal key", "crystal key light"),
    ("letter", "una carta sin remitente", "f", "a letter with no sender", "old letter envelope"),
    ("clock", "un reloj que andaba al revés", "m", "a clock running backwards", "old clock gears"),
    ("robot", "un pequeño robot dormido", "m", "a tiny sleeping robot", "small toy robot glowing eyes"),
    ("door", "una puerta diminuta", "f", "a tiny door", "tiny door in wall"),
]

# 3D twist effect for each twist line (same order in both languages)
TWIST_FX = ["note", "lights", "voice", "glow", "mirror", "date", "countdown", "footsteps"]

TWISTS = {
    "es": [
        ("Y en la última página estaba escrito su nombre… con su propia letra.", "handwriting notebook close up", "tense"),
        ("Cuando lo tocó, todas las luces del lugar se encendieron a la vez.", "lights turning on dark room", "wonder"),
        ("De adentro salió una voz que dijo: «Por fin llegaste».", "dark doorway glow", "tense"),
        ("Y marcaba un lugar que no aparece en ningún mapa del mundo.", "old map close up", "mystery"),
        ("En su reflejo, alguien detrás le hacía señas… pero no había nadie.", "mirror reflection dark", "tense"),
        ("La fecha que mostraba era de mañana.", "calendar close up", "mystery"),
        ("Y empezó a contar hacia atrás: diez, nueve, ocho…", "countdown clock", "tense"),
        ("Entonces escuchó pasos que imitaban los suyos, uno por uno.", "footsteps floor dark", "tense"),
    ],
    "en": [
        ("And on the last page was their own name… in their own handwriting.", "handwriting notebook close up", "tense"),
        ("The moment they touched it, every light in the place turned on at once.", "lights turning on dark room", "wonder"),
        ("A voice from inside said: \"You finally came.\"", "dark doorway glow", "tense"),
        ("And it pointed to a place that isn't on any map in the world.", "old map close up", "mystery"),
        ("In the reflection, someone behind them waved… but no one was there.", "mirror reflection dark", "tense"),
        ("The date it showed was tomorrow.", "calendar close up", "mystery"),
        ("And it started counting down: ten, nine, eight…", "countdown clock", "tense"),
        ("Then they heard footsteps copying theirs, one by one.", "footsteps floor dark", "tense"),
    ],
}

HOOKS = {
    "es": ["¿Por qué nadie entra a {place} después del atardecer?", "Nadie debía encontrar lo que había {pin}.",
           "Lo que {hero} encontró {pin} cambió todo.", "Esto pasó de verdad {pin}… o eso dicen."],
    "en": ["Why does nobody go to {place} after sunset?", "Nobody was supposed to find what was {pin}.",
           "What {hero} found {pin} changed everything.", "This really happened {pin}… or so they say."],
}


class StoryForge(ScriptProvider):
    name = "storyforge"

    def __init__(self, seed: int | None = None):
        self.rng = random.Random(seed if seed is not None else time.time_ns())

    def _one(self, language: str):
        r = self.rng
        hero, g = r.choice(HEROES[language])
        place = r.choice(PLACES)
        obj = r.choice(OBJECTS)
        twist = r.choice(TWISTS[language])
        hook_t = r.choice(HOOKS[language])
        return hero, g, place, obj, twist, hook_t

    def write(self, theme, language, seconds, avoid, inspiration):
        language = language if language in ("es", "en") else "es"
        for _ in range(200):
            hero, g, place, obj, twist, hook_t = self._one(language)
            sc = self._build(language, hero, g, place, obj, twist, hook_t, seconds)
            if not too_similar(sc.topic, avoid):
                return sc
        return sc  # extremely unlikely; dedupe in the pipeline will try again

    def _build(self, lang, hero, g, place, obj, twist, hook_t, seconds) -> Script:
        key, es_place, es_in, en_place, en_in, pq, pmood = place
        okey, es_obj, og, en_obj, oq = obj
        tw, tq, tmood = twist
        if lang == "es":
            pron = "ella" if g == "f" else "él"
            sola = "sola" if g == "f" else "solo"
            obj_short = es_obj.split(" ", 1)[1]
            it = "la" if og == "f" else "lo"
            hook = hook_t.format(place=es_place, pin=es_in, hero=hero)
            lines = [
                (hook, pq, pmood),
                (f"{hero} siempre escuchaba historias raras sobre ese lugar.", pq.split()[0] + " " + pq.split()[1] + " day", "calm"),
                (f"Una noche, {pron} fue {sola} con una linterna.", "flashlight dark night", "mystery"),
                (f"Detrás de una pared floja encontró {es_obj}.", oq, "wonder"),
                (f"Al principio parecía normal… hasta que {it} miró de cerca.", oq, "mystery"),
                (tw, tq, tmood),
                (f"{hero} quiso correr, pero algo {'la' if g == 'f' else 'lo'} detuvo.", "running dark corridor", "tense"),
                ("¿Qué significaba todo esto? Parte dos muy pronto.", pq, "mystery"),
            ]
            obj_def = ("la " if es_obj.startswith("una ") else "el ") + obj_short
            title = f"{hero} y {obj_def} {es_in}"
            topic = f"{hero} · {obj_short} · {key}"
            tags = ["#Shorts", "#misterio", "#historias", "#suspenso"]
            desc = f"{hero} encuentra {es_obj} {es_in}. Una historia original de misterio para toda la familia. ¿Qué crees que pasará en la Parte 2?"
            kws = [hero, obj_short.split()[0], es_place.split()[-1], "nadie", "noche", "nombre", "voz", "mañana"]
        else:
            pron = "she" if g == "f" else "he"
            hook = hook_t.format(place=en_place, pin=en_in, hero=hero)
            lines = [
                (hook, pq, pmood),
                (f"{hero} had always heard strange stories about that place.", pq.split()[0] + " " + pq.split()[1] + " day", "calm"),
                (f"One night, {pron} went alone with a flashlight.", "flashlight dark night", "mystery"),
                (f"Behind a loose wall, {pron} found {en_obj}.", oq, "wonder"),
                ("At first it looked normal… until a closer look.", oq, "mystery"),
                (tw, tq, tmood),
                (f"{hero} wanted to run, but something stopped {('her' if g == 'f' else 'him')}.", "running dark corridor", "tense"),
                ("What did it all mean? Part two coming soon.", pq, "mystery"),
            ]
            title = f"{hero} and {en_obj.replace('a ', 'the ', 1).replace('an ', 'the ', 1)}"
            topic = f"{hero} · {okey} · {key}"
            tags = ["#Shorts", "#mystery", "#story", "#suspense"]
            desc = f"{hero} finds {en_obj} {en_in}. An original family-friendly mystery. What happens in Part 2?"
            kws = [hero, en_obj.split()[-1], en_place.split()[-1], "nobody", "night", "name", "voice", "tomorrow"]
        actions = ["hook", "intro", "flashlight", "discover", "inspect", "twist", "run", "cliff"]
        lines = [(n, q, m, a) for (n, q, m), a in zip(lines, actions)]
        if seconds >= 40:   # longer cut: two extra suspense beats
            if lang == "es":
                extra1 = (self.rng.choice(["El viento sopló y algo crujió muy cerca.", "De pronto, la linterna parpadeó dos veces.",
                                           "Cada paso sonaba más fuerte que el anterior."]), "dark night wind", "tense", "flashlight")
                extra2 = (self.rng.choice(["Tenía símbolos que nunca había visto en ningún libro.", "Estaba tibio… como si alguien acabara de tocarlo.",
                                           "Y debajo tenía grabada una fecha muy extraña."]), oq, "mystery", "inspect")
            else:
                extra1 = (self.rng.choice(["The wind blew and something creaked very close.", "Suddenly, the flashlight flickered twice.",
                                           "Every step sounded louder than the last."]), "dark night wind", "tense", "flashlight")
                extra2 = (self.rng.choice(["It had symbols they had never seen in any book.", "It was warm… as if someone had just touched it.",
                                           "And underneath, a very strange date was carved."]), oq, "mystery", "inspect")
            lines = lines[:3] + [extra1] + lines[3:5] + [extra2] + lines[5:]
        friend_name, fg = self.rng.choice([h for h in HEROES[lang] if h[0] != hero])
        if seconds >= 44:   # the friend speaks (lip-synced in 3D) and curiosity wins
            if lang == "es":
                shout = (f"{friend_name} le gritó: «¡No lo toques!»", "kids shouting", "tense", "talkf")
                but = ("Pero la curiosidad fue más fuerte.", oq, "mystery", "inspect")
            else:
                shout = (f"{friend_name} shouted: \"Don't touch it!\"", "kids shouting", "tense", "talkf")
                but = ("But curiosity was stronger.", oq, "mystery", "inspect")
            idx = next(i for i, l in enumerate(lines) if l[3] == "discover") + 1
            lines = lines[:idx] + [shout, but] + lines[idx:]
            fl = next(i for i, l in enumerate(lines) if l[3] == "flashlight")
            together = (f"Una noche, {hero} y {friend_name} fueron con una linterna." if lang == "es"
                        else f"One night, {hero} and {friend_name} went with a flashlight.")
            lines[fl] = (together,) + tuple(lines[fl][1:])
        if seconds < 38:   # shorter cut for 30-35 s
            lines = [lines[0], lines[2], lines[3], lines[5], lines[7]]
        scenes = [Scene(n, q, m, a) for n, q, m, a in lines]
        fx = TWIST_FX[TWISTS[lang].index(twist)]
        note = {"note": hero, "date": "MAÑANA" if lang == "es" else "TOMORROW"}.get(fx)
        anim = {"set": key, "prop": okey, "twist": "note" if fx == "date" else ("lights" if fx == "lights" else fx),
                "note_text": note, "hero": {"name": hero, "gender": g}, "friend": {"name": friend_name, "gender": fg}}
        return Script(topic=topic, title=title[:90], hook=scenes[0].narration, scenes=scenes, description=desc + "\n\n" + " ".join(tags),
                      hashtags=tags, keywords=kws, language=lang, provider="storyforge", anim=anim)
