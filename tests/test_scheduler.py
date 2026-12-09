import datetime as dt
from zoneinfo import ZoneInfo

from studio.config import ChannelSettings
from studio.db import LocalRepo
from studio.scheduler import slot_key, slots_for_day, tick, upcoming_slots

CHI = ZoneInfo("America/Chicago")


def test_slots_follow_dst():
    # 9:00 Chicago is 15:00 UTC in winter (CST) and 14:00 UTC in summer (CDT)
    winter = slots_for_day(dt.date(2026, 1, 15), ["09:00"], "America/Chicago")[0]
    summer = slots_for_day(dt.date(2026, 7, 15), ["09:00"], "America/Chicago")[0]
    assert winter.astimezone(dt.timezone.utc).hour == 15
    assert summer.astimezone(dt.timezone.utc).hour == 14


def test_dst_switch_day_still_three_slots():
    s = slots_for_day(dt.date(2026, 3, 8), ["09:00", "14:00", "20:00"], "America/Chicago")
    assert [x.hour for x in s] == [9, 14, 20]


def test_upcoming_window():
    st = ChannelSettings(schedule=["09:00", "14:00", "20:00"])
    now = dt.datetime(2026, 11, 30, 7, 0, tzinfo=CHI)
    keys = [slot_key(x) for x in upcoming_slots(now, st, 3)]
    assert keys == ["2026-11-30T09:00"]


def _repo(enabled=True):
    r = LocalRepo(":memory:")
    s = r.get_settings()
    s.automation_enabled = enabled
    r.save_settings(s)
    return r


def test_tick_disabled_does_nothing():
    r = _repo(False)
    rep = tick(r, now=dt.datetime(2026, 11, 30, 13, 0, tzinfo=dt.timezone.utc), make=lambda *a, **k: 1 / 0)
    assert rep["prepared"] == [] and "automation disabled" in rep["skipped"]


def test_tick_never_duplicates_slot():
    r = _repo()
    calls = []

    def fake_make(repo, settings, secrets, slot_key=None):
        calls.append(slot_key)
        return repo.create_video(slot_key=slot_key, status="pending_approval", topic=slot_key)

    now = dt.datetime(2026, 11, 30, 7, 0, tzinfo=CHI)
    tick(r, now=now, make=fake_make)
    tick(r, now=now, make=fake_make)   # second (retried) run in the same window
    assert calls == ["2026-11-30T09:00"]


def test_publish_only_approved_and_due():
    r = _repo()
    published = []
    r.create_video(slot_key="2026-11-30T09:00", status="approved", topic="a")
    r.create_video(slot_key="2026-11-30T20:00", status="approved", topic="b")
    r.create_video(slot_key="2026-11-30T14:00", status="pending_approval", topic="c")
    now = dt.datetime(2026, 11, 30, 8, 50, tzinfo=CHI)
    tick(r, now=now, make=lambda *a, **k: None, publish=lambda repo, s, sec, vid: published.append(repo.get_video(vid)["topic"]))
    assert published == ["a"]


def test_dashboard_jobs_run_once_even_if_retried():
    r = _repo(False)          # jobs run even with automation off
    s = r.get_settings()
    s.job_queue = [{"id": "j1", "command": "generate"}]
    r.save_settings(s)
    made = []
    fake = lambda repo, settings, secrets, slot_key=None: made.append(1)
    tick(r, make=fake)
    tick(r, make=fake)
    assert made == [1] and r.get_settings().job_queue == []


def test_failed_job_is_logged_not_repeated():
    r = _repo(False)
    s = r.get_settings()
    s.job_queue = [{"id": "j2", "command": "publish", "video_id": "nope"}]
    r.save_settings(s)
    rep = tick(r, publish=lambda *a, **k: (_ for _ in ()).throw(ValueError("boom")))
    assert "error" in rep["jobs"][0] and r.get_settings().job_queue == []


def test_create_and_upload_now_job():
    r = _repo(False)
    s = r.get_settings()
    s.job_queue = [{"id": "j3", "command": "generate", "publish": True}]
    r.save_settings(s)
    uploaded = []

    def fake_make(repo, settings, secrets, slot_key=None):
        return repo.create_video(status="pending_approval", topic="x")

    def fake_pub(repo, settings, secrets, vid, force_private=False):
        uploaded.append((repo.get_video(vid)["status"], force_private))
        return repo.get_video(vid)

    tick(r, make=fake_make, publish=fake_pub)
    assert uploaded == [("approved", True)]   # private while public publishing is off


def test_series_three_parts_then_new_story():
    from studio.pipeline import series_script
    r = LocalRepo(":memory:")
    s = r.get_settings()
    seen = []
    for i in range(6):
        sc, info = series_script(r, s)
        v = r.create_video(status="published", topic=sc.topic, title=sc.title)
        r.update_video(v["id"], series=info, youtube_url=f"https://youtube.com/shorts/x{i}")
        seen.append((info["key"], info["episode"], sc))
    assert [e for _, e, _ in seen] == [1, 2, 3, 1, 2, 3]
    assert seen[0][0] == seen[1][0] == seen[2][0] and seen[3][0] != seen[0][0]   # same story for 3 parts, then a new one
    assert "Parte 1: https://youtube.com/shorts/x0" in seen[2][2].description      # part 3 links to earlier parts
    assert seen[0][2].scenes[-1].anim.startswith("cliff") and "Parte 2" in seen[0][2].scenes[-1].narration
    assert seen[2][2].scenes[-1].anim.startswith("lesson") and seen[2][2].anim["lesson"]          # part 3 ends with the lesson
    assert seen[1][2].scenes[1].narration.startswith("En la parte anterior")             # recap in part 2


def _run_series(style, n):
    from studio.pipeline import series_script
    r = LocalRepo(":memory:")
    s = r.get_settings()
    s.story_style = style
    out = []
    for i in range(n):
        sc, info = series_script(r, s)
        v = r.create_video(status="published", topic=sc.topic, title=sc.title)
        r.update_video(v["id"], series=info)
        out.append(info)
    return out


def test_story_changes_every_three_videos_without_repeating():
    for style in ("adventure", "lessons"):
        eps = _run_series(style, 30)
        kinds = [(e.get("genre") or e.get("story")) for e in eps[::3]]
        assert all(e["episode"] == i % 3 + 1 for i, e in enumerate(eps))
        assert all(len(set(eps[i]["key"] for i in range(j, j + 3))) == 1 for j in range(0, 30, 3))
        assert all(kinds[i] not in kinds[i + 1:i + 5] for i in range(len(kinds)))   # no story comes back within 4 series


def test_mix_style_alternates_lessons_and_adventures():
    eps = _run_series("mix", 12)
    assert [e.get("kind") == "lesson" for e in eps[::3]] == [True, False, True, False]


def test_portal_only_in_ghost_story():
    from studio.providers.series import GENRES
    uses = {g for g, parts in GENRES.items() for part in parts for *_, act, _w in part if act == "portal"}
    assert uses == {"ghost"}


def test_upload_buttons_youtube_and_tiktok_independent(monkeypatch):
    import studio.publisher as pubmod
    from studio.scheduler import process_jobs
    r = _repo(False)
    v = r.create_video(status="pending_approval", topic="x")
    r.set_oauth("tiktok", {"refresh_token": "t"})
    sent = []
    monkeypatch.setattr(pubmod, "publish_tiktok", lambda repo, s, sec, vid: sent.append(("tt", vid)) or repo.get_video(vid))

    def yt(repo, settings, secrets, vid, force_private=False, immediate=False):
        sent.append(("yt", vid, immediate))
        repo.update_video(vid, status="published", youtube_id="abc")
        return repo.get_video(vid)

    s = r.get_settings()
    s.job_queue = [{"id": "a", "command": "publish", "video_id": v["id"], "platform": "tiktok", "private": False},
                   {"id": "b", "command": "publish", "video_id": v["id"], "platform": "youtube", "private": False}]
    r.save_settings(s)
    process_jobs(r, None, make=None, publish=yt)
    assert sent == [("tt", v["id"]), ("yt", v["id"], True)]


def test_story_library_has_10000_unique_stories_used_in_order():
    from studio.providers import library, lessons, series
    stories = library.load()
    assert len(stories) >= 10_000 and len({s["key"] for s in stories}) == len(stories)
    assert [s["lib"] for s in stories[:5]] == [0, 1, 2, 3, 4]
    for s in stories[::97]:   # every kind of story can be turned into its 3 parts
        for n in (1, 2, 3):
            sc = lessons.lesson_episode(s, n) if s.get("kind") == "lesson" else series.episode(s, n)
            assert sc.scenes and "{" not in sc.narration
    eps = _run_series("mix", 15)
    assert [e["lib"] for e in eps[::3]] == [0, 1, 2, 3, 4]          # one library story per 3 videos, in order
    assert all(e["lib"] == eps[i - i % 3]["lib"] for i, e in enumerate(eps))


def test_scheduled_videos_go_out_alone_when_approval_is_off():
    import datetime as dt
    from studio.scheduler import tick
    r = LocalRepo(":memory:")
    s = r.get_settings()
    s.automation_enabled, s.require_approval, s.schedule = True, False, []
    r.save_settings(s)
    now = dt.datetime.now(dt.timezone.utc)
    key = now.astimezone(__import__("zoneinfo").ZoneInfo(s.timezone)).strftime("%Y-%m-%dT%H:%M")
    v = r.create_video(status="pending_approval", slot_key=key, title="t")
    sent = []
    tick(r, now=now, make=lambda *a, **k: None, publish=lambda repo, st, sec, vid, **k: sent.append(vid))
    assert sent == [v["id"]]
