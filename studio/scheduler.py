"""Cloud scheduler. GitHub Actions calls `python -m studio tick` every 30 minutes (UTC cron).
Slots are computed in America/Chicago with zoneinfo, so daylight-saving changes are handled
automatically. Every slot has a unique key (e.g. 2026-11-30T09:00) stored with a UNIQUE constraint,
so a retried or overlapping run can never create or publish the same slot twice."""
from __future__ import annotations

import datetime as dt
import logging
from zoneinfo import ZoneInfo

from .budget import BudgetExceeded
from .config import ChannelSettings, Secrets
from .db import DuplicateSlot, Repo

log = logging.getLogger("studio")


def slots_for_day(day: dt.date, schedule: list[str], tz: str) -> list[dt.datetime]:
    z = ZoneInfo(tz)
    out = []
    for hhmm in sorted(set(schedule)):
        h, m = (int(x) for x in hhmm.split(":"))
        out.append(dt.datetime(day.year, day.month, day.day, h, m, tzinfo=z))
    return out


def slot_key(t: dt.datetime) -> str:
    return t.strftime("%Y-%m-%dT%H:%M")


def upcoming_slots(now: dt.datetime, settings: ChannelSettings, hours_ahead: float) -> list[dt.datetime]:
    z = ZoneInfo(settings.timezone)
    local = now.astimezone(z)
    res = []
    for d in (local.date(), local.date() + dt.timedelta(days=1)):
        for s in slots_for_day(d, settings.schedule, settings.timezone):
            if local - dt.timedelta(minutes=20) <= s <= local + dt.timedelta(hours=hours_ahead):
                res.append(s)
    return res


def tick(repo: Repo, secrets: Secrets | None = None, now: dt.datetime | None = None, make=None, publish=None) -> dict:
    """1) prepare videos for slots in the next N hours  2) publish approved videos whose slot is due."""
    from .pipeline import make_video
    from .publisher import publish_video

    secrets = secrets or Secrets()
    now = now or dt.datetime.now(dt.timezone.utc)
    make = make or make_video
    publish = publish or publish_video
    report = {"prepared": [], "published": [], "skipped": [], "jobs": []}
    report["jobs"] = process_jobs(repo, secrets, make, publish)
    settings = repo.get_settings()
    if not settings.automation_enabled:
        report["skipped"].append("automation disabled")
        return report
    for s in upcoming_slots(now, settings, settings.prepare_hours_ahead):
        key = slot_key(s)
        if repo.video_for_slot(key):
            continue
        try:
            v = make(repo, settings, secrets, slot_key=key)
            report["prepared"].append(key)
            if v and v.get("status") == "approved":
                pass
        except DuplicateSlot:
            report["skipped"].append(f"{key} already being created")
        except BudgetExceeded as e:
            repo.log_error("tick.budget", str(e))
            report["skipped"].append(str(e))
            break
        except Exception as e:  # logged inside make_video; continue with other slots
            report["skipped"].append(f"{key}: {e}")
    if not settings.require_approval:   # approval turned off: scheduled videos waiting for review go out on their own
        for v in repo.list_videos(status="pending_approval", limit=50):
            if v.get("slot_key"):
                repo.update_video(v["id"], status="approved")
    # publish: approved videos for slots due within the next 15 minutes (or overdue)
    for v in repo.list_videos(status="approved", limit=20):
        key = v.get("slot_key")
        if key:
            when = dt.datetime.strptime(key, "%Y-%m-%dT%H:%M").replace(tzinfo=ZoneInfo(settings.timezone))
            # hourly runs: upload up to 75 min early; public uploads are scheduled with publishAt = slot time
            if when - now.astimezone(ZoneInfo(settings.timezone)) > dt.timedelta(minutes=75):
                continue
        try:
            publish(repo, settings, secrets, v["id"])
            report["published"].append(v["id"])
        except Exception as e:
            repo.log_error("tick.publish", str(e), v["id"])
            report["skipped"].append(f"publish {v['id']}: {e}")
    report["tiktok"] = tiktok_pass(repo, secrets, now)
    return report


def tiktok_pass(repo: Repo, secrets: Secrets, now: dt.datetime, post=None) -> list[str]:
    """Post to TikTok every video already published on YouTube whose slot time has arrived (once each)."""
    from .publisher import publish_tiktok

    settings = repo.get_settings()
    if not settings.tiktok_enabled or not repo.get_oauth("tiktok"):
        return []
    post = post or publish_tiktok
    done = []
    for v in repo.list_videos(status="published", limit=15):
        if v.get("tiktok_publish_id") or v.get("tiktok_status") in ("uploading", "failed"):
            continue
        if v.get("slot_key"):
            when = dt.datetime.strptime(v["slot_key"], "%Y-%m-%dT%H:%M").replace(tzinfo=ZoneInfo(settings.timezone))
            if when > now.astimezone(ZoneInfo(settings.timezone)) + dt.timedelta(minutes=5):
                continue   # same time as YouTube
        try:
            post(repo, settings, secrets, v["id"])
            done.append(v["id"])
        except Exception as e:
            repo.log_error("tiktok", str(e), v["id"])
    return done


def process_jobs(repo: Repo, secrets: Secrets, make, publish) -> list[str]:
    """Run orders queued from the dashboard. Each job is removed from the queue *before* it runs,
    so a crashed or timed-out run can never execute the same order twice."""
    from .publisher import refresh_stats

    settings = repo.get_settings()
    jobs = list(settings.job_queue or [])[:5]
    if not jobs:
        return []
    ids = {j.get("id") for j in jobs}
    fresh = repo.get_settings()
    fresh.job_queue = [j for j in (fresh.job_queue or []) if j.get("id") not in ids]
    repo.save_settings(fresh)
    done = []
    for j in jobs:
        cmd = j.get("command")
        try:
            if cmd == "generate":
                v = make(repo, repo.get_settings(), secrets)
                if j.get("publish") and v:
                    publish_now(repo, secrets, v["id"], publish)
            elif cmd == "publish":
                plat = j.get("platform") or "youtube"
                if plat == "youtube" and j.get("private", True):
                    publish(repo, repo.get_settings(), secrets, j["video_id"], force_private=True)
                else:
                    publish_now(repo, secrets, j["video_id"], publish,
                                platforms=PLATFORMS[plat], force_private=j.get("private", True) or None)
            elif cmd == "stats":
                refresh_stats(repo, secrets)
            else:
                raise ValueError(f"orden desconocida: {cmd}")
            done.append(f"{cmd}: ok")
        except Exception as e:
            repo.log_error(f"job.{cmd}", str(e), j.get("video_id"))
            done.append(f"{cmd}: error {e}")
    return done


PLATFORMS = {"youtube": ("youtube",), "tiktok": ("tiktok",), "both": ("youtube", "tiktok")}


def publish_now(repo: Repo, secrets: Secrets, video_id: str, publish=None, platforms=("youtube", "tiktok"),
                force_private=None, tiktok_mode=None) -> dict:
    """Upload the same video right away to the chosen platforms ('Crear y subir' = YouTube + TikTok).
    Each platform is independent: a failure on one never blocks the other. TikTok is used when connected.
    YouTube is private unless public publishing has been enabled in the dashboard."""
    from .publisher import publish_tiktok, publish_video

    publish = publish or publish_video
    s = repo.get_settings()
    if tiktok_mode:   # one-off override, e.g. "draft" while TikTok hasn't audited the app
        s.tiktok_mode = tiktok_mode
    if force_private is None:
        force_private = not s.public_publishing_enabled
    v, first_err = repo.get_video(video_id), None
    if "youtube" in platforms and not v.get("youtube_id"):
        try:
            if v["status"] not in ("approved", "uploading"):
                repo.update_video(video_id, status="approved")
            import inspect
            extra = {"immediate": True} if "immediate" in inspect.signature(publish).parameters else {}
            v = publish(repo, s, secrets, video_id, force_private=force_private, **extra)
        except Exception as e:
            repo.log_error("youtube", str(e), video_id)
            first_err = e
    if "tiktok" in platforms and repo.get_oauth("tiktok"):
        try:
            v = publish_tiktok(repo, s, secrets, video_id)
        except Exception as e:
            repo.log_error("tiktok", str(e), video_id)
            first_err = first_err or e
    elif "tiktok" in platforms and platforms == ("tiktok",):
        first_err = RuntimeError("TikTok no está conectado: Más → Conectar TikTok.")
    if first_err:
        raise first_err
    return repo.get_video(video_id) or v
