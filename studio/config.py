"""Configuration: secrets come only from environment variables (GitHub Secrets / Vercel env).
Editable channel settings live in the database (settings table) and are edited from the dashboard."""
from __future__ import annotations

import os
from dataclasses import asdict, dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
WORK = Path(os.environ.get("STUDIO_WORKDIR", ROOT / "work"))


def env(name: str, default: str | None = None) -> str | None:
    v = os.environ.get(name)
    return v if v not in (None, "") else default


@dataclass
class Secrets:
    anthropic_api_key: str | None = field(default_factory=lambda: env("ANTHROPIC_API_KEY"))
    elevenlabs_api_key: str | None = field(default_factory=lambda: env("ELEVENLABS_API_KEY"))
    pexels_api_key: str | None = field(default_factory=lambda: env("PEXELS_API_KEY"))
    supabase_url: str | None = field(default_factory=lambda: env("SUPABASE_URL"))
    supabase_service_key: str | None = field(default_factory=lambda: env("SUPABASE_SERVICE_ROLE_KEY"))
    google_client_id: str | None = field(default_factory=lambda: env("GOOGLE_CLIENT_ID"))
    google_client_secret: str | None = field(default_factory=lambda: env("GOOGLE_CLIENT_SECRET"))
    youtube_api_key: str | None = field(default_factory=lambda: env("YOUTUBE_API_KEY"))


@dataclass
class ChannelSettings:
    """Defaults. The dashboard overrides them in the `settings` table."""
    automation_enabled: bool = False
    # Public auto-publishing stays OFF until the owner confirms tests work.
    public_publishing_enabled: bool = False
    require_approval: bool = True
    theme: str = "misterios e historias de suspenso para toda la familia"
    language: str = "es"            # "es" | "en"
    duration_seconds: int = 45      # 30..60
    voice_id: str = "auto"          # ElevenLabs voice id, or "auto"
    timezone: str = "America/Chicago"
    schedule: list[str] = field(default_factory=lambda: ["09:00", "14:00", "20:00"])
    daily_budget_usd: float = 2.0
    synthetic_media: bool = True    # declare altered/synthetic content to YouTube
    made_for_kids: bool = False
    llm_model: str = "claude-opus-5-5"
    story_style: str = "lessons"    # "lessons" (stories with a moral) | "adventure" (mystery series)
    visual_style: str = "3d"        # "3d" animated characters | "stock" real clips | "mix" (3D for stories)
    prepare_hours_ahead: float = 3.0
    # Orders left by the dashboard (picked up by the next cloud run): [{"id","command","video_id","private"}]
    job_queue: list = field(default_factory=list)

    @classmethod
    def from_dict(cls, d: dict | None) -> "ChannelSettings":
        s = cls()
        for k, v in (d or {}).items():
            if hasattr(s, k) and v is not None:
                setattr(s, k, v)
        s.duration_seconds = max(30, min(60, int(s.duration_seconds)))
        if s.language not in ("es", "en"):
            s.language = "es"
        return s

    def to_dict(self) -> dict:
        return asdict(self)
