"""SeriesForge: free offline writer of 3-part story series (Part 1 → Part 2 → Part 3 with a happy ending).
Six genres with their own arcs, combined with heroes, friends, places and objects → hundreds of different series.
The same characters (same 'seed') appear in every part; each part can move to a new place."""
from __future__ import annotations

import random
import time

from .llm import Scene, Script
from .storyforge import HEROES, OBJECTS, PLACES

# Each line: (es, en, action[:fx], where)  where = "A" (first place) | "B" (second place)
# Placeholders: {h} hero, {f} friend, {pA}/{pB} place names, {inA}/{inB} "in the place", {o} object (indefinite),
# {od} object (definite), {on} object noun, {lo} object pronoun (lo/la), {ella} hero pronoun, {la} hero object pronoun.
GENRES = {
    "mystery": [
        [  # Part 1
            ("¿Por qué nadie entra a {pA} después del atardecer?", "Why does nobody go to {pA} after sunset?", "hook", "A"),
            ("{h} y {f} siempre escuchaban historias raras sobre ese lugar.", "{h} and {f} always heard strange stories about that place.", "intro", "A"),
            ("Una noche, fueron con una linterna.", "One night, they went with a flashlight.", "flashlight", "A"),
            ("Algo crujió muy cerca.", "Something creaked very close.", "flashlight", "A"),
            ("Detrás de una pared floja, {h} encontró {o}.", "Behind a loose wall, {h} found {o}.", "discover", "A"),
            ("{f} gritó: «¡No {lo} toques!»", "{f} shouted: \"Don't touch it!\"", "talkf", "A"),
            ("Pero la curiosidad fue más fuerte.", "But curiosity was stronger.", "inspect", "A"),
            ("Cuando {h} {lo} tocó, todas las luces se encendieron.", "When {h} touched it, every light turned on.", "twist:lights", "A"),
            ("Y una voz dijo: «Por fin llegaste».", "And a voice said: \"You finally came.\"", "run", "A"),
            ("¿De quién era esa voz?", "Whose voice was that?", "cliff", "A"),
        ],
        [  # Part 2
            ("Lo que pasó después, nadie lo esperaba.", "What happened next, nobody expected.", "hook", "A"),
            ("{od} empezó a brillar y a temblar.", "The {on} started to glow and shake.", "inspect", "A"),
            ("Su luz los guió, paso a paso, hasta {pB}.", "Its light guided them, step by step, to {pB}.", "walk", "B"),
            ("No había nadie… solo huellas brillantes.", "Nobody was there… only glowing footprints.", "twist:footsteps", "B"),
            ("Las siguieron, paso a paso.", "They followed them, step by step.", "flashlight", "B"),
            ("Al final, alguien con capucha los esperaba.", "At the end, someone in a hood was waiting.", "meet", "B"),
            ("{f} susurró: «Vámonos de aquí».", "{f} whispered: \"Let's get out of here.\"", "talkf", "B"),
            ("Pero el encapuchado dijo: «Necesito su ayuda».", "But the hooded figure said: \"I need your help.\"", "meet", "B"),
            ("¿Quién era y qué quería?", "Who was it, and what did it want?", "cliff", "B"),
        ],
        [  # Part 3
            ("Hoy por fin sabrán quién era el encapuchado.", "Today you'll finally know who the hooded figure was.", "hook", "B"),
            ("Se quitó la capucha, despacito…", "It slowly pulled back the hood…", "meet", "B"),
            ("¡Era el guardián de {od}!", "It was the guardian of the {on}!", "twist:glow", "B"),
            ("Les contó que {od} protegía {pB} desde hace cien años.", "The {on} had protected this place for a hundred years.", "talk", "B"),
            ("Pero alguien {lo} perdió, y sin {lo} todo se apagaba.", "But someone lost it, and without it everything was fading.", "talk", "B"),
            ("{h} entendió: había que devolverlo a su lugar.", "{h} understood: it had to go back where it belonged.", "inspect", "B"),
            ("Juntos corrieron hasta el centro del lugar.", "Together they ran to the very center.", "chase", "B"),
            ("Cuando {h} {lo} puso en su sitio, todo volvió a brillar.", "When {h} put it back, everything glowed again.", "power", "B"),
            ("¡Y ganaron un nuevo amigo para siempre!", "And they made a new friend forever!", "celebrate", "B"),
            ("¿Quieres otra aventura? ¡Suscríbete!", "Want another adventure? Subscribe!", "cliff", "B"),
        ],
    ],
    "robot": [
        [
            ("Este robot apareció solo en {pA}… y nadie sabe de dónde vino.", "This robot showed up alone {inA}… and nobody knows where from.", "hook", "A"),
            ("{h} y {f} jugaban como siempre.", "{h} and {f} were playing like always.", "intro", "A"),
            ("De repente escucharon un pitido raro.", "Suddenly they heard a strange beep.", "flashlight", "A"),
            ("Detrás de unas cajas había un robot diminuto.", "Behind some boxes was a tiny robot.", "discover", "A"),
            ("Tenía los ojos azules y estaba temblando.", "It had blue eyes and it was shaking.", "pet", "A"),
            ("{f} dijo: «Parece perdido».", "{f} said: \"It looks lost.\"", "talkf", "A"),
            ("En su espalda tenía un mensaje: «Llévame a casa».", "On its back was a message: \"Take me home.\"", "inspect", "A"),
            ("Entonces sus ojos se pusieron rojos…", "Then its eyes turned red…", "twist:glow", "A"),
            ("Y empezó a pitar cada vez más fuerte.", "And it beeped louder and louder.", "run", "A"),
            ("¿Qué le pasaba al robot?", "What was happening to the robot?", "cliff", "A"),
        ],
        [
            ("El robot tenía un secreto.", "The robot had a secret.", "hook", "A"),
            ("Proyectó un mapa brillante en el aire.", "It projected a glowing map in the air.", "pet", "A"),
            ("Lo siguieron por un camino secreto hasta {pB}.", "They followed it down a secret path to {pB}.", "walk", "B"),
            ("Ahí vivían cientos de robots… pero estaban dormidos.", "Hundreds of robots lived there… but they were asleep.", "intro", "B"),
            ("{f} susurró: «¿Qué pasó aquí?»", "{f} whispered: \"What happened here?\"", "talkf", "B"),
            ("El robot señaló una luz apagada.", "The robot pointed at a dead light.", "inspect", "B"),
            ("Una pantalla decía: energía en diez, nueve, ocho…", "A screen said: power in ten, nine, eight…", "twist:countdown", "B"),
            ("Tenían que llegar antes de que se acabara.", "They had to get there before it ran out.", "run", "B"),
            ("¿Lo lograrán?", "Will they make it?", "cliff", "B"),
        ],
        [
            ("Quedaban solo tres segundos.", "Only three seconds left.", "hook", "B"),
            ("{h} y {f} corrieron con todas sus fuerzas.", "{h} and {f} ran as fast as they could.", "chase", "B"),
            ("Encontraron el botón de encendido.", "They found the power button.", "discover", "B"),
            ("{f} gritó: «¡Ahora, {h}!»", "{f} shouted: \"Now, {h}!\"", "talkf", "B"),
            ("{h} lo presionó y una luz enorme lo cubrió todo.", "{h} pressed it and a huge light covered everything.", "power", "B"),
            ("Todos los robots despertaron al mismo tiempo.", "Every robot woke up at the same time.", "twist:lights", "B"),
            ("El pequeño robot encontró a su familia.", "The little robot found its family.", "pet", "B"),
            ("¡Y para darles las gracias, hicieron una fiesta!", "And to say thanks, they threw a party!", "celebrate", "B"),
            ("¿Quieres otra aventura? ¡Suscríbete!", "Want another adventure? Subscribe!", "cliff", "B"),
        ],
    ],
    "power": [
        [
            ("{h} nunca imaginó que {o} le daría un superpoder.", "{h} never imagined {o} would give a superpower.", "hook", "A"),
            ("Era un día normal en {pA}.", "It was a normal day {inA}.", "intro", "A"),
            ("Hasta que {h} encontró {o} brillando en el suelo.", "Until {h} found {o} glowing on the ground.", "discover", "A"),
            ("{f} le dijo: «¡Déjalo ahí!»", "{f} said: \"Leave it there!\"", "talkf", "A"),
            ("Pero {h} {lo} levantó…", "But {h} picked it up…", "inspect", "A"),
            ("Y empezó a flotar.", "And started to float.", "power", "A"),
            ("¡{h} podía volar!", "{h} could fly!", "twist:glow", "A"),
            ("Al principio fue divertido.", "At first it was fun.", "celebrate", "A"),
            ("Pero no podía bajar.", "But there was no way down.", "run", "A"),
            ("¿Cómo volverá al suelo?", "How will they get back down?", "cliff", "A"),
        ],
        [
            ("{h} seguía flotando y no sabía cómo parar.", "{h} kept floating with no way to stop.", "hook", "A"),
            ("Cada vez subía más y más alto.", "Higher and higher.", "power", "A"),
            ("{f} gritó: «¡Piensa en algo pesado!»", "{f} shouted: \"Think of something heavy!\"", "talkf", "A"),
            ("Voló sin control y aterrizó de golpe en {pB}.", "They flew out of control and crash-landed {inB}.", "power", "B"),
            ("Alguien {la} estaba observando.", "Someone was watching.", "intro", "B"),
            ("Un encapuchado salió de las sombras.", "A hooded figure stepped out of the shadows.", "meet", "B"),
            ("«Ese poder no es un juguete», dijo.", "\"That power is not a toy,\" it said.", "twist:voice", "B"),
            ("{h} y {f} intentaron escapar.", "{h} and {f} tried to escape.", "run", "B"),
            ("¿Quién es el encapuchado?", "Who is the hooded figure?", "cliff", "B"),
        ],
        [
            ("El encapuchado tenía una respuesta.", "The hooded figure had an answer.", "hook", "B"),
            ("Se quitó la capucha: ¡era un viejo maestro de héroes!", "It pulled back the hood: an old hero master!", "meet", "B"),
            ("Le enseñó a {h} a controlar su poder.", "The master taught {h} to control the power.", "talk", "B"),
            ("Primero, subir despacio…", "First, rise slowly…", "power", "B"),
            ("Luego, bajar con cuidado.", "Then, come down gently.", "inspect", "B"),
            ("¡Lo logró!", "Success!", "twist:lights", "B"),
            ("{f} gritó: «¡Eres increíble!»", "{f} shouted: \"You're amazing!\"", "talkf", "B"),
            ("Desde ese día, {h} usa su poder para ayudar a todos.", "Since that day, {h} uses that power to help everyone.", "celebrate", "B"),
            ("¿Quieres otra aventura? ¡Suscríbete!", "Want another adventure? Subscribe!", "cliff", "B"),
        ],
    ],
    "ghost": [
        [
            ("En {pA}, las luces se prenden solas cada noche.", "{inA}, the lights turn on by themselves every night.", "hook", "A"),
            ("{h} y {f} decidieron averiguar por qué.", "{h} and {f} decided to find out why.", "intro", "A"),
            ("Entraron con una linterna.", "They went in with a flashlight.", "flashlight", "A"),
            ("En el suelo aparecieron huellas brillantes.", "Glowing footprints appeared on the floor.", "twist:footsteps", "A"),
            ("Las huellas llevaban a una esquina oscura.", "The footprints led to a dark corner.", "flashlight", "A"),
            ("Ahí estaba {o}.", "There was {o}.", "discover", "A"),
            ("{f} dijo: «Esto no me gusta nada».", "{f} said: \"I don't like this at all.\"", "talkf", "A"),
            ("Entonces vieron unos ojos amarillos en la oscuridad.", "Then they saw yellow eyes in the dark.", "twist:eyes", "A"),
            ("¡Y corrieron!", "And they ran!", "run", "A"),
            ("¿De quién eran esos ojos?", "Whose eyes were those?", "cliff", "A"),
        ],
        [
            ("Los ojos los siguieron hasta casa.", "The eyes followed them home.", "hook", "A"),
            ("Al día siguiente, {h} y {f} volvieron.", "The next day, {h} and {f} went back.", "intro", "A"),
            ("Llevaban {od} para devolverlo.", "They brought the {on} back.", "inspect", "A"),
            ("Una figura con capucha apareció.", "A hooded figure appeared.", "meet", "A"),
            ("{f} tembló: «¿Q-quién eres?»", "{f} trembled: \"W-who are you?\"", "talkf", "A"),
            ("La figura respondió: «Solo quiero mi {on}».", "The figure answered: \"I just want my {on}.\"", "twist:voice", "A"),
            ("{h} se {lo} dio con cuidado.", "{h} handed it over carefully.", "inspect", "A"),
            ("Y la figura empezó a brillar.", "And the figure began to glow.", "twist:glow", "A"),
            ("¿Qué va a pasar?", "What will happen?", "cliff", "A"),
        ],
        [
            ("La figura brillante se quitó la capucha.", "The glowing figure pulled back the hood.", "hook", "A"),
            ("¡Era un fantasma… pero muy amable!", "It was a ghost… a very friendly one!", "meet", "A"),
            ("Llevaba años buscando su {on}.", "It had been looking for its {on} for years.", "talk", "A"),
            ("Sin él, no podía volver a su hogar.", "Without it, it couldn't go home.", "talk", "A"),
            ("Abrió un portal y los invitó a pasar.", "It opened a portal and invited them in.", "portal", "B"),
            ("Era el lugar más bonito que habían visto.", "It was the most beautiful place they had ever seen.", "intro", "B"),
            ("El fantasma les dio las gracias con una fiesta de luces.", "The ghost thanked them with a party of lights.", "celebrate", "B"),
            ("{f} dijo: «¡Volvamos mañana!»", "{f} said: \"Let's come back tomorrow!\"", "talkf", "B"),
            ("¿Quieres otra aventura? ¡Suscríbete!", "Want another adventure? Subscribe!", "cliff", "B"),
        ],
    ],
    "treasure": [
        [
            ("{h} encontró {o}… y marcaba un tesoro escondido.", "{h} found {o}… and it pointed to a hidden treasure.", "hook", "A"),
            ("Era una tarde aburrida en {pA}.", "It was a boring afternoon {inA}.", "intro", "A"),
            ("Bajo una piedra, {h} vio algo brillar.", "Under a rock, {h} saw something shine.", "discover", "A"),
            ("Era {o}, muy viejo y polvoriento.", "It was {o}, very old and dusty.", "inspect", "A"),
            ("De repente, dibujó un camino de estrellas.", "Suddenly, it drew a path of stars.", "twist:map", "A"),
            ("{f} dijo: «¡Es un mapa del tesoro!»", "{f} said: \"It's a treasure map!\"", "talkf", "A"),
            ("{h} pensó un momento…", "{h} thought for a moment…", "think", "A"),
            ("«¡Vamos a buscarlo!»", "\"Let's go find it!\"", "decide", "A"),
            ("Pero alguien los estaba mirando desde lejos.", "But someone was watching them from afar.", "react", "A"),
            ("¿Quién más quería el tesoro?", "Who else wanted the treasure?", "cliff", "A"),
        ],
        [
            ("La búsqueda del tesoro continúa.", "The treasure hunt continues.", "hook", "A"),
            ("El camino de estrellas los llevó hasta {pB}.", "The path of stars led them to {pB}.", "walk", "B"),
            ("{f} señaló el suelo: «¡Mira, huellas!»", "{f} pointed at the ground: \"Look, footprints!\"", "point", "B"),
            ("Alguien había llegado primero.", "Someone had gotten there first.", "twist:footsteps", "B"),
            ("{h} sacó {od} otra vez.", "{h} took out the {on} again.", "inspect", "B"),
            ("La flecha giró y giró…", "The arrow spun and spun…", "twist:compass", "B"),
            ("¡El tesoro estaba muy cerca!", "The treasure was really close!", "react", "B"),
            ("Y corrieron antes que el otro buscador.", "And they raced the other seeker.", "chase", "B"),
            ("¿Llegarán a tiempo?", "Will they make it in time?", "cliff", "B"),
        ],
        [
            ("Hoy por fin verán el tesoro.", "Today you'll finally see the treasure.", "hook", "B"),
            ("{h} y {f} llegaron sin aliento.", "{h} and {f} arrived out of breath.", "run", "B"),
            ("Ahí estaba el otro buscador… ¡era un niño perdido!", "There was the other seeker… a lost kid!", "meet", "B"),
            ("Llevaba días buscando el tesoro para su pueblo.", "He had searched for days to help his town.", "talk", "B"),
            ("{h} pensó: «Podemos buscarlo juntos».", "{h} thought: \"We can look for it together.\"", "think", "B"),
            ("Los tres cavaron… y encontraron un cofre brillante.", "The three dug… and found a shining chest.", "discover", "B"),
            ("¡Estaba lleno de estrellas doradas!", "It was full of golden stars!", "twist:star", "B"),
            ("Y lo compartieron con todo el pueblo.", "And they shared it with the whole town.", "give", "B"),
            ("El mejor tesoro fue hacer un amigo nuevo.", "The best treasure was a new friend.", "celebrate", "B"),
            ("¿Quieres otra aventura? ¡Suscríbete!", "Want another adventure? Subscribe!", "cliff", "B"),
        ],
    ],
    "time": [
        [
            ("Si este reloj se mueve, el tiempo va al revés.", "If this clock moves, time runs backwards.", "hook", "A"),
            ("{h} y {f} exploraban {pA}.", "{h} and {f} were exploring {pA}.", "intro", "A"),
            ("En un rincón encontraron {o}.", "In a corner they found {o}.", "discover", "A"),
            ("Hacía tic, tac… pero al revés.", "It went tick, tock… backwards.", "inspect", "A"),
            ("{f} dijo: «Dale cuerda, a ver qué pasa».", "{f} said: \"Wind it up, let's see.\"", "talkf", "A"),
            ("Cuando {h} lo giró, todo empezó a moverse hacia atrás.", "When {h} turned it, everything started moving backwards.", "twist:clock", "A"),
            ("Las hojas subían a los árboles.", "Leaves floated back up to the trees.", "react", "A"),
            ("¡Y ellos se estaban haciendo más pequeños!", "And they were getting smaller!", "run", "A"),
            ("¿Cómo detendrán el tiempo?", "How will they stop time?", "cliff", "A"),
        ],
        [
            ("El tiempo seguía corriendo al revés.", "Time kept running backwards.", "hook", "A"),
            ("{h} pensó rápido: «¡Hay que pararlo!»", "{h} thought fast: \"We have to stop it!\"", "think", "A"),
            ("{od} tenía grabado un lugar: {pB}.", "The {on} had a place engraved on it: {pB}.", "inspect", "A"),
            ("Corrieron hasta allá sin parar.", "They ran there without stopping.", "walk", "B"),
            ("Ahí, una torre tenía un hueco del mismo tamaño.", "There, a tower had a hole the same size.", "point", "B"),
            ("Pero las agujas giraban cada vez más rápido.", "But the hands spun faster and faster.", "twist:countdown", "B"),
            ("{f} gritó: «¡Ya casi no queda tiempo!»", "{f} shouted: \"We're almost out of time!\"", "talkf", "B"),
            ("{h} tomó aire y saltó.", "{h} took a breath and jumped.", "decide", "B"),
            ("¿Lo logrará?", "Will it work?", "cliff", "B"),
        ],
        [
            ("Último segundo… ¡ahora o nunca!", "Last second… now or never!", "hook", "B"),
            ("{h} puso {od} en la torre.", "{h} put the {on} in the tower.", "inspect", "B"),
            ("Una luz enorme lo cubrió todo.", "A huge light covered everything.", "power", "B"),
            ("Las agujas se detuvieron…", "The hands stopped…", "twist:clock", "B"),
            ("Y el tiempo volvió a avanzar, normal.", "And time moved forward again, normally.", "twist:lights", "B"),
            ("{h} y {f} volvieron a su tamaño.", "{h} and {f} were back to their size.", "react", "B"),
            ("{f} se rió: «¡Nunca más tocamos relojes raros!»", "{f} laughed: \"No more weird clocks!\"", "talkf", "B"),
            ("Se abrazaron felices.", "They hugged, happy.", "hug", "B"),
            ("¿Quieres otra aventura? ¡Suscríbete!", "Want another adventure? Subscribe!", "cliff", "B"),
        ],
    ],
}
TITLES = {
    "mystery": ("{h} y el secreto de {od}", "{h} and the secret of the {on}"),
    "robot": ("{h} y el robot perdido", "{h} and the lost robot"),
    "power": ("{h} y el superpoder secreto", "{h} and the secret superpower"),
    "ghost": ("{h} y el fantasma de {pA}", "{h} and the ghost of {pA}"),
    "treasure": ("{h} y el tesoro escondido", "{h} and the hidden treasure"),
    "time": ("{h} y el reloj al revés", "{h} and the backwards clock"),
}
PLACE_FOR_B = {"robot": "city", "power": "space", "ghost": "park"}


GENRE_OBJECTS = {"robot": ["robot"], "treasure": ["map", "compass", "key"], "time": ["clock"]}


def recent_kinds(keys: list[str], n: int) -> list[str]:
    """Story kinds (2nd field of a series key) of the last n different series, newest first."""
    out, seen = [], set()
    for k in keys:
        if " · " not in k or k in seen:
            continue
        seen.add(k)
        out.append(k.split(" · ")[1])
        if len(out) >= n:
            break
    return out


def new_series(lang: str, avoid: list[str], rng: random.Random | None = None) -> dict:
    """A new series whose genre differs from the last few series, so the story changes every 3 videos."""
    r = rng or random.Random(time.time_ns())
    recent = recent_kinds(avoid, len(GENRES) - 2)
    genres = [g for g in GENRES if g not in recent] or list(GENRES)
    for _ in range(300):
        genre = r.choice(genres)
        (hero, g), (friend, fg) = r.sample(HEROES[lang], 2)
        a, b = r.sample(PLACES, 2)
        if genre in PLACE_FOR_B:
            b = next((p for p in PLACES if p[0] == PLACE_FOR_B[genre] and p[0] != a[0]), b)
        allowed = GENRE_OBJECTS.get(genre)
        obj = r.choice([o for o in OBJECTS if (o[0] in allowed if allowed else o[0] not in ("robot", "clock"))])
        key = f"{hero} · {genre} · {obj[0]} · {a[0]}"
        if not any(key.split(" · ")[:3] == x.split(" · ")[:3] for x in avoid):
            break
    return {"genre": genre, "hero": hero, "g": g, "friend": friend, "fg": fg, "A": a[0], "B": b[0], "obj": obj[0],
            "lang": lang, "seed": r.randint(1, 99999), "key": key}


def _fix_es(t: str) -> str:
    for a, b in ((" de el ", " del "), (" a el ", " al "), ("De el ", "Del "), ("A el ", "Al ")):
        t = t.replace(a, b)
    return t


def _vars(spec: dict) -> dict:
    lang = spec["lang"]
    A = next(p for p in PLACES if p[0] == spec["A"]); B = next(p for p in PLACES if p[0] == spec["B"])
    O = next(o for o in OBJECTS if o[0] == spec["obj"])
    if lang == "es":
        noun = O[1].split(" ", 1)[1]
        return {"h": spec["hero"], "f": spec["friend"], "pA": A[1], "pB": B[1], "inA": A[2], "inB": B[2], "o": O[1],
                "od": ("la " if O[2] == "f" else "el ") + noun, "on": noun, "lo": "la" if O[2] == "f" else "lo",
                "ella": "ella" if spec["g"] == "f" else "él", "la": "la" if spec["g"] == "f" else "lo"}
    noun = O[3].split(" ", 1)[1]
    return {"h": spec["hero"], "f": spec["friend"], "pA": A[3], "pB": B[3], "inA": A[4], "inB": B[4], "o": O[3],
            "od": "the " + noun, "on": noun, "lo": "it", "ella": "she" if spec["g"] == "f" else "he", "la": "them"}


def episode(spec: dict, n: int) -> Script:
    """Script for part n (1..3) of a series."""
    lang = spec["lang"]
    v = _vars(spec)
    lines = GENRES[spec["genre"]][n - 1]
    scenes, places = [], {"A": spec["A"], "B": spec["B"]}
    for es, en, act, where in lines:
        text = (es if lang == "es" else en).format(**v)
        text = _fix_es(text) if lang == "es" else text
        if act == "cliff" and n < 3:
            text += f" Parte {n + 1}." if lang == "es" else f" Part {n + 1}."
        if text and text[0].islower():
            text = text[0].upper() + text[1:]
        pq = next(p for p in PLACES if p[0] == places[where])[5]
        mood = "tense" if act in ("run", "chase", "meet") or act.startswith("twist") else ("wonder" if act in ("portal", "power", "celebrate") else "mystery")
        scenes.append(Scene(text, pq, mood, act, places[where]))
    base = TITLES[spec["genre"]][0 if lang == "es" else 1].format(**v)
    base = _fix_es(base[0].upper() + base[1:]) if lang == "es" else base[0].upper() + base[1:]
    part = f"Parte {n}" if lang == "es" else f"Part {n}"
    title = f"{base} | {part}"
    tags = ["#Shorts", "#historias" if lang == "es" else "#story", "#animacion" if lang == "es" else "#animation",
            "#misterio" if lang == "es" else "#mystery", f"#{part.replace(' ', '')}"]
    desc = (f"{base} — {part} de 3. Una historia animada original para toda la familia."
            if lang == "es" else f"{base} — {part} of 3. An original animated story for the whole family.")
    anim = {"set": spec["A"], "prop": spec["obj"], "twist": "glow", "note_text": None,
            "hero": {"name": spec["hero"], "gender": spec["g"]}, "friend": {"name": spec["friend"], "gender": spec["fg"]},
            "episode": n, "parts": 3, "seed": spec["seed"]}
    return Script(topic=f"{spec['key']} · p{n}", title=title[:95], hook=scenes[0].narration, scenes=scenes,
                  description=desc + "\n\n" + " ".join(tags), hashtags=tags, keywords=[spec["hero"], spec["friend"], v["on"].split()[0]],
                  language=lang, provider="seriesforge", anim=anim)
