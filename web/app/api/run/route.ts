import { bearer, dispatch, handle, HttpError, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";

const ALLOWED = new Set(["generate", "stats", "tick", "demo"]);

export const POST = handle(async (req) => {
  await requireAdmin(bearer(req));
  const { command } = await req.json();
  if (!ALLOWED.has(command)) throw new HttpError(400, "Comando no permitido.");
  await dispatch(command);
  return Response.json({ ok: true, message: "Enviado a GitHub Actions. Tarda unos minutos." });
});
