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
