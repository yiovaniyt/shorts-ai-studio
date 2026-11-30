from pathlib import Path

from studio.providers.llm import TemplateScriptProvider, too_similar
from studio.providers.tts import Word, chars_to_words
from studio.video.captions import build_ass, group_words
from studio.video.render import scene_times


def test_chars_to_words():
    w = chars_to_words(list("Hola mundo"), [i * 0.1 for i in range(10)], [i * 0.1 + 0.05 for i in range(10)])
    assert [x.text for x in w] == ["Hola", "mundo"] and w[1].start == 0.5


def test_grouping_breaks_on_punctuation():
    words = [Word(t, i, i + 0.5) for i, t in enumerate("Hola, ¿cómo estás hoy amigo?".split())]
    g = group_words(words)
    assert [x.text for x in g[0]] == ["Hola,"]


def test_ass_highlights_keywords(tmp_path: Path):
    words = [Word("La", 0, .2), Word("puerta", .2, .6), Word("prohibida", .6, 1.0)]
    out = build_ass(words, ["puerta"], tmp_path / "c.ass")
    txt = out.read_text()
    assert "PUERTA" in txt and "\\c&H003BD4FF&" in txt and "PlayResX: 1080" in txt


def test_scene_times_sum_to_total():
    words = [Word(str(i), i * 0.5, i * 0.5 + 0.4) for i in range(10)]
    d = scene_times(words, [3, 3, 4], 5.5)
    assert abs(sum(d) - 5.5) < 1e-6 and d[0] == 1.5


def test_dedupe_similarity():
    assert too_similar("El bosque que nadie visita", ["el bosque que nadie se atreve a visitar"], 0.5)
    assert not too_similar("La ciudad bajo el océano", ["el bosque que nadie visita"])


def test_template_avoids_used_topics():
    p = TemplateScriptProvider(seed=3)
    first = p.write("x", "es", 45, [], [])
    second = p.write("x", "es", 45, [first.topic], [])
    assert first.topic != second.topic and second.hashtags[0] == "#Shorts"


def test_storyforge_many_unique_stories():
    from studio.providers.storyforge import StoryForge
    f, used = StoryForge(seed=11), []
    for _ in range(30):
        s = f.write("x", "es", 45, used, [])
        assert not too_similar(s.topic, used) and s.hashtags[0] == "#Shorts" and len(s.scenes) == 12
        used.append(s.topic)
