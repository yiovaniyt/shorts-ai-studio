"""Stories with a lesson (values for kids), told in 3 parts of ~14 scenes each.
Roles: {h} hero, {f} friend, {k} third kid, {a} adult. Gender endings: {oh} {of} {ok} (o/a), pronouns {elh}/{lah}.
Line = (text, action, where). Actions with dialogue: talk (hero speaks), talkf (friend), talkk (third kid), talka (adult).
"""
from __future__ import annotations

import random
import time

from .llm import Scene, Script

KIDS = [("Sofía", "f"), ("Leo", "m"), ("Mateo", "m"), ("Luna", "f"), ("Tomás", "m"), ("Valeria", "f"), ("Diego", "m"),
        ("Camila", "f"), ("Nico", "m"), ("Ana", "f"), ("Emilio", "m"), ("Paula", "f"), ("Bruno", "m"), ("Lucía", "f")]
ADULTS = [("don Ramón", "m"), ("doña Carmen", "f"), ("la maestra Rosa", "f"), ("el abuelo Pepe", "m"), ("la abuela Tere", "f"), ("el profe Julio", "m")]

STORIES = {
    "verdad": {
        "title": "{h} y la ventana rota", "prop": "ball", "sets": ["garden", "home", "garden"],
        "lesson": "Decir la verdad siempre es lo mejor, aunque dé miedo.",
        "parts": [
            [("¿Qué harías si rompes algo y nadie te ve?", "hook", "A"),
             ("{h} y {f} jugaban con su pelota nueva en el jardín.", "intro", "A"),
             ("{h} pateó con todas sus fuerzas…", "kick", "A"),
             ("¡Y la pelota rompió la ventana de {a}!", "twist:crash", "A"),
             ("{f} se tapó la boca del susto.", "react", "A"),
             ("{h} miró a todos lados. Nadie {lah} había visto.", "think", "A"),
             ("{f} le dijo: «Tenemos que decirle la verdad».", "talkf", "A"),
             ("Pero {h} tenía mucho miedo de que {a} se enojara.", "sad", "A"),
             ("Entonces {a} salió de su casa.", "adultin", "A"),
             ("«¿Quién rompió mi ventana?», preguntó muy serio.", "talka", "A"),
             ("{h} respiró profundo…", "think", "A"),
             ("y señaló al gato del vecino.", "point", "A"),
             ("¿Fue buena idea mentir? Parte 2.", "cliff", "A")],
            [("{h} se libró del regaño… pero no se sentía feliz.", "hook", "A"),
             ("Esa noche, en su casa, no podía dormir.", "sad", "A"),
             ("Pensaba en {a} recogiendo los vidrios rotos.", "think", "A"),
             ("Al día siguiente, el gato ya no podía salir a jugar.", "sad", "A"),
             ("{f} le dijo: «¿Ves? Ahora alguien más paga por lo que hiciste».", "talkf", "A"),
             ("{h} sentía un nudo en la panza.", "sad", "A"),
             ("Cada vez que pasaba por la ventana, se sentía peor.", "walk", "A"),
             ("{f} {lah} abrazó.", "hug", "A"),
             ("«Decir la verdad da miedo, pero después te sentirás mejor».", "talkf", "A"),
             ("{h} pensó y pensó…", "think", "A"),
             ("y tomó una decisión.", "decide", "A"),
             ("Caminó hasta la casa de {a}.", "walk", "A"),
             ("¿Qué le dirá? Parte 3.", "cliff", "A")],
            [("{h} estaba frente a {a}, temblando.", "hook", "A"),
             ("«Fui yo quien rompió su ventana», le dijo.", "talk", "A"),
             ("«El gato no tuvo la culpa. Perdón por mentir».", "talk", "A"),
             ("{a} se quedó callado un momento…", "think", "A"),
             ("y luego sonrió.", "talka", "A"),
             ("«Gracias por decirme la verdad. Eso es ser valiente».", "talka", "A"),
             ("{h} ofreció ayudar a arreglar la ventana.", "give", "A"),
             ("Juntos limpiaron y pusieron un vidrio nuevo.", "help", "A"),
             ("{f} también vino a ayudar.", "group", "A"),
             ("Y el gato volvió a jugar en el jardín.", "celebrate", "A"),
             ("{h} por fin se sintió tranquil{oh}.", "hug", "A"),
             ("Desde ese día, nunca más volvió a mentir.", "celebrate", "A"),
             ("La enseñanza: decir la verdad siempre es lo mejor, aunque dé miedo.", "lesson", "A")],
        ]},
    "compartir": {
        "title": "{h} y el almuerzo compartido", "prop": "lunch", "sets": ["classroom", "playground", "playground"],
        "lesson": "Compartir lo que tenemos nos hace más felices.",
        "parts": [
            [("Ese día, {k} no tenía nada para comer.", "hook", "A"),
             ("Era la hora del almuerzo en la escuela.", "intro", "A"),
             ("Todos sacaron sus loncheras.", "group", "A"),
             ("{h} tenía el sándwich favorito de su mamá.", "inspect", "A"),
             ("Pero {k} solo miraba la mesa, en silencio.", "sad", "A"),
             ("Unos niños se rieron: «¡Se le olvidó la comida!»", "argue", "A"),
             ("{k} bajó la cabeza.", "sad", "A"),
             ("{f} le susurró a {h}: «Pobre, tiene hambre».", "talkf", "A"),
             ("{h} miró su sándwich…", "think", "A"),
             ("Tenía mucha hambre también.", "think", "A"),
             ("¿Qué haría?", "decide", "A"),
             ("¿Compartirá su almuerzo? Parte 2.", "cliff", "A")],
            [("{h} se levantó de su silla.", "hook", "A"),
             ("Caminó hasta donde estaba {k}.", "walk", "A"),
             ("Partió su sándwich a la mitad…", "give", "A"),
             ("«Toma, es para ti», le dijo con una sonrisa.", "talk", "A"),
             ("{k} no lo podía creer.", "react", "A"),
             ("«¿De verdad? ¡Gracias!», dijo feliz.", "talkk", "A"),
             ("Los niños que se reían se quedaron callados.", "think", "A"),
             ("{f} también compartió sus galletas.", "give", "A"),
             ("Comieron juntos y se rieron mucho.", "group", "A"),
             ("{k} les contó que su mamá estaba enferma.", "talkk", "A"),
             ("Por eso nadie le preparó comida.", "sad", "A"),
             ("{h} tuvo una idea.", "decide", "A"),
             ("¿Cuál será su idea? Parte 3.", "cliff", "A")],
            [("La idea de {h} era muy especial.", "hook", "A"),
             ("Al día siguiente llevó dos sándwiches.", "inspect", "A"),
             ("Uno para {elh} y otro para {k}.", "give", "A"),
             ("{f} trajo jugo para todos.", "talkf", "A"),
             ("Y los niños que se reían… trajeron frutas.", "group", "A"),
             ("«Perdón por reírnos», le dijeron a {k}.", "talkf", "A"),
             ("{k} sonrió de oreja a oreja.", "talkk", "A"),
             ("Desde entonces, hicieron un picnic cada viernes.", "celebrate", "A"),
             ("Nadie volvió a quedarse sin comer.", "group", "A"),
             ("Y {k} se convirtió en su mejor amig{ok}.", "hug", "A"),
             ("{h} descubrió algo muy importante…", "think", "A"),
             ("Que dar se siente mejor que recibir.", "celebrate", "A"),
             ("La enseñanza: compartir lo que tenemos nos hace más felices.", "lesson", "A")],
        ]},
    "nuevo": {
        "title": "{h} y {k}, el nuevo de la clase", "prop": "trophy", "sets": ["classroom", "playground", "park"],
        "lesson": "No juzgues a nadie por cómo se ve; conócelo primero.",
        "parts": [
            [("Hoy llegó alguien nuevo a la clase.", "hook", "A"),
             ("Se llamaba {k} y tenía unos lentes enormes.", "adultin", "A"),
             ("{a} dijo: «Denle la bienvenida a {k}».", "talka", "A"),
             ("Pero nadie le habló.", "sad", "A"),
             ("Algunos niños se burlaron de sus lentes.", "argue", "A"),
             ("{f} le dijo a {h}: «Se ve raro, mejor no le hablemos».", "talkf", "A"),
             ("{h} no estaba segur{oh}.", "think", "A"),
             ("En el recreo, {k} se sentó sol{ok}.", "walk", "A"),
             ("Todos jugaban, menos {elk}.", "sad", "A"),
             ("{h} lo vio desde lejos.", "think", "A"),
             ("¿Qué hará? Parte 2.", "cliff", "A")],
            [("{h} decidió acercarse a {k}.", "hook", "A"),
             ("«Hola, ¿quieres jugar con nosotros?», le preguntó.", "talk", "A"),
             ("{k} sonrió por primera vez.", "talkk", "A"),
             ("{f} no estaba muy content{of}.", "think", "A"),
             ("Pero entonces pasó algo increíble.", "react", "A"),
             ("¡{k} corría más rápido que todos!", "run", "A"),
             ("Y sabía un montón de trucos con la pelota.", "celebrate", "A"),
             ("{f} se quedó con la boca abierta.", "react", "A"),
             ("Ese viernes había una carrera entre escuelas.", "talka", "A"),
             ("Y su equipo necesitaba un corredor más.", "think", "A"),
             ("¿Elegirán a {k}? Parte 3.", "cliff", "A")],
            [("Llegó el día de la gran carrera.", "hook", "A"),
             ("{h}, {f} y {k} corrían en el mismo equipo.", "group", "A"),
             ("¡Preparados, listos… fuera!", "chase", "A"),
             ("Iban perdiendo en la última vuelta.", "run", "A"),
             ("{k} corrió como el viento…", "chase", "A"),
             ("¡Y ganaron la carrera!", "twist:lights", "A"),
             ("Les dieron un trofeo dorado.", "give", "A"),
             ("{f} se acercó a {k}.", "walk", "A"),
             ("«Perdón por juzgarte sin conocerte».", "talkf", "A"),
             ("{k} le dio un gran abrazo.", "hug", "A"),
             ("Desde ese día, los tres son inseparables.", "celebrate", "A"),
             ("La enseñanza: no juzgues a nadie por cómo se ve; conócelo primero.", "lesson", "A")],
        ]},
    "paciencia": {
        "title": "{h} y la semilla de la paciencia", "prop": "plant", "sets": ["garden", "garden", "garden"],
        "lesson": "Las cosas buenas toman tiempo; sé paciente y constante.",
        "parts": [
            [("¿Puede una semilla enseñarte algo importante?", "hook", "A"),
             ("{a} le regaló a {h} una semilla de girasol.", "give", "A"),
             ("«Si la cuidas, crecerá muy alta», le dijo.", "talka", "A"),
             ("{h} la plantó en una maceta.", "help", "A"),
             ("Le echó agua y se sentó a esperar.", "inspect", "A"),
             ("Esperó un minuto… dos minutos…", "think", "A"),
             ("¡Y no pasaba nada!", "react", "A"),
             ("«Esto es aburrido», dijo {h}.", "talk", "A"),
             ("{f} le dijo: «Las plantas tardan en crecer».", "talkf", "A"),
             ("Pero {h} quería ver el girasol ¡ya!", "argue", "A"),
             ("Y dejó la maceta olvidada.", "sad", "A"),
             ("¿Crecerá la semilla? Parte 2.", "cliff", "A")],
            [("Pasaron varios días sin agua.", "hook", "A"),
             ("La tierra de la maceta estaba seca.", "inspect", "A"),
             ("{f} vio la maceta y se puso triste.", "sad", "A"),
             ("Habría un concurso de flores en una semana.", "talka", "A"),
             ("{h} quería ganar… pero ya era tarde.", "think", "A"),
             ("O eso creía.", "decide", "A"),
             ("{a} le dijo: «Todavía puedes intentarlo».", "talka", "A"),
             ("«Pero tienes que cuidarla todos los días».", "talka", "A"),
             ("Así que {h} le echó agua cada mañana.", "help", "A"),
             ("Y le habló con cariño cada tarde.", "talk", "A"),
             ("Un día, vio algo verde asomarse…", "react", "A"),
             ("¿Llegará a tiempo al concurso? Parte 3.", "cliff", "A")],
            [("¡Era un brote pequeñito!", "hook", "A"),
             ("{h} saltó de alegría.", "celebrate", "A"),
             ("Siguió cuidándolo sin rendirse.", "help", "A"),
             ("El brote creció un poquito cada día.", "grow", "A"),
             ("Llegó el día del concurso.", "intro", "A"),
             ("Todos tenían flores grandes y bonitas.", "group", "A"),
             ("El girasol de {h} todavía era pequeño…", "sad", "A"),
             ("Pero {a} anunció algo especial.", "talka", "A"),
             ("«El premio a la constancia es para {h}».", "talka", "A"),
             ("{f} aplaudió con fuerza.", "celebrate", "A"),
             ("Semanas después, el girasol fue el más alto de todos.", "grow", "A"),
             ("La enseñanza: las cosas buenas toman tiempo; sé paciente y constante.", "lesson", "A")],
        ]},
    "equipo": {
        "title": "{h} y el trofeo del equipo", "prop": "trophy", "sets": ["school", "playground", "school"],
        "lesson": "Juntos somos más fuertes que cualquiera solo.",
        "parts": [
            [("{h} creía que podía ganar sol{oh}.", "hook", "A"),
             ("{a} anunció un concurso de construir torres.", "talka", "A"),
             ("Los equipos serían de tres.", "group", "A"),
             ("{h} quedó con {f} y {k}.", "intro", "A"),
             ("Pero {h} dijo: «Yo lo hago sol{oh}, ustedes no sirven».", "talk", "A"),
             ("{f} se quedó muy triste.", "sad", "A"),
             ("{k} tampoco dijo nada.", "sad", "A"),
             ("{h} empezó a construir la torre…", "help", "A"),
             ("Cada vez más alta…", "think", "A"),
             ("¡Y se cayó!", "twist:crash", "A"),
             ("¿Qué hará ahora? Parte 2.", "cliff", "A")],
            [("La torre de {h} estaba en el suelo.", "hook", "A"),
             ("Lo intentó otra vez, y otra vez se cayó.", "react", "A"),
             ("Los otros equipos trabajaban juntos y reían.", "group", "A"),
             ("{h} se sentó, frustrad{oh}.", "sad", "A"),
             ("{f} se acercó despacio.", "walk", "A"),
             ("«¿Te ayudamos? Yo sé hacer bases fuertes».", "talkf", "A"),
             ("«Y yo sé equilibrar las piezas», dijo {k}.", "talkk", "A"),
             ("{h} se dio cuenta de su error.", "think", "A"),
             ("«Perdón por lo que les dije».", "talk", "A"),
             ("Faltaban solo diez minutos.", "twist:countdown", "A"),
             ("¿Lo lograrán juntos? Parte 3.", "cliff", "A")],
            [("Los tres trabajaron como un verdadero equipo.", "hook", "A"),
             ("{f} hizo la base.", "help", "A"),
             ("{k} equilibró las piezas.", "help", "A"),
             ("Y {h} puso la estrella de arriba.", "decide", "A"),
             ("¡La torre era altísima!", "twist:lights", "A"),
             ("{a} la midió con cuidado…", "talka", "A"),
             ("«¡El equipo ganador es el de {h}, {f} y {k}!»", "talka", "A"),
             ("Recibieron un trofeo dorado.", "give", "A"),
             ("{h} no lo levantó sol{oh}…", "think", "A"),
             ("Lo levantaron los tres juntos.", "celebrate", "A"),
             ("Y se dieron un gran abrazo.", "hug", "A"),
             ("La enseñanza: juntos somos más fuertes que cualquiera solo.", "lesson", "A")],
        ]},
    "promesa": {
        "title": "{h} y la promesa olvidada", "prop": "drawing", "sets": ["home", "park", "home"],
        "lesson": "Cumplir tus promesas demuestra cuánto te importan los demás.",
        "parts": [
            [("{h} hizo una promesa… y la olvidó.", "hook", "A"),
             ("{f} tenía una presentación de baile el sábado.", "intro", "A"),
             ("«¿Vienes a verme? ¡Por favor!», le pidió.", "talkf", "A"),
             ("«¡Te lo prometo!», dijo {h}.", "talk", "A"),
             ("Llegó el sábado.", "intro", "A"),
             ("{k} invitó a {h} a jugar videojuegos.", "talkk", "A"),
             ("«Solo un ratito», pensó {h}.", "think", "A"),
             ("Un ratito se volvió una hora…", "inspect", "A"),
             ("Y luego dos horas.", "think", "A"),
             ("Mientras tanto, {f} buscaba a {h} entre el público.", "sad", "A"),
             ("¿Llegará a tiempo? Parte 2.", "cliff", "A")],
            [("{h} miró el reloj y se asustó.", "hook", "A"),
             ("¡La presentación ya había terminado!", "react", "A"),
             ("Corrió hasta el parque…", "run", "A"),
             ("{f} estaba sentad{of} sol{of}, triste.", "sad", "A"),
             ("«Me prometiste que vendrías», dijo bajito.", "talkf", "A"),
             ("{h} sintió un nudo en la garganta.", "sad", "A"),
             ("Quiso inventar una excusa…", "think", "A"),
             ("Pero sabía que no era justo.", "decide", "A"),
             ("«Tienes razón. Perdón, no cumplí mi promesa».", "talk", "A"),
             ("{f} no dijo nada y se fue a casa.", "walk", "A"),
             ("¿Podrá arreglarlo? Parte 3.", "cliff", "A")],
            [("{h} quería recuperar a su amig{of}.", "hook", "A"),
             ("Le pidió ayuda a {a}.", "talka", "A"),
             ("«Las disculpas se demuestran con hechos», le dijo.", "talka", "A"),
             ("Entonces {h} tuvo una idea.", "decide", "A"),
             ("Preparó un dibujo con todo su cariño.", "help", "A"),
             ("Y organizó un pequeño show en su sala.", "group", "A"),
             ("Invitó a {f} a bailar otra vez, solo para {elh}.", "talk", "A"),
             ("{f} bailó y {h} aplaudió más fuerte que nadie.", "celebrate", "A"),
             ("Al final, le regaló el dibujo.", "give", "A"),
             ("«Esta vez cumplí. Y siempre lo haré».", "talk", "A"),
             ("{f} sonrió y le dio un abrazo.", "hug", "A"),
             ("La enseñanza: cumplir tus promesas demuestra cuánto te importan los demás.", "lesson", "A")],
        ]},
    "palabras": {
        "title": "{h} y las palabras que lastiman", "prop": "drawing", "sets": ["classroom", "classroom", "playground"],
        "lesson": "Las palabras pueden lastimar o sanar; elige las que sanan.",
        "parts": [
            [("Una sola frase puede cambiar un día entero.", "hook", "A"),
             ("En clase de arte, {k} hizo un dibujo.", "intro", "A"),
             ("Era un dragón… un poco raro.", "inspect", "A"),
             ("{h} lo vio y se rió muy fuerte.", "argue", "A"),
             ("«¡Parece una papa con alas!», gritó.", "talk", "A"),
             ("Todos se rieron.", "group", "A"),
             ("{k} guardó su dibujo y no dijo nada.", "sad", "A"),
             ("{f} miró a {h} muy seri{of}.", "talkf", "A"),
             ("«Eso no estuvo bien», le dijo.", "talkf", "A"),
             ("Pero {h} pensó que solo era una broma.", "think", "A"),
             ("¿Fue solo una broma? Parte 2.", "cliff", "A")],
            [("Al día siguiente, {k} no quiso dibujar.", "hook", "A"),
             ("{a} le preguntó: «¿Por qué no dibujas hoy?»", "talka", "A"),
             ("«Porque mis dibujos son feos», respondió.", "talkk", "A"),
             ("{h} sintió algo raro en el pecho.", "think", "A"),
             ("Se acordó de lo que había dicho.", "sad", "A"),
             ("{f} le dijo: «Las palabras también pueden doler».", "talkf", "A"),
             ("«A veces más que un golpe».", "talkf", "A"),
             ("{h} miró a {k}, que estaba triste.", "sad", "A"),
             ("Y entendió lo que había hecho.", "decide", "A"),
             ("¿Qué hará para arreglarlo? Parte 3.", "cliff", "A")],
            [("{h} se acercó a {k} en el recreo.", "hook", "A"),
             ("«Perdón por burlarme de tu dibujo».", "talk", "A"),
             ("«Fue cruel y no era verdad».", "talk", "A"),
             ("{k} levantó la mirada.", "think", "A"),
             ("«¿Me enseñas a dibujar dragones?», le pidió {h}.", "talk", "A"),
             ("{k} sonrió y sacó sus colores.", "talkk", "A"),
             ("Dibujaron juntos toda la tarde.", "help", "A"),
             ("{f} se unió también.", "group", "A"),
             ("Al final, pegaron los dragones en la pared de la clase.", "celebrate", "A"),
             ("Y el dragón de {k} fue el favorito de todos.", "give", "A"),
             ("{k} volvió a dibujar feliz.", "hug", "A"),
             ("La enseñanza: las palabras pueden lastimar o sanar; elige las que sanan.", "lesson", "A")],
        ]},
    "planeta": {
        "title": "{h} y el parque limpio", "prop": "plant", "sets": ["park", "park", "park"],
        "lesson": "Cuidar el planeta es tarea de todos, empezando por ti.",
        "parts": [
            [("El parque favorito de {h} estaba en peligro.", "hook", "A"),
             ("Había basura por todas partes.", "intro", "A"),
             ("Botellas, papeles y bolsas tiradas en el pasto.", "inspect", "A"),
             ("Los pájaros ya no cantaban.", "sad", "A"),
             ("{f} dijo: «Alguien debería limpiar esto».", "talkf", "A"),
             ("Y {h} pensó: «¿Y si ese alguien somos nosotros?»", "think", "A"),
             ("{k} se rió: «Es demasiada basura, no se puede».", "talkk", "A"),
             ("{h} miró todo el parque…", "think", "A"),
             ("Era mucho trabajo.", "sad", "A"),
             ("Pero tomó una decisión.", "decide", "A"),
             ("¿Podrán limpiar todo el parque? Parte 2.", "cliff", "A")],
            [("{h} y {f} trajeron bolsas y guantes.", "hook", "A"),
             ("Empezaron a recoger la basura, poco a poco.", "help", "A"),
             ("Era muy cansado.", "sad", "A"),
             ("Algunos niños pasaban y se burlaban.", "argue", "A"),
             ("Pero ellos siguieron sin rendirse.", "decide", "A"),
             ("Entonces {a} los vio.", "adultin", "A"),
             ("«¡Qué buen trabajo están haciendo!», dijo.", "talka", "A"),
             ("Y fue a buscar más ayuda.", "walk", "A"),
             ("{k} los miraba desde lejos, pensativ{ok}.", "think", "A"),
             ("¿Quién más se unirá? Parte 3.", "cliff", "A")],
            [("Al día siguiente pasó algo increíble.", "hook", "A"),
             ("¡Llegaron muchos vecinos a ayudar!", "group", "A"),
             ("{k} también vino con su propia bolsa.", "talkk", "A"),
             ("«Perdón por decir que no se podía», dijo.", "talkk", "A"),
             ("Todos juntos limpiaron el parque.", "help", "A"),
             ("Y plantaron flores y árboles nuevos.", "grow", "A"),
             ("Pusieron botes de basura en cada esquina.", "give", "A"),
             ("Los pájaros volvieron a cantar.", "celebrate", "A"),
             ("{a} les dio las gracias a todos.", "talka", "A"),
             ("{h} sintió un orgullo enorme.", "hug", "A"),
             ("La enseñanza: cuidar el planeta es tarea de todos, empezando por ti.", "lesson", "A")],
        ]},
}


RECAPS = {'verdad': ['En la parte anterior, {h} rompió una ventana y culpó al gato.', 'En la parte anterior, {h} decidió ir a casa de {a} a decir la verdad.'], 'compartir': ['En la parte anterior, {k} no tenía comida y todos se reían.', 'En la parte anterior, {h} compartió su sándwich con {k}.'], 'nuevo': ['En la parte anterior, nadie quería hablar con {k}, el nuevo de la clase.', 'En la parte anterior, descubrieron que {k} era rapidísim{ok}.'], 'paciencia': ['En la parte anterior, {h} se aburrió y olvidó su semilla.', 'En la parte anterior, {h} decidió cuidar su planta todos los días.'], 'equipo': ['En la parte anterior, {h} quiso hacerlo todo sol{oh} y su torre se cayó.', 'En la parte anterior, {h} pidió perdón a su equipo.'], 'promesa': ['En la parte anterior, {h} prometió ir a ver a {f}… y lo olvidó.', 'En la parte anterior, {h} rompió su promesa y {f} se fue triste.'], 'palabras': ['En la parte anterior, {h} se burló del dibujo de {k}.', 'En la parte anterior, {h} entendió que sus palabras lastimaron a {k}.'], 'planeta': ['En la parte anterior, {h} decidió limpiar el parque lleno de basura.', 'En la parte anterior, {a} vio a los niños limpiar y fue por ayuda.']}


from .classics import CLASSICS  # noqa: E402

for _k, _st in CLASSICS.items():
    STORIES[_k] = _st
    RECAPS[_k] = _st["recaps"]


def new_lesson_series(avoid_keys: list[str], rng: random.Random | None = None) -> dict:
    r = rng or random.Random(time.time_ns())
    from .series import recent_kinds
    recent = recent_kinds(avoid_keys, len(STORIES) - 3)   # the last 5 different stories never come back yet
    choices = [s for s in STORIES if s not in recent] or list(STORIES)
    story = r.choice(choices)
    (h, g), (f, fg), (k, kg) = r.sample(KIDS, 3)
    a, ag = r.choice(ADULTS)
    return {"kind": "lesson", "story": story, "hero": h, "g": g, "friend": f, "fg": fg, "kid": k, "kg": kg,
            "adult": a, "ag": ag, "lang": "es", "seed": r.randint(1, 99999), "key": f"{h} · {story} · {f} · {k}"}


def _v(spec):
    end = lambda g: "a" if g == "f" else "o"
    return {"h": spec["hero"], "f": spec["friend"], "k": spec["kid"], "a": spec["adult"],
            "oh": end(spec["g"]), "of": end(spec["fg"]), "ok": end(spec["kg"]), "oa": end(spec.get("ag", "m")),
            "elh": "ella" if spec["g"] == "f" else "él", "elk": "ella" if spec["kg"] == "f" else "él",
            "lah": "la" if spec["g"] == "f" else "lo", "lak": "la" if spec["kg"] == "f" else "lo"}


def lesson_episode(spec: dict, n: int) -> Script:
    st = STORIES[spec["story"]]
    v = _v(spec)
    scenes = []
    lines = list(st["parts"][n - 1])
    if n > 1:   # series recap, like real TV shows
        lines.insert(1, (RECAPS[spec["story"]][n - 2], "think", "A"))
    if n < 3:   # ask the audience before the cliffhanger
        lines.insert(len(lines) - 1, ("¿Y tú qué hubieras hecho? Escríbelo en los comentarios.", "think", "A"))
    for text, act, where in lines:
        t = text.format(**v)
        t = t[0].upper() + t[1:]
        mood = "calm" if act in ("intro", "walk", "group", "hug", "give", "help", "grow", "lesson") else (
            "tense" if act in ("react", "argue", "run", "chase") or act.startswith("twist") else "wonder" if act == "celebrate" else "mystery")
        who = {"talk": "h", "talkf": "f", "talkk": "k", "talka": "a"}.get(act)
        if not who:
            pos = {r: t.find(v[r]) for r in ("h", "f", "k", "a") if v[r] in t}
            who = min(pos, key=pos.get) if pos else "h"
        scenes.append(Scene(t, "kids playing park", mood, f"{act}@{who}", st["sets"][n - 1]))
    base = st["title"].format(**v)
    base = base[0].upper() + base[1:]
    title = f"{base} | Parte {n}"
    tags = ["#Shorts", "#historias", "#valores", "#animacion", "#cuentosinfantiles", f"#Parte{n}"]
    desc = (f"{base} — Parte {n} de 3. Una historia animada original con enseñanza para toda la familia."
            + (f"\n\nEnseñanza: {st['lesson']}" if n == 3 else ""))
    anim = {"set": st["sets"][n - 1], "prop": st["prop"], "twist": "glow", "note_text": None,
            "hero": {"name": spec["hero"], "gender": spec["g"]}, "friend": {"name": spec["friend"], "gender": spec["fg"]},
            "kid3": {"name": spec["kid"], "gender": spec["kg"]}, "adult": {"name": spec["adult"], "gender": spec["ag"]},
            "episode": n, "parts": 3, "seed": spec["seed"], "lesson": st["lesson"] if n == 3 else None}
    return Script(topic=f"{spec['key']} · p{n}", title=title[:95], hook=scenes[0].narration, scenes=scenes,
                  description=desc + "\n\n" + " ".join(tags), hashtags=tags, keywords=[spec["hero"], spec["friend"], spec["kid"]],
                  language="es", provider="lessons", anim=anim)
