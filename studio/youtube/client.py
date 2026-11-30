"""YouTube Data API v3 over OAuth 2.0 (official endpoints, minimal scopes).
Scopes: youtube.upload (upload only) + youtube.readonly (read stats of our own videos)."""
from __future__ import annotations

import datetime as dt
import json
import time
from pathlib import Path
from urllib.parse import urlencode

import httpx

SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"]
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"


class YouTubeAuthError(Exception):
    """The refresh token is invalid/revoked: the owner must reconnect from the dashboard."""


def auth_url(client_id: str, redirect_uri: str, state: str) -> str:
    return AUTH_URL + "?" + urlencode({
        "client_id": client_id, "redirect_uri": redirect_uri, "response_type": "code",
        "scope": " ".join(SCOPES), "access_type": "offline", "prompt": "consent",
        "include_granted_scopes": "true", "state": state})


def exchange_code(client_id: str, client_secret: str, code: str, redirect_uri: str) -> dict:
    r = httpx.post(TOKEN_URL, data={"code": code, "client_id": client_id, "client_secret": client_secret,
                                    "redirect_uri": redirect_uri, "grant_type": "authorization_code"}, timeout=30)
    r.raise_for_status()
    return r.json()


class YouTube:
    def __init__(self, repo, client_id: str, client_secret: str):
        self.repo, self.cid, self.secret = repo, client_id, client_secret
        self._token, self._exp = None, 0.0

    def _access_token(self) -> str:
        if self._token and time.time() < self._exp - 60:
            return self._token
        stored = self.repo.get_oauth("youtube")
        if not stored or not stored.get("refresh_token"):
            raise YouTubeAuthError("Canal de YouTube no conectado. Conéctalo desde el panel → YouTube.")
        for attempt in range(4):
            try:
                r = httpx.post(TOKEN_URL, data={"client_id": self.cid, "client_secret": self.secret,
                                                "refresh_token": stored["refresh_token"], "grant_type": "refresh_token"}, timeout=30)
            except httpx.TransportError:
                time.sleep(2 ** attempt)
                continue
            if r.status_code in (400, 401) and "invalid_grant" in r.text:
                stored["status"] = "reconnect_required"
                self.repo.set_oauth("youtube", stored)
                raise YouTubeAuthError("Google revocó o expiró el acceso (invalid_grant). Vuelve a conectar el canal desde el panel.")
            r.raise_for_status()
            d = r.json()
            self._token, self._exp = d["access_token"], time.time() + d.get("expires_in", 3600)
            stored.update({"status": "ok", "last_refresh": dt.datetime.now(dt.timezone.utc).isoformat()})
            self.repo.set_oauth("youtube", stored)
            return self._token
        raise ConnectionError("No se pudo contactar a Google para renovar el token.")

    def _h(self):
        return {"Authorization": f"Bearer {self._access_token()}"}

    def channel(self) -> dict:
        r = httpx.get("https://www.googleapis.com/youtube/v3/channels", headers=self._h(), params={"part": "snippet,statistics", "mine": "true"}, timeout=30)
        r.raise_for_status()
        items = r.json().get("items", [])
        return items[0] if items else {}

    @staticmethod
    def build_metadata(title: str, description: str, tags: list[str], language: str, privacy: str,
                       publish_at: dt.datetime | None, synthetic: bool, made_for_kids: bool) -> dict:
        status = {"privacyStatus": privacy, "selfDeclaredMadeForKids": made_for_kids, "containsSyntheticMedia": synthetic,
                  "embeddable": True}
        if publish_at is not None:
            status["privacyStatus"] = "private"   # YouTube requires private + publishAt for scheduling
            status["publishAt"] = publish_at.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        return {
            "snippet": {"title": title[:100], "description": description[:4900], "tags": [t.lstrip("#") for t in tags][:15],
                        "categoryId": "24", "defaultLanguage": language, "defaultAudioLanguage": language},
            "status": status,
        }

    def upload(self, mp4: Path, metadata: dict, resume_url: str | None = None, on_session=None) -> dict:
        """Resumable upload. `on_session(url)` lets the caller persist the session URL so a crashed run
        resumes the same upload instead of creating a duplicate video."""
        size = Path(mp4).stat().st_size
        if not resume_url:
            r = httpx.post("https://www.googleapis.com/upload/youtube/v3/videos",
                           params={"uploadType": "resumable", "part": "snippet,status"},
                           headers={**self._h(), "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": str(size),
                                    "Content-Type": "application/json; charset=UTF-8"},
                           content=json.dumps(metadata), timeout=60)
            r.raise_for_status()
            resume_url = r.headers["Location"]
            if on_session:
                on_session(resume_url)
        offset = 0
        q = httpx.put(resume_url, headers={**self._h(), "Content-Range": f"bytes */{size}"}, timeout=60)
        if q.status_code in (200, 201):
            return q.json()
        if q.status_code == 308 and "Range" in q.headers:
            offset = int(q.headers["Range"].split("-")[1]) + 1
        with open(mp4, "rb") as fh:
            fh.seek(offset)
            data = fh.read()
        for attempt in range(5):
            try:
                r = httpx.put(resume_url, headers={**self._h(), "Content-Length": str(len(data)),
                                                   "Content-Range": f"bytes {offset}-{size - 1}/{size}"},
                              content=data, timeout=600)
                if r.status_code in (200, 201):
                    return r.json()
                if r.status_code >= 500:
                    time.sleep(2 ** attempt)
                    continue
                r.raise_for_status()
            except httpx.TransportError:
                time.sleep(2 ** attempt)
        raise ConnectionError("La subida a YouTube falló tras 5 intentos; se reanudará en la próxima ejecución.")

    def stats(self, ids: list[str]) -> dict[str, dict]:
        out = {}
        for i in range(0, len(ids), 50):
            r = httpx.get("https://www.googleapis.com/youtube/v3/videos", headers=self._h(), timeout=30,
                          params={"part": "statistics,status", "id": ",".join(ids[i:i + 50])})
            r.raise_for_status()
            for it in r.json().get("items", []):
                out[it["id"]] = {**it.get("statistics", {}), "privacy": it["status"]["privacyStatus"]}
        return out
