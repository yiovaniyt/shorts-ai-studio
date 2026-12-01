"""Publishing with duplicate protection.
- a video row moves approved -> uploading -> published; only 'approved' rows are picked up
- the resumable session URL is saved before bytes are sent, so a crash resumes instead of re-uploading
- public publishing stays OFF (private uploads only) until `public_publishing_enabled` is turned on"""
from __future__ import annotations

import datetime as dt
from pathlib import Path

from .config import WORK, ChannelSettings, Secrets
from .db import Repo
from .youtube.client import YouTube


def publish_video(repo: Repo, settings: ChannelSettings, secrets: Secrets, video_id: str, force_private: bool = False,
                  immediate: bool = False) -> dict:
    """immediate=True (the dashboard's 'Subir a YouTube' button) uploads now instead of scheduling for the slot."""
    v = repo.get_video(video_id)
    if not v:
        raise ValueError("video not found")
    if v.get("youtube_id"):
        return v  # already published: never upload twice
    if v["status"] not in ("approved", "uploading"):
        raise ValueError(f"video status is {v['status']}, expected approved")
    if not (secrets.google_client_id and secrets.google_client_secret):
        raise RuntimeError("Faltan GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET en GitHub Secrets.")
    yt = YouTube(repo, secrets.google_client_id, secrets.google_client_secret)
    local = Path(v.get("local_path") or "")
    if not local.exists():
        local = WORK / "dl" / f"{video_id}.mp4"
        local.parent.mkdir(parents=True, exist_ok=True)
        repo.download_file(v["file"], local)
    script = v.get("script") or {}
    tags = script.get("hashtags") or ["#Shorts"]
    if "#Shorts" not in tags:
        tags = ["#Shorts", *tags]
    desc = (script.get("description") or v.get("title") or "")
    if not any(t in desc for t in tags):
        desc += "\n\n" + " ".join(tags)
    credits = [c for c in v.get("credits", []) if c.get("source") == "pexels" and c.get("credit")]
    if credits:
        desc += "\n\nVideos: Pexels (" + ", ".join(sorted({c["credit"] for c in credits})) + ")"
    public = settings.public_publishing_enabled and not force_private
    publish_at = None
    if public and v.get("slot_key") and not immediate:
        from zoneinfo import ZoneInfo
        when = dt.datetime.strptime(v["slot_key"], "%Y-%m-%dT%H:%M").replace(tzinfo=ZoneInfo(settings.timezone))
        if when > dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=2):
            publish_at = when
    meta = YouTube.build_metadata(v.get("title") or "Short", desc, tags, v.get("language") or settings.language,
                                  "public" if public else "private", publish_at, settings.synthetic_media, settings.made_for_kids)
    repo.update_video(video_id, status="uploading")
    try:
        res = yt.upload(local, meta, resume_url=v.get("upload_session"),
                        on_session=lambda url: repo.update_video(video_id, upload_session=url))
    except Exception:
        repo.update_video(video_id, status="approved")  # retry next tick, same session URL
        raise
    yid = res["id"]
    repo.update_video(video_id, status="published", youtube_id=yid, youtube_url=f"https://youtube.com/shorts/{yid}",
                      privacy=meta["status"]["privacyStatus"], publish_at=meta["status"].get("publishAt"),
                      published_at=dt.datetime.now(dt.timezone.utc).isoformat(), upload_session=None)
    return repo.get_video(video_id)


def refresh_stats(repo: Repo, secrets: Secrets) -> int:
    vids = [v for v in repo.list_videos(status="published", limit=200) if v.get("youtube_id")]
    if not vids:
        return 0
    yt = YouTube(repo, secrets.google_client_id, secrets.google_client_secret)
    stats = yt.stats([v["youtube_id"] for v in vids])
    for v in vids:
        if v["youtube_id"] in stats:
            repo.update_video(v["id"], stats=stats[v["youtube_id"]], stats_at=dt.datetime.now(dt.timezone.utc).isoformat())
    return len(stats)


def publish_tiktok(repo: Repo, settings: ChannelSettings, secrets: Secrets, video_id: str) -> dict:
    """Post an already-rendered video to TikTok (once). Independent from YouTube: a TikTok failure never blocks YouTube."""
    from .tiktok.client import TikTok, caption

    v = repo.get_video(video_id)
    if not v or v.get("tiktok_publish_id"):
        return v
    if not (secrets.tiktok_client_key and secrets.tiktok_client_secret):
        raise RuntimeError("Faltan TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET en GitHub Secrets.")
    local = Path(v.get("local_path") or "")
    if not local.exists():
        local = WORK / "dl" / f"{video_id}.mp4"
        local.parent.mkdir(parents=True, exist_ok=True)
        repo.download_file(v["file"], local)
    script = v.get("script") or {}
    text = caption(v.get("title") or "", script.get("hashtags") or [])
    tt = TikTok(repo, secrets.tiktok_client_key, secrets.tiktok_client_secret)
    repo.update_video(video_id, tiktok_status="uploading")
    try:
        res = tt.upload(local, text, mode=settings.tiktok_mode, privacy=settings.tiktok_privacy, ai_generated=settings.synthetic_media)
    except Exception as e:
        repo.update_video(video_id, tiktok_status="failed", tiktok_error=str(e)[:500])
        raise
    repo.update_video(video_id, tiktok_publish_id=res["publish_id"], tiktok_status="sent", tiktok_mode=res["mode"],
                      tiktok_privacy=res["privacy"], tiktok_at=dt.datetime.now(dt.timezone.utc).isoformat())
    try:
        st = tt.wait(res["publish_id"], timeout_s=240)
        repo.update_video(video_id, tiktok_status=st.get("status", "PROCESSING"), tiktok_fail_reason=st.get("fail_reason"))
    except Exception:
        pass
    return repo.get_video(video_id)
