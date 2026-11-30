import { bearer, handle, HttpError, order, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";

const ALLOWED = new Set(["generate", "stats"]);

export const POST = handle(async (req) => {
  await requireAdmin(bearer(req));
  const { command, publish } = await req.json();
  if (!ALLOWED.has(command)) throw new HttpError(400, "Comando no permitido.");
  const inputs: Record<string, string> = command === "generate" && publish ? { publish: "true" } : {};
  const mode = await order(command, inputs);
  return Response.json({ ok: true, message: mode === "now" ? (publish ? "¡En marcha! Se crea y se sube a YouTube en unos minutos." : "Enviado a la nube. Tarda unos minutos.") : "En cola: la nube lo hará en su próxima revisión (máx. ~10 min)." });
});
