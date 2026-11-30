"""Daily spend guard. Every paid call asks `guard.reserve()` first and records real cost after."""
from __future__ import annotations

import datetime as dt
from zoneinfo import ZoneInfo

# Approximate list prices (USD). Keep conservative; the dashboard shows recorded spend.
PRICES = {
    "claude-opus-5-5": {"in": 4.00 / 1e6, "out": 20.00 / 1e6},
    "claude-sonnet-5-5": {"in": 2.00 / 1e6, "out": 10.00 / 1e6},
    "claude-haiku-5-5": {"in": 0.10 / 1e6, "out": 0.50 / 1e6},
    "elevenlabs_per_char": 0.30 / 1000,   # ~Creator plan overage; adjust to your plan
    "pexels": 0.0,
    "youtube": 0.0,
    "kokoro": 0.0,
}


class BudgetExceeded(Exception):
    pass


class BudgetGuard:
    def __init__(self, repo, daily_limit_usd: float, tz: str = "America/Chicago"):
        self.repo, self.limit, self.tz = repo, float(daily_limit_usd), ZoneInfo(tz)

    def day_start_utc(self) -> str:
        now = dt.datetime.now(self.tz)
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        return start.astimezone(dt.timezone.utc).isoformat()

    def spent_today(self) -> float:
        return self.repo.cost_since(self.day_start_utc())

    def reserve(self, estimate_usd: float, what: str) -> None:
        spent = self.spent_today()
        if spent + estimate_usd > self.limit:
            raise BudgetExceeded(f"{what}: gastado ${spent:.3f} + estimado ${estimate_usd:.3f} supera el límite diario ${self.limit:.2f}")

    def record(self, provider: str, usd: float, detail: str = "") -> None:
        if usd > 0:
            self.repo.add_cost(provider, round(usd, 6), detail)


def claude_cost(model: str, usage) -> float:
    p = PRICES.get(model, PRICES["claude-opus-5-5"])
    return getattr(usage, "input_tokens", 0) * p["in"] + getattr(usage, "output_tokens", 0) * p["out"]
