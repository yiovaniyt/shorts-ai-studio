import { bearer, db, getSettings, handle, HttpError, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const POST = handle(async (req) => {
  await requireAdmin(bearer(req));
  const body = await req.json();
  const cur = await getSettings();
  const next: any = { ...cur };

  const bool = (k: string) => { if (k in body) next[k] = !!body[k]; };
  ["automation_enabled", "public_publishing_enabled", "require_approval", "synthetic_media", "made_for_kids", "tiktok_enabled"].forEach(bool);
  if ("tiktok_mode" in body) {
    if (!["direct", "draft"].includes(body.tiktok_mode)) throw new HttpError(400, "Modo de TikTok inválido.");
    next.tiktok_mode = body.tiktok_mode;
  }
  if ("tiktok_privacy" in body) {
    if (!["SELF_ONLY", "PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR"].includes(body.tiktok_privacy)) throw new HttpError(400, "Privacidad de TikTok inválida.");
    next.tiktok_privacy = body.tiktok_privacy;
  }

  if ("theme" in body) next.theme = String(body.theme).slice(0, 500).trim() || cur.theme;
  if ("language" in body) {
    if (!["es", "en"].includes(body.language)) throw new HttpError(400, "Idioma inválido.");
    next.language = body.language;
  }
  if ("story_style" in body) {
    if (!["lessons", "adventure", "mix"].includes(body.story_style)) throw new HttpError(400, "Tipo de historia inválido.");
    next.story_style = body.story_style;
  }
  if ("visual_style" in body) {
    if (!["3d", "stock", "mix"].includes(body.visual_style)) throw new HttpError(400, "Estilo visual inválido.");
    next.visual_style = body.visual_style;
  }
  if ("duration_seconds" in body) next.duration_seconds = Math.max(30, Math.min(60, Math.round(Number(body.duration_seconds) || 45)));
  if ("voice_id" in body) next.voice_id = String(body.voice_id).slice(0, 100).trim() || "auto";
  if ("daily_budget_usd" in body) next.daily_budget_usd = Math.max(0, Math.min(100, Number(body.daily_budget_usd) || 0));
  if ("schedule" in body) {
    const s = Array.from(new Set((body.schedule || []).map(String))).sort() as string[];
    if (s.length > 12 || s.some((t) => !TIME.test(t))) throw new HttpError(400, "Horarios inválidos (formato HH:MM, máximo 12).");
    next.schedule = s;
  }

  const { error } = await db().from("settings").upsert({ id: 1, data: next, updated_at: new Date().toISOString() });
  if (error) throw new HttpError(500, `Supabase: ${error.message}`);
  return Response.json({ settings: next });
});
