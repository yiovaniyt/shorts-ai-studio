"""AI story writer: themes rotate, recent plots are sent to the model, the story is reused for parts 2 and 3,
and a failing API call falls back to the free library. Uses a fake Anthropic client (no network, no cost)."""
import json
from types import SimpleNamespace

import pytest

from studio import pipeline
from studio.db import LocalRepo
from studio.pipeline import series_script
from studio.providers import aistory
from studio.video import animated


def _story(title):
    def part(n):
        lines = [{"text": f"Línea {i} de {title}", "action": "hook" if i == 0 else "talk", "who": "hfka"[i % 4], "place": "forest"}
                 for i in range(12)]
        lines[5]["action"] = "twist:eyes"
        lines[-1] = {"text": "¿Qué pasará? Parte %d." % (n + 1) if n < 3 else "Y aprendieron a escuchar.",
                     "action": "cliff" if n < 3 else "lesson", "who": "h", "place": "park"}
        return {"recap": "" if n == 1 else f"Antes, en {title}...", "lines": lines}
    return {"title": title, "summary": f"Resumen de {title}", "prop": "map",
            "hero": {"name": "Iker", "gender": "m"}, "friend": {"name": "Regina", "gender": "f"},
            "kid": {"name": "Gael", "gender": "m"}, "adult": {"name": "la capitana Inés", "gender": "f"},
            "lesson": "Escuchar a los demás nos hace mejores.", "parts": [part(1), part(2), part(3)]}


@pytest.fixture(autouse=True)
def no_network_trends(monkeypatch):
    monkeypatch.setattr(pipeline.trends, "inspiration", lambda lang, key: [])


class FakeClient:
    def __init__(self, fail=False, trend=""):
        self.calls, self.fail, self.trend = [], fail, trend
        self.messages = SimpleNamespace(create=self._create)
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    def _create(self, **kw):
        if self.fail:
            raise RuntimeError("API down")
        self.calls.append(kw)
        title = f"Historia {len(self.calls)}"
        return SimpleNamespace(stop_reason="end_turn", usage=SimpleNamespace(input_tokens=2000, output_tokens=5000),
                               content=[SimpleNamespace(type="text", text=json.dumps(_story(title) | {"trend": self.trend}))])


def _writer(client):
    return SimpleNamespace(client=client, model="claude-opus-5-5", guard=None, name="claude")


def _run(repo, settings, writer, n):
    out = []
    for i in range(n):
        sc, info = series_script(repo, settings, ai_writer=writer)
        v = repo.create_video(status="published", topic=sc.topic, title=sc.title)
        repo.update_video(v["id"], series=info)
        out.append((sc, info))
    return out


def test_one_call_per_story_and_parts_reuse_it():
    r, client = LocalRepo(":memory:"), FakeClient()
    s = r.get_settings()
    out = _run(r, s, _writer(client), 6)
    assert len(client.calls) == 2                                   # 2 stories x 3 parts
    assert [i["episode"] for _, i in out] == [1, 2, 3, 1, 2, 3]
    assert out[0][1]["key"] == out[2][1]["key"] != out[3][1]["key"]
    assert out[0][1]["theme"] != out[3][1]["theme"]                 # new theme each story
    p1, p2, p3 = (sc for sc, _ in out[:3])
    assert p1.title.endswith("| Parte 1") and p1.scenes[-1].anim.startswith("cliff")
    assert p2.scenes[1].narration.startswith("Antes")              # recap
    assert p3.scenes[-1].anim.startswith("lesson") and p3.anim["lesson"]
    assert any(sc.anim.startswith("talkf@f") for sc in p1.scenes)  # friend's lines voiced as the friend
    assert "Historia 1: Resumen de Historia 1" in client.calls[1]["messages"][0]["content"]   # avoids recent plots


def test_themes_rotate_without_repeating_soon():
    seen = []
    for _ in range(30):
        seen.append(aistory.pick_theme(seen[::-1]))
    assert len(set(seen)) == 30


def test_api_failure_falls_back_to_library():
    r = LocalRepo(":memory:")
    s = r.get_settings()
    sc, info = series_script(r, s, ai_writer=_writer(FakeClient(fail=True)))
    assert info.get("kind") != "ai" and info["episode"] == 1 and sc.scenes


def test_ai_episode_builds_a_3d_storyboard():
    spec = aistory.new_series(FakeClient(), "claude-opus-5-5", [], None)
    sc = aistory.episode(spec, 1)
    sb = animated.build_storyboard(sc, [1.5] * len(sc.scenes), seed=1)
    assert sb["hero"]["name"] == "Iker" and sb["kind"] == "lesson" and sb["shots"]
    assert {sh["set"] for sh in sb["shots"]} <= set(aistory.PLACES)


def test_schema_only_uses_engine_vocabulary():
    line = aistory.SCHEMA["properties"]["parts"]["items"]["properties"]["lines"]["items"]["properties"]
    assert set(line["place"]["enum"]) == set(aistory.PLACES)
    for places in aistory.THEMES.values():
        assert set(places) <= set(aistory.PLACES)


def test_trending_topics_reach_the_prompt_and_name_the_story(monkeypatch):
    monkeypatch.setattr(pipeline.trends, "inspiration", lambda lang, key: ["Final del Mundial de Clubes", "Eclipse solar"])
    r, client = LocalRepo(":memory:"), FakeClient(trend="Final del Mundial de Clubes")
    s = r.get_settings()
    (_, info), = _run(r, s, _writer(client), 1)
    prompt = client.calls[0]["messages"][0]["content"]
    assert "Trending now" in prompt and "Eclipse solar" in prompt
    assert info["trend"] == "Final del Mundial de Clubes" and info["theme"].startswith("tendencia:")


def test_trending_can_be_turned_off(monkeypatch):
    monkeypatch.setattr(pipeline.trends, "inspiration", lambda lang, key: pytest.fail("trends should not be fetched"))
    r, client = LocalRepo(":memory:"), FakeClient()
    s = r.get_settings()
    s.trending_stories = False
    (_, info), = _run(r, s, _writer(client), 1)
    assert "Trending now" not in client.calls[0]["messages"][0]["content"] and info["trend"] == ""


def test_no_family_safe_trend_keeps_the_rotating_theme():
    sp = aistory.new_series(FakeClient(trend=""), "claude-opus-5-5", [], trending=["noticia triste"])
    assert sp["theme"] in aistory.THEMES and sp["trend"] == ""


def test_storyboard_carries_the_2d_look():
    sp = aistory.new_series(FakeClient(), "claude-opus-5-5", [])
    sc = aistory.episode(sp, 1)
    assert animated.build_storyboard(sc, [1.5] * len(sc.scenes), seed=1, look="2d")["look"] == "2d"
    assert animated.build_storyboard(sc, [1.5] * len(sc.scenes), seed=1)["look"] == "3d"
