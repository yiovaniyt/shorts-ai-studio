"""End-to-end: idea -> script -> voice -> visuals -> captions -> music -> MP4 -> storage -> queue."""
from __future__ import annotations

import logging
import shutil
import traceback
import uuid
from pathlib import Path

from .budget import BudgetGuard
from .config import WORK, ChannelSettings, Secrets
from .db import Repo
from .providers import trends
from .providers.llm import ClaudeScriptProvider, Script, ScriptProvider, too_similar
from .providers.storyforge import StoryForge
from .providers.tts import ElevenLabsTTS, KokoroTTS, TTSProvider
from .providers.visuals import PexelsVisuals, ProceduralVisuals, VisualProvider
from .video import animated
from .video import audio as audio_mod
from .video.captions import build_ass
from .video.render import SceneClip, render, scene_times, thumbnail, verify_playable

log = logging.getLogger("studio")


def pick_providers(settings: ChannelSettings, secrets: Secrets, guard: BudgetGuard | None):
    writer: ScriptProvider = (ClaudeScriptProvider(secrets.anthropic_api_key, settings.llm_model, guard)
                              if secrets.anthropic_api_key else StoryForge())
    voice: TTSProvider = ElevenLabsTTS(secrets.elevenlabs_api_key, guard) if secrets.elevenlabs_api_key else KokoroTTS()
    visuals: VisualProvider = PexelsVisuals(secrets.pexels_api_key) if secrets.pexels_api_key else ProceduralVisuals()
    return writer, voice, visuals


def write_script(writer: ScriptProvider, settings: ChannelSettings, repo: Repo, secrets: Secrets) -> Script:
    avoid = repo.recent_topics(80)
    insp = trends.inspiration(settings.language, secrets.youtube_api_key) if writer.name == "claude" else []
    for _ in range(3):
        sc = writer.write(settings.theme, settings.language, settings.duration_seconds, avoid, insp)
        if not too_similar(sc.topic, avoid):
            return sc
        avoid = [sc.topic] + avoid
    raise RuntimeError("No se pudo generar un tema que no se repita (3 intentos).")


def next_series(repo: Repo, settings: ChannelSettings):
    """Continue the latest unfinished series (same characters), or None to start a new one."""
    for v in repo.list_videos(limit=40):
        sr = v.get("series")
        if not sr or v.get("status") == "failed":
            continue
        same_style = settings.story_style == "mix" or sr.get("kind") == "ai" or (
            (sr.get("kind") == "lesson") == (settings.story_style == "lessons" and settings.language == "es"))
        if sr.get("episode", 3) < 3 and sr.get("lang") == settings.language and same_style:
            return sr, sr["episode"] + 1
        return None, 1
    return None, 1


def series_script(repo: Repo, settings: ChannelSettings, ai_writer=None, secrets: Secrets | None = None):
    """Next 3-part series video. With `ai_writer` (a ClaudeScriptProvider), every new series is a brand-new story
    written by Claude on a rotating theme; otherwise (or if that call fails) the free story library is used."""
    from .providers import lessons as lessons_mod
    from .providers import series as series_mod
    spec, n = next_series(repo, settings)
    done = [v["series"] for v in repo.list_videos(limit=200) if v.get("series") and v.get("status") != "failed"]
    if spec is None and ai_writer is not None and settings.language == "es":
        from .providers import aistory
        hot = []
        if settings.trending_stories:   # today's trends (free Google Trends RSS + YouTube most popular if the key exists)
            hot = trends.inspiration(settings.language, (secrets or Secrets()).youtube_api_key)
        try:
            spec = aistory.new_series(ai_writer.client, ai_writer.model, done, ai_writer.guard,
                                      lessons=settings.story_style != "adventure", trending=hot)
        except Exception as e:   # no budget, API down, bad output... -> free library, and leave a note
            log.warning("AI story failed, using the library: %s", e)
            repo.log_error("ai_story", str(e)[:1500])
            spec = None
    if spec is None:
        from .providers import library
        last = next((sr["lib"] for sr in done if isinstance(sr.get("lib"), int)), None)
        spec = library.next_story(last, settings.story_style, settings.language)   # stories are used one by one
    if spec is None:
        keys = [sr["key"] for sr in done]
        lessons = settings.story_style == "lessons"
        if settings.story_style == "mix":   # alternate: lesson story, then adventure, then lesson...
            lessons = not (done and done[0].get("kind") == "lesson")
        if lessons and settings.language == "es":
            spec = lessons_mod.new_lesson_series(keys)
        else:
            spec = series_mod.new_series(settings.language, keys)
    if spec.get("kind") == "ai":
        from .providers import aistory
        script = aistory.episode(spec, n)
    elif spec.get("kind") == "lesson":
        script = lessons_mod.lesson_episode(spec, n)
    else:
        script = series_mod.episode(spec, n)
    prev = sorted((v for v in repo.list_videos(limit=60) if (v.get("series") or {}).get("key") == spec["key"]
                   and v.get("youtube_url") and v["series"]["episode"] < n), key=lambda v: v["series"]["episode"])
    if prev:
        word = "Parte" if settings.language == "es" else "Part"
        links = "\n".join(f"{word} {v['series']['episode']}: {v['youtube_url']}" for v in prev)
        script.description = script.description.replace("\n\n#", f"\n\n{links}\n\n#", 1)
    return script, {k: v for k, v in spec.items() if k != "episode"} | {"episode": n}


def make_video(repo: Repo, settings: ChannelSettings, secrets: Secrets | None = None, slot_key: str | None = None,
               providers=None, keep_work: bool = False) -> dict:
    secrets = secrets or Secrets()
    guard = BudgetGuard(repo, settings.daily_budget_usd, settings.timezone)
    writer, voice, visuals = providers or pick_providers(settings, secrets, guard)
    vid = str(uuid.uuid4())
    video = repo.create_video(id=vid, slot_key=slot_key, status="generating", language=settings.language)
    work = WORK / "jobs" / vid
    work.mkdir(parents=True, exist_ok=True)
    try:
        series_info = None
        ai_series = (writer.name == "claude" and settings.visual_style in ("3d", "mix")
                     and settings.story_writer != "templates" and animated.available())
        if writer.name in ("storyforge", "seriesforge") or settings.story_writer == "templates":
            script, series_info = series_script(repo, settings)   # free writer: 3-part series
        elif ai_series:
            script, series_info = series_script(repo, settings, ai_writer=writer, secrets=secrets)   # Claude writes a new story per series
        else:
            script = write_script(writer, settings, repo, secrets)
        repo.update_video(vid, topic=script.topic, title=script.title, script=script.to_dict(), series=series_info)
        speech = voice.speak(script.narration, settings.language, settings.voice_id, work)
        counts = [len(s.narration.split()) for s in script.scenes]
        mood = script.scenes[0].mood if script.scenes else "mystery"
        use3d_style = settings.visual_style in ("3d", "mix") and bool(script.anim)
        ass = build_ass(speech.words, script.keywords, work / "captions.ass",
                        hook_text=script.title if len(script.title) <= 40 else None,
                        max_words=1 if use3d_style else 3)
        credits = []
        use3d = settings.visual_style in ("3d", "mix") and bool(script.anim) and animated.available()
        if use3d:
            # 3D block-character animation (three.js), with a "PART 2" end card
            total = speech.duration + animated.END_CARD
            durs = scene_times(speech.words, counts, total)
            sb = animated.build_storyboard(script, durs, seed=abs(hash(vid)) % 100000, words=speech.words,
                                         look=settings.animation_look)
            frames = animated.render_frames(sb, work, log=log.info)
            cuts = [sh["t0"] for sh in sb["shots"][1:]]
            mixed = audio_mod.mix(speech.audio, total, mood, cuts, work / "mix.wav", seed=abs(hash(vid)) % 1000,
                                  events=animated.sound_events(sb))
            mp4 = animated.encode(frames, ass, mixed, work / "final.mp4", total)
            visuals_name = "3d"
        else:
            total = speech.duration + 0.6
            durs = scene_times(speech.words, counts, total)
            clips = []
            for i, (s, d) in enumerate(zip(script.scenes, durs)):
                v = visuals.fetch(s.visual_query, s.mood, work, i)
                clips.append(SceneClip(v.path, v.kind, d))
                credits.append({"source": v.source, "credit": v.credit, "url": v.url})
            cuts = [sum(durs[:i]) for i in range(1, len(durs))]
            mixed = audio_mod.mix(speech.audio, total, mood, cuts, work / "mix.wav", seed=abs(hash(vid)) % 1000)
            mp4 = render(clips, ass, mixed, work / "final.mp4", work)
            visuals_name = visuals.name
        info = verify_playable(mp4)
        thumb = thumbnail(mp4, work / "thumb.jpg")
        remote_mp4 = repo.upload_file(mp4, f"{vid}/final.mp4", "video/mp4")
        remote_thumb = repo.upload_file(thumb, f"{vid}/thumb.jpg", "image/jpeg")
        status = "pending_approval" if settings.require_approval else "approved"
        repo.update_video(vid, status=status, file=remote_mp4, thumb=remote_thumb, duration=info["duration"],
                          providers={"script": script.provider, "voice": speech.provider, "visuals": visuals_name},
                          credits=credits, local_path=str(mp4))
        log.info("video %s ready (%s, %.1fs)", vid, status, info["duration"])
        return repo.get_video(vid)
    except Exception as e:
        repo.update_video(vid, status="failed", error=str(e)[:1000])
        repo.log_error("make_video", f"{e}\n{traceback.format_exc()[-1500:]}", vid)
        raise
    finally:
        if not keep_work:
            shutil.rmtree(work, ignore_errors=True)


def ensure_dir(p: Path) -> Path:
    p.mkdir(parents=True, exist_ok=True)
    return p
