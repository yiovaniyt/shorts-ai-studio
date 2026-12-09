"""CLI used by GitHub Actions:
  python -m studio tick                 # scheduled run (every 30 min)
  python -m studio generate             # make one video now (manual, from dashboard)
  python -m studio publish <video_id> [--private] [--platform youtube|tiktok|both] [--tiktok-mode direct|draft]
  python -m studio stats                # refresh views/likes
  python -m studio demo                 # offline demo video (no API keys needed)
  python -m studio init-settings        # write default settings row
  python -m studio set require_approval=false   # change a channel setting
  python -m studio build-library        # rebuild the 10,000-story library (studio/data)
"""
from __future__ import annotations

import argparse
import json
import logging
import sys

from .config import Secrets
from .db import get_repo


def main(argv=None):
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser(prog="studio")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("tick")
    g = sub.add_parser("generate")
    g.add_argument("--slot", default=None)
    g.add_argument("--publish", action="store_true", help="subir a YouTube apenas termine")
    pb = sub.add_parser("publish")
    pb.add_argument("video_id")
    pb.add_argument("--private", action="store_true")
    pb.add_argument("--platform", choices=["youtube", "tiktok", "both"], default="youtube")
    pb.add_argument("--tiktok-mode", choices=["direct", "draft"], default=None,
                    help="draft = enviar a la bandeja de TikTok (funciona aunque la app no esté auditada)")
    sub.add_parser("stats")
    sub.add_parser("init-settings")
    sub.add_parser("build-library")
    st = sub.add_parser("set", help="cambiar un ajuste del canal, p. ej. require_approval=false")
    st.add_argument("pairs", nargs="+")
    d = sub.add_parser("demo")
    d.add_argument("--out", default="demo.mp4")
    d.add_argument("--lang", default="es")
    a = p.parse_args(argv)
    secrets = Secrets()
    repo = get_repo(secrets)

    if a.cmd == "tick":
        from .scheduler import tick
        print(json.dumps(tick(repo, secrets), indent=2, ensure_ascii=False))
    elif a.cmd == "generate":
        from .pipeline import make_video
        v = make_video(repo, repo.get_settings(), secrets, slot_key=a.slot)
        if a.publish:
            from .scheduler import publish_now
            v = publish_now(repo, secrets, v["id"])
        print(json.dumps({"id": v["id"], "status": v["status"], "title": v.get("title"), "youtube_url": v.get("youtube_url")}, ensure_ascii=False))
    elif a.cmd == "publish":
        if a.platform == "youtube" and a.private:
            from .publisher import publish_video
            v = publish_video(repo, repo.get_settings(), secrets, a.video_id, force_private=True)
        else:
            from .scheduler import PLATFORMS, publish_now
            v = publish_now(repo, secrets, a.video_id, platforms=PLATFORMS[a.platform], force_private=a.private or None,
                            tiktok_mode=a.tiktok_mode)
        print(json.dumps({"id": v["id"], "youtube_url": v.get("youtube_url"), "privacy": v.get("privacy"),
                          "tiktok_status": v.get("tiktok_status")}))
    elif a.cmd == "stats":
        from .publisher import refresh_stats
        print(refresh_stats(repo, secrets), "videos updated")
    elif a.cmd == "set":
        s = repo.get_settings()
        for pair in a.pairs:
            k, _, val = pair.partition("=")
            if not hasattr(s, k):
                raise SystemExit(f"ajuste desconocido: {k}")
            cur = getattr(s, k)
            if isinstance(cur, bool):
                val = val.strip().lower() in ("1", "true", "si", "sí", "on", "yes")
            elif isinstance(cur, int):
                val = int(val)
            elif isinstance(cur, float):
                val = float(val)
            setattr(s, k, val)
        repo.save_settings(s)
        print(json.dumps({p.partition("=")[0]: getattr(s, p.partition("=")[0]) for p in a.pairs}))
    elif a.cmd == "build-library":
        from .providers import library
        stories = library.build()
        library.save(stories)
        print(len(stories), "historias guardadas en", library.PATH)
    elif a.cmd == "init-settings":
        repo.save_settings(repo.get_settings())
        print("ok")
    elif a.cmd == "demo":
        import shutil

        from .db import LocalRepo
        from .pipeline import make_video
        from .providers.storyforge import StoryForge
        from .providers.tts import KokoroTTS
        from .providers.visuals import ProceduralVisuals

        local = LocalRepo()
        s = local.get_settings()
        s.language, s.require_approval = a.lang, True
        v = make_video(local, s, Secrets(), providers=(StoryForge(), KokoroTTS(), ProceduralVisuals()), keep_work=True)
        shutil.copy(v["local_path"], a.out)
        print(json.dumps({"out": a.out, "title": v["title"], "duration": v["duration"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
