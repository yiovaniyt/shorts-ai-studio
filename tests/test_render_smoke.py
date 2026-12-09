"""Renders a short real MP4 with FFmpeg (offline providers) and checks it decodes cleanly."""
import shutil

import pytest

from studio.config import ChannelSettings, Secrets
from studio.db import LocalRepo
from studio.pipeline import make_video
from studio.providers.llm import Scene, Script, ScriptProvider
from studio.providers.tts import ToneTTS
from studio.providers.visuals import ProceduralVisuals
from studio.video.render import verify_playable


class Tiny(ScriptProvider):
    name = "tiny"

    def write(self, theme, language, seconds, avoid, inspiration):
        sc = [Scene("Uno dos tres cuatro.", "forest night", "mystery"), Scene("Cinco seis siete ocho.", "city night", "tense")]
        return Script("prueba", "Prueba", "Uno", sc, "d", ["#Shorts"], ["tres"], "es")


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg missing")
def test_render_smoke(tmp_path, monkeypatch):
    monkeypatch.setattr("studio.pipeline.WORK", tmp_path)
    r = LocalRepo(tmp_path / "t.db")
    v = make_video(r, ChannelSettings(), Secrets(), providers=(Tiny(), ToneTTS(), ProceduralVisuals()), keep_work=True)
    info = verify_playable(__import__("pathlib").Path(v["local_path"]))
    assert info["width"] == 1080 and info["height"] == 1920 and info["duration"] > 2
    assert v["status"] == "approved"   # approval is off by default: scheduled videos go out on their own
