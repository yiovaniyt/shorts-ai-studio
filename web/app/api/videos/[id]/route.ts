import { bearer, db, handle, HttpError, order, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";

// actions: approve | reject | publish_private_test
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
  } else {
    throw new HttpError(400, "Acción desconocida.");
  }
  return Response.json({ ok: true });
});
