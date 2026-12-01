import { bearer, db, handle, HttpError, order, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";

// actions: approve | reject | publish_private_test | publish_youtube | publish_tiktok
export const POST = handle(async (req, ctx) => {
  await requireAdmin(bearer(req));
  const { id } = await ctx.params;
  const { action } = await req.json();
  const sb = db();
  const { data: v, error } = await sb.from("videos").select("id,status,data").eq("id", id).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!v) throw new HttpError(404, "Video no encontrado.");

  const setStatus = async (status: string) => {
    const { error: e } = await sb.from("videos").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
    if (e) throw new HttpError(500, e.message);
  };

  if (action === "approve") {
    if (!["pending_approval", "rejected"].includes(v.status)) throw new HttpError(409, `No se puede aprobar un video en estado ${v.status}.`);
    await setStatus("approved");
  } else if (action === "reject") {
    if (["published", "uploading"].includes(v.status)) throw new HttpError(409, "Ya se está subiendo o ya se publicó.");
    await setStatus("rejected");
  } else if (action === "publish_private_test") {
    if (v.data?.youtube_id) throw new HttpError(409, "Este video ya está en YouTube.");
    if (!["pending_approval", "approved"].includes(v.status)) throw new HttpError(409, `Estado ${v.status}: no se puede publicar.`);
    await setStatus("approved");
    const mode = await order("publish", { video_id: id, private: "true" });
    return Response.json({ ok: true, queued: mode === "queued" });
  } else if (action === "publish_youtube") {
    // "Subir a YouTube": uploads now (public if public publishing is on, private otherwise).
    if (v.data?.youtube_id) throw new HttpError(409, "Este video ya está en YouTube.");
    if (!v.data?.file) throw new HttpError(409, "El video aún no está listo.");
    if (["generating", "uploading", "failed"].includes(v.status)) throw new HttpError(409, `Estado ${v.status}: no se puede subir.`);
    if (v.status !== "approved") await setStatus("approved");
    const mode = await order("publish", { video_id: id, private: "false", platform: "youtube" });
    return Response.json({ ok: true, queued: mode === "queued" });
  } else if (action === "publish_tiktok") {
    // "Subir a TikTok": the same video file goes to TikTok (mode and privacy from the dashboard settings).
    if (!v.data?.file) throw new HttpError(409, "El video aún no está listo.");
    if (["generating", "failed"].includes(v.status)) throw new HttpError(409, `Estado ${v.status}: no se puede subir.`);
    const ts = v.data?.tiktok_status;
    if (v.data?.tiktok_publish_id && !["failed", "FAILED"].includes(ts)) throw new HttpError(409, "Este video ya se envió a TikTok.");
    const { data: tok } = await sb.from("oauth_tokens").select("provider").eq("provider", "tiktok").maybeSingle();
    if (!tok) throw new HttpError(409, "TikTok no está conectado: ve a Más → Conectar TikTok.");
    // allow a retry after a failed attempt
    const data = { ...(v.data || {}), tiktok_publish_id: null, tiktok_status: "queued", tiktok_error: null, tiktok_fail_reason: null };
    const { error: e2 } = await sb.from("videos").update({ data, updated_at: new Date().toISOString() }).eq("id", id);
    if (e2) throw new HttpError(500, e2.message);
    const mode = await order("publish", { video_id: id, private: "false", platform: "tiktok" });
    return Response.json({ ok: true, queued: mode === "queued" });
  } else {
    throw new HttpError(400, "Acción desconocida.");
  }
  return Response.json({ ok: true });
});
