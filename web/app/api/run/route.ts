import { bearer, handle, HttpError, order, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";

const ALLOWED = new Set(["generate", "stats"]);

export const POST = handle(async (req) => {
  await requireAdmin(bearer(req));
  const { command } = await req.json();
  if (!ALLOWED.has(command)) throw new HttpError(400, "Comando no permitido.");
  const mode = await order(command);
  return Response.json({ ok: true, message: mode === "now" ? "Enviado a la nube. Tarda unos minutos." : "En cola: la nube lo hará en su próxima ejecución (máx. 1 hora)." });
});
