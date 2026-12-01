"""TikTok Content Posting API v2 (official) with OAuth 2.0 (Login Kit).
Scopes: user.info.basic, video.publish (direct post), video.upload (send to the creator's inbox as a draft).
Until TikTok audits the app, direct posts are restricted to private visibility (SELF_ONLY)."""
from __future__ import annotations

import datetime as dt
import math
import time
from pathlib import Path
from urllib.parse import urlencode

import httpx

API = "https://open.tiktokapis.com"
AUTH_URL = "https://www.tiktok.com/v2/auth/authorize/"
SCOPES = ["user.info.basic", "video.publish", "video.upload"]
MIN_CHUNK, MAX_CHUNK = 5 * 1024 * 1024, 64 * 1024 * 1024


class TikTokAuthError(Exception):
    """Refresh token invalid/expired: reconnect TikTok from the dashboard."""


def auth_url(client_key: str, redirect_uri: str, state: str) -> str:
    return AUTH_URL + "?" + urlencode({"client_key": client_key, "scope": ",".join(SCOPES), "response_type": "code",
                                       "redirect_uri": redirect_uri, "state": state})


def chunk_plan(size: int) -> tuple[int, int]:
    """(chunk_size, total_chunk_count) following TikTok's rules: a single chunk if the file is < 64 MB,
    otherwise 10 MB chunks with the remainder merged into the last one."""
    if size <= MAX_CHUNK:
        return size, 1
    chunk = 10 * 1024 * 1024
    return chunk, max(1, size // chunk)


def caption(title: str, hashtags: list[str], max_len: int = 2200) -> str:
    tags = " ".join(t if t.startswith("#") else f"#{t}" for t in hashtags if t.lower() != "#shorts")
    text = f"{title}\n\n{tags} #fyp #parati".strip()
    return text[:max_len]


class TikTok:
    def __init__(self, repo, client_key: str, client_secret: str):
        self.repo, self.key, self.secret = repo, client_key, client_secret
        self._token, self._exp = None, 0.0

    def _access_token(self) -> str:
        if self._token and time.time() < self._exp - 60:
            return self._token
        stored = self.repo.get_oauth("tiktok")
        if not stored or not stored.get("refresh_token"):
            raise TikTokAuthError("TikTok no está conectado. Conéctalo desde el panel → Más → TikTok.")
        r = httpx.post(f"{API}/v2/oauth/token/", timeout=30, headers={"Content-Type": "application/x-www-form-urlencoded"},
                       data={"client_key": self.key, "client_secret": self.secret, "grant_type": "refresh_token",
                             "refresh_token": stored["refresh_token"]})
        d = r.json()
        if r.status_code >= 400 or d.get("error"):
            stored["status"] = "reconnect_required"
            self.repo.set_oauth("tiktok", stored)
            raise TikTokAuthError(f"TikTok pidió volver a conectar la cuenta ({d.get('error_description') or d.get('error') or r.status_code}).")
        self._token, self._exp = d["access_token"], time.time() + int(d.get("expires_in", 86400))
        stored.update({"refresh_token": d.get("refresh_token", stored["refresh_token"]), "status": "ok",
                       "last_refresh": dt.datetime.now(dt.timezone.utc).isoformat()})
        self.repo.set_oauth("tiktok", stored)
        return self._token

    def _post(self, path: str, body: dict) -> dict:
        r = httpx.post(f"{API}{path}", json=body, timeout=60,
                       headers={"Authorization": f"Bearer {self._access_token()}", "Content-Type": "application/json; charset=UTF-8"})
        d = r.json()
        err = (d.get("error") or {})
        if r.status_code >= 400 or (err.get("code") not in (None, "ok")):
            raise RuntimeError(f"TikTok {path}: {err.get('code')} {err.get('message')}")
        return d.get("data") or {}

    def creator_info(self) -> dict:
        return self._post("/v2/post/publish/creator_info/query/", {})

    @staticmethod
    def build_post_info(title: str, privacy: str, info: dict | None = None, ai_generated: bool = True) -> dict:
        allowed = (info or {}).get("privacy_level_options") or [privacy]
        if privacy not in allowed:   # e.g. unaudited apps / private accounts only allow SELF_ONLY
            privacy = "SELF_ONLY" if "SELF_ONLY" in allowed else allowed[0]
        return {"title": title, "privacy_level": privacy, "disable_duet": False, "disable_comment": False,
                "disable_stitch": False, "video_cover_timestamp_ms": 1000, "is_aigc": bool(ai_generated)}

    def upload(self, mp4: Path, title: str, mode: str = "direct", privacy: str = "SELF_ONLY", ai_generated: bool = True) -> dict:
        """mode 'direct' publishes (video.publish); mode 'draft' sends it to the creator's TikTok inbox (video.upload)."""
        size = Path(mp4).stat().st_size
        chunk, count = chunk_plan(size)
        source = {"source": "FILE_UPLOAD", "video_size": size, "chunk_size": chunk, "total_chunk_count": count}
        if mode == "draft":
            init = self._post("/v2/post/publish/inbox/video/init/", {"source_info": source})
            post_info = None
        else:
            info = self.creator_info()
            post_info = self.build_post_info(title, privacy, info, ai_generated)
            init = self._post("/v2/post/publish/video/init/", {"post_info": post_info, "source_info": source})
        url, pid = init["upload_url"], init["publish_id"]
        with open(mp4, "rb") as fh:
            for i in range(count):
                start = i * chunk
                end = size - 1 if i == count - 1 else start + chunk - 1
                fh.seek(start)
                data = fh.read(end - start + 1)
                for attempt in range(4):
                    try:
                        r = httpx.put(url, content=data, timeout=600, headers={"Content-Type": "video/mp4", "Content-Length": str(len(data)),
                                                                               "Content-Range": f"bytes {start}-{end}/{size}"})
                        if r.status_code in (200, 201, 206):
                            break
                    except httpx.TransportError:
                        pass
                    time.sleep(2 ** attempt)
                else:
                    raise ConnectionError("La subida a TikTok falló tras varios intentos.")
        return {"publish_id": pid, "mode": mode, "privacy": (post_info or {}).get("privacy_level", "DRAFT")}

    def status(self, publish_id: str) -> dict:
        return self._post("/v2/post/publish/status/fetch/", {"publish_id": publish_id})

    def wait(self, publish_id: str, timeout_s: int = 300) -> dict:
        t0 = time.time()
        while time.time() - t0 < timeout_s:
            st = self.status(publish_id)
            if st.get("status") in ("PUBLISH_COMPLETE", "SEND_TO_USER_INBOX", "FAILED"):
                return st
            time.sleep(8)
        return {"status": "PROCESSING"}


def _chunks_ok(size: int) -> bool:
    c, n = chunk_plan(size)
    return n >= 1 and (n == 1 or MIN_CHUNK <= c <= MAX_CHUNK) and math.isfinite(c)
