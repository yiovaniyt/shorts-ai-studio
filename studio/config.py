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
    tiktok_client_key: str | None = field(default_factory=lambda: env("TIKTOK_CLIENT_KEY"))
    tiktok_client_secret: str | None = field(default_factory=lambda: env("TIKTOK_CLIENT_SECRET"))


@dataclass
class ChannelSettings:
    """Defaults. The dashboard overrides them in the `settings` table."""
    automation_enabled: bool = False
    # Public auto-publishing stays OFF until the owner confirms tests work.
    public_publishing_enabled: bool = False
    require_approval: bool = False   # True = every scheduled video waits for 'Aprobar' in the dashboard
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
    tiktok_enabled: bool = False    # also post every video to TikTok
    tiktok_mode: str = "direct"     # "direct" (publish) | "draft" (send to the TikTok inbox, you tap Publish)
    tiktok_privacy: str = "SELF_ONLY"   # SELF_ONLY until TikTok audits the app; then PUBLIC_TO_EVERYONE
    story_style: str = "lessons"    # "lessons" (stories with a moral) | "adventure" (mystery series) | "mix" (alternate)
    visual_style: str = "3d"        # "3d" animated characters | "stock" real clips | "mix" (3D for stories)
    # "auto": with ANTHROPIC_API_KEY, Claude writes a brand-new 3-part story on a different theme for every series
    # (one call per story, ~$0.15); without a key, the free story library. "templates": always the free library.
    story_writer: str = "auto"
    # With Claude stories: build each new story around something trending today (family-safe only), else a rotating theme.
    trending_stories: bool = True
    # "3d" = the original lit 3D look; "2d" = flat cartoon look (cel shading, ink outlines, flat side camera) on the same engine.
    animation_look: str = "2d"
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
