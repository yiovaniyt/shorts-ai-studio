"""Storage layer. SupabaseRepo talks to Supabase (PostgREST + Storage) with the service role key,
which only exists in GitHub Secrets. LocalRepo (SQLite) is used for tests and offline runs."""
from __future__ import annotations

import datetime as dt
import json
import sqlite3
import uuid
from pathlib import Path
from typing import Any

import httpx

from .config import WORK, ChannelSettings, Secrets

VIDEO_STATUSES = ("generating", "pending_approval", "approved", "rejected", "uploading", "published", "failed")


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


class Repo:
    # settings
    def get_settings(self) -> ChannelSettings: ...
    def save_settings(self, s: ChannelSettings) -> None: ...
    # videos
    def create_video(self, **fields) -> dict: ...
    def update_video(self, vid: str, **fields) -> None: ...
    def get_video(self, vid: str) -> dict | None: ...
    def video_for_slot(self, slot_key: str) -> dict | None: ...
    def list_videos(self, status: str | None = None, limit: int = 50) -> list[dict]: ...
    def recent_topics(self, limit: int = 60) -> list[str]: ...
    # costs / errors
    def add_cost(self, provider: str, usd: float, detail: str = "") -> None: ...
    def cost_since(self, since_iso: str) -> float: ...
    def log_error(self, where: str, message: str, video_id: str | None = None) -> None: ...
    # secrets that the app itself obtains (YouTube refresh token)
    def get_oauth(self, provider: str) -> dict | None: ...
    def set_oauth(self, provider: str, data: dict) -> None: ...
    # files
    def upload_file(self, local: Path, remote: str, content_type: str) -> str: ...
    def download_file(self, remote: str, local: Path) -> Path: ...


class LocalRepo(Repo):
    def __init__(self, path: Path | str | None = None):
        self.path = str(path or (WORK / "studio.db"))
        if self.path != ":memory:":
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self.c = sqlite3.connect(self.path)
        self.c.row_factory = sqlite3.Row
        self.c.executescript(
            """
            create table if not exists settings(id int primary key, data text);
            create table if not exists videos(id text primary key, created_at text, updated_at text, slot_key text unique,
              status text, topic text, title text, language text, data text);
            create table if not exists costs(id integer primary key autoincrement, created_at text, provider text, usd real, detail text);
            create table if not exists errors(id integer primary key autoincrement, created_at text, location text, message text, video_id text);
            create table if not exists oauth_tokens(provider text primary key, data text, updated_at text);
            """
        )
        self.files = Path(self.path).parent / "storage" if self.path != ":memory:" else WORK / "storage"

    def get_settings(self):
        r = self.c.execute("select data from settings where id=1").fetchone()
        return ChannelSettings.from_dict(json.loads(r["data"]) if r else None)

    def save_settings(self, s):
        self.c.execute("insert or replace into settings(id,data) values(1,?)", (json.dumps(s.to_dict()),))
        self.c.commit()

    _cols = ("id", "created_at", "updated_at", "slot_key", "status", "topic", "title", "language")

    def _row(self, r):
        if not r:
            return None
        d = json.loads(r["data"] or "{}")
        d.update({k: r[k] for k in self._cols})
        return d

    def create_video(self, **f):
        vid = f.pop("id", None) or str(uuid.uuid4())
        t = now_iso()
        base = {k: f.pop(k, None) for k in ("slot_key", "status", "topic", "title", "language")}
        try:
            self.c.execute(
                "insert into videos(id,created_at,updated_at,slot_key,status,topic,title,language,data) values(?,?,?,?,?,?,?,?,?)",
                (vid, t, t, base["slot_key"], base["status"] or "generating", base["topic"], base["title"], base["language"], json.dumps(f)),
            )
        except sqlite3.IntegrityError as e:
            raise DuplicateSlot(base["slot_key"]) from e
        self.c.commit()
        return self.get_video(vid)

    def update_video(self, vid, **f):
        cur = self.get_video(vid) or {}
        base = {k: f.pop(k, cur.get(k)) for k in ("slot_key", "status", "topic", "title", "language")}
        data = {k: v for k, v in cur.items() if k not in self._cols}
        data.update(f)
        self.c.execute(
            "update videos set updated_at=?,slot_key=?,status=?,topic=?,title=?,language=?,data=? where id=?",
            (now_iso(), base["slot_key"], base["status"], base["topic"], base["title"], base["language"], json.dumps(data), vid),
        )
        self.c.commit()

    def get_video(self, vid):
        return self._row(self.c.execute("select * from videos where id=?", (vid,)).fetchone())

    def video_for_slot(self, slot_key):
        return self._row(self.c.execute("select * from videos where slot_key=?", (slot_key,)).fetchone())

    def list_videos(self, status=None, limit=50):
        q, a = "select * from videos", ()
        if status:
            q, a = q + " where status=?", (status,)
        return [self._row(r) for r in self.c.execute(q + " order by created_at desc limit ?", (*a, limit))]

    def recent_topics(self, limit=60):
        return [r["topic"] for r in self.c.execute("select topic from videos where topic is not null order by created_at desc limit ?", (limit,))]

    def add_cost(self, provider, usd, detail=""):
        self.c.execute("insert into costs(created_at,provider,usd,detail) values(?,?,?,?)", (now_iso(), provider, usd, detail))
        self.c.commit()

    def cost_since(self, since_iso):
        r = self.c.execute("select coalesce(sum(usd),0) s from costs where created_at>=?", (since_iso,)).fetchone()
        return float(r["s"])

    def log_error(self, where, message, video_id=None):
        self.c.execute("insert into errors(created_at,location,message,video_id) values(?,?,?,?)", (now_iso(), where, message[:4000], video_id))
        self.c.commit()

    def get_oauth(self, provider):
        r = self.c.execute("select data from oauth_tokens where provider=?", (provider,)).fetchone()
        return json.loads(r["data"]) if r else None

    def set_oauth(self, provider, data):
        self.c.execute("insert or replace into oauth_tokens(provider,data,updated_at) values(?,?,?)", (provider, json.dumps(data), now_iso()))
        self.c.commit()

    def upload_file(self, local, remote, content_type):
        dst = self.files / remote
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(Path(local).read_bytes())
        return str(dst)

    def download_file(self, remote, local):
        Path(local).write_bytes((self.files / remote).read_bytes())
        return Path(local)


class DuplicateSlot(Exception):
    pass


class SupabaseRepo(Repo):
    BUCKET = "videos"

    def __init__(self, url: str, key: str):
        url = url.strip().rstrip("/")
        for suffix in ("/rest/v1", "/storage/v1"):
            if url.endswith(suffix):
                url = url[: -len(suffix)]
        self.url = url
        # New-style secret keys (sb_secret_...) go only in `apikey`; legacy service_role JWTs also as Bearer.
        self.h = {"apikey": key, "Content-Type": "application/json"}
        if not key.startswith("sb_"):
            self.h["Authorization"] = f"Bearer {key}"
        self.http = httpx.Client(timeout=60)

    def _rest(self, method, table, params=None, body=None, prefer=None):
        h = dict(self.h)
        if prefer:
            h["Prefer"] = prefer
        r = self.http.request(method, f"{self.url}/rest/v1/{table}", params=params, json=body, headers=h)
        if r.status_code == 409:
            raise DuplicateSlot(str(body))
        r.raise_for_status()
        return r.json() if r.content else None

    def get_settings(self):
        rows = self._rest("GET", "settings", {"id": "eq.1", "select": "data"})
        return ChannelSettings.from_dict(rows[0]["data"] if rows else None)

    def save_settings(self, s):
        self._rest("POST", "settings", body={"id": 1, "data": s.to_dict()}, prefer="resolution=merge-duplicates")

    def create_video(self, **f):
        row = {k: f.pop(k) for k in ("id", "slot_key", "status", "topic", "title", "language") if k in f}
        row.setdefault("status", "generating")
        row["data"] = f
        return self._flat(self._rest("POST", "videos", body=row, prefer="return=representation")[0])

    @staticmethod
    def _flat(r):
        if not r:
            return None
        d = dict(r.pop("data") or {})
        d.update(r)
        return d

    def update_video(self, vid, **f):
        cur = self.get_video(vid) or {}
        row = {k: f.pop(k) for k in ("slot_key", "status", "topic", "title", "language") if k in f}
        data = {k: v for k, v in cur.items() if k not in ("id", "created_at", "updated_at", "slot_key", "status", "topic", "title", "language")}
        data.update(f)
        row["data"] = data
        row["updated_at"] = now_iso()
        self._rest("PATCH", "videos", {"id": f"eq.{vid}"}, row)

    def get_video(self, vid):
        rows = self._rest("GET", "videos", {"id": f"eq.{vid}", "select": "*"})
        return self._flat(rows[0]) if rows else None

    def video_for_slot(self, slot_key):
        rows = self._rest("GET", "videos", {"slot_key": f"eq.{slot_key}", "select": "*"})
        return self._flat(rows[0]) if rows else None

    def list_videos(self, status=None, limit=50):
        p = {"select": "*", "order": "created_at.desc", "limit": str(limit)}
        if status:
            p["status"] = f"eq.{status}"
        return [self._flat(r) for r in self._rest("GET", "videos", p)]

    def recent_topics(self, limit=60):
        rows = self._rest("GET", "videos", {"select": "topic", "order": "created_at.desc", "limit": str(limit), "topic": "not.is.null"})
        return [r["topic"] for r in rows]

    def add_cost(self, provider, usd, detail=""):
        self._rest("POST", "costs", body={"provider": provider, "usd": usd, "detail": detail})

    def cost_since(self, since_iso):
        rows = self._rest("GET", "costs", {"select": "usd", "created_at": f"gte.{since_iso}"})
        return float(sum(r["usd"] for r in rows))

    def log_error(self, where, message, video_id=None):
        try:
            self._rest("POST", "errors", body={"location": where, "message": message[:4000], "video_id": video_id})
        except Exception:  # never let error logging crash the run
            pass

    def get_oauth(self, provider):
        rows = self._rest("GET", "oauth_tokens", {"provider": f"eq.{provider}", "select": "data"})
        return rows[0]["data"] if rows else None

    def set_oauth(self, provider, data):
        self._rest("POST", "oauth_tokens", body={"provider": provider, "data": data, "updated_at": now_iso()}, prefer="resolution=merge-duplicates")

    def upload_file(self, local, remote, content_type):
        h = {k: v for k, v in self.h.items() if k != "Content-Type"}
        h.update({"Content-Type": content_type, "x-upsert": "true"})
        with open(local, "rb") as fh:
            r = self.http.post(f"{self.url}/storage/v1/object/{self.BUCKET}/{remote}", content=fh.read(), headers=h, timeout=300)
        r.raise_for_status()
        return remote

    def download_file(self, remote, local):
        r = self.http.get(f"{self.url}/storage/v1/object/{self.BUCKET}/{remote}", headers=self.h, timeout=300)
        r.raise_for_status()
        Path(local).write_bytes(r.content)
        return Path(local)


def get_repo(secrets: Secrets | None = None) -> Repo:
    s = secrets or Secrets()
    if s.supabase_url and s.supabase_service_key:
        return SupabaseRepo(s.supabase_url, s.supabase_service_key)
    return LocalRepo()


def jsonable(x: Any) -> Any:
    return json.loads(json.dumps(x, default=str))
