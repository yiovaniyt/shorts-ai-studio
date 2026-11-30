"""Trend inspiration. Only titles are passed to the writer as inspiration; scripts are always original."""
from __future__ import annotations

import xml.etree.ElementTree as ET

import httpx


def google_trends(geo: str = "US", limit: int = 15) -> list[str]:
    try:
        r = httpx.get("https://trends.google.com/trending/rss", params={"geo": geo}, timeout=20, follow_redirects=True)
        r.raise_for_status()
        return [i.findtext("title") for i in ET.fromstring(r.text).iter("item")][:limit]
    except Exception:
        return []


def youtube_popular(api_key: str | None, region: str = "US", limit: int = 15) -> list[str]:
    if not api_key:
        return []
    try:
        r = httpx.get("https://www.googleapis.com/youtube/v3/videos", timeout=20, params={
            "part": "snippet", "chart": "mostPopular", "regionCode": region, "maxResults": limit, "key": api_key})
        r.raise_for_status()
        return [i["snippet"]["title"] for i in r.json().get("items", [])]
    except Exception:
        return []


def inspiration(language: str, youtube_key: str | None) -> list[str]:
    geo = "MX" if language == "es" else "US"
    return google_trends(geo) + youtube_popular(youtube_key, geo)
