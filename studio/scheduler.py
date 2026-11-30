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
    settings = repo.get_settings()
    report = {"prepared": [], "published": [], "skipped": []}
    if not settings.automation_enabled:
        report["skipped"].append("automation disabled")
        return report
    make = make or make_video
    publish = publish or publish_video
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
    # publish: approved videos for slots due within the next 15 minutes (or overdue)
    for v in repo.list_videos(status="approved", limit=20):
        key = v.get("slot_key")
        if key:
            when = dt.datetime.strptime(key, "%Y-%m-%dT%H:%M").replace(tzinfo=ZoneInfo(settings.timezone))
            if when - now.astimezone(ZoneInfo(settings.timezone)) > dt.timedelta(minutes=15):
                continue
        try:
            publish(repo, settings, secrets, v["id"])
            report["published"].append(v["id"])
        except Exception as e:
            repo.log_error("tick.publish", str(e), v["id"])
            report["skipped"].append(f"publish {v['id']}: {e}")
    return report
