import datetime as dt

import pytest

from studio.budget import BudgetExceeded, BudgetGuard
from studio.db import LocalRepo
from studio.publisher import publish_video
from studio.config import ChannelSettings, Secrets
from studio.youtube.client import SCOPES, YouTube, auth_url


def test_metadata_private_and_synthetic():
    m = YouTube.build_metadata("T", "D #Shorts", ["#Shorts", "#x"], "es", "private", None, True, False)
    assert m["status"]["privacyStatus"] == "private"
    assert m["status"]["containsSyntheticMedia"] is True
    assert m["snippet"]["tags"] == ["Shorts", "x"]


def test_scheduled_publish_forces_private_with_publish_at():
    when = dt.datetime(2026, 12, 1, 15, 0, tzinfo=dt.timezone.utc)
    m = YouTube.build_metadata("T", "D", [], "en", "public", when, False, False)
    assert m["status"]["privacyStatus"] == "private" and m["status"]["publishAt"] == "2026-12-01T15:00:00.000Z"


def test_minimal_scopes_and_offline_access():
    u = auth_url("cid", "https://x/cb", "st")
    assert "access_type=offline" in u and "prompt=consent" in u
    assert len(SCOPES) == 2 and all("youtube" in s for s in SCOPES)


def test_budget_guard_blocks():
    r = LocalRepo(":memory:")
    g = BudgetGuard(r, 0.10)
    g.record("anthropic", 0.08)
    with pytest.raises(BudgetExceeded):
        g.reserve(0.05, "test")


def test_publish_skips_already_published():
    r = LocalRepo(":memory:")
    v = r.create_video(status="published", topic="t")
    r.update_video(v["id"], youtube_id="abc")
    out = publish_video(r, ChannelSettings(), Secrets(google_client_id=None, google_client_secret=None), v["id"])
    assert out["youtube_id"] == "abc"


def test_publish_rejects_unapproved():
    r = LocalRepo(":memory:")
    v = r.create_video(status="pending_approval", topic="t")
    with pytest.raises(ValueError):
        publish_video(r, ChannelSettings(), Secrets(), v["id"])


def test_tiktok_chunk_plan_and_caption():
    from studio.tiktok.client import caption, chunk_plan
    assert chunk_plan(20 * 1024 * 1024) == (20 * 1024 * 1024, 1)          # < 64 MB: single chunk
    c, n = chunk_plan(150 * 1024 * 1024)
    assert c == 10 * 1024 * 1024 and n == 15                                # 10 MB chunks, remainder in the last one
    cap = caption("Leo y la ventana rota | Parte 1", ["#Shorts", "#valores"])
    assert "#Shorts" not in cap and "#valores" in cap and len(cap) <= 2200


def test_tiktok_privacy_falls_back_to_allowed():
    from studio.tiktok.client import TikTok
    p = TikTok.build_post_info("t", "PUBLIC_TO_EVERYONE", {"privacy_level_options": ["SELF_ONLY"]})
    assert p["privacy_level"] == "SELF_ONLY" and p["is_aigc"] is True


def test_tiktok_pass_posts_once_after_youtube():
    import datetime as dt
    from studio.scheduler import tiktok_pass
    r = LocalRepo(":memory:")
    s = r.get_settings(); s.tiktok_enabled = True; r.save_settings(s)
    r.set_oauth("tiktok", {"refresh_token": "x"})
    v = r.create_video(status="published", topic="a")
    posted = []
    def fake(repo, settings, secrets, vid):
        posted.append(vid); repo.update_video(vid, tiktok_publish_id="p1")
    now = dt.datetime.now(dt.timezone.utc)
    tiktok_pass(r, Secrets(), now, post=fake); tiktok_pass(r, Secrets(), now, post=fake)
    assert posted == [v["id"]]
