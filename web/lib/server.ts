// Server-only helpers. Secrets come from Vercel environment variables and never reach the browser.
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import crypto from "crypto";

export const DEFAULT_SETTINGS = {
  automation_enabled: false,
  public_publishing_enabled: false,
  require_approval: true,
  theme: "misterios e historias de suspenso para toda la familia",
  language: "es",
  duration_seconds: 45,
  voice_id: "auto",
  timezone: "America/Chicago",
  schedule: ["09:00", "14:00", "20:00"],
  daily_budget_usd: 2.0,
  synthetic_media: true,
  made_for_kids: false,
  llm_model: "claude-opus-5-5",
  visual_style: "3d",
  story_style: "lessons",
  tiktok_enabled: false,
  tiktok_mode: "direct",
  tiktok_privacy: "SELF_ONLY",
  prepare_hours_ahead: 3.0,
  job_queue: [] as any[],
};

export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new HttpError(500, `Falta la variable de entorno ${name} en Vercel.`);
  return v;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, msg: string) { super(msg); this.status = status; }
}

// Accept the names set by the Vercel ↔ Supabase integration (old and new key styles).
export function supabaseUrl() {
  const v = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  if (!v) throw new HttpError(500, "Falta NEXT_PUBLIC_SUPABASE_URL en Vercel (conecta la integración de Supabase).");
  return v;
}
export function serviceKey() {
  const v = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!v) throw new HttpError(500, "Falta SUPABASE_SERVICE_ROLE_KEY en Vercel (conecta la integración de Supabase).");
  return v;
}

let _admin: SupabaseClient | null = null;
export function db(): SupabaseClient {
  if (!_admin) {
    _admin = createClient(supabaseUrl(), serviceKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return _admin;
}

/** Verifies the Supabase session token and that the user is the panel owner (ADMIN_EMAIL). */
export async function requireAdmin(token: string | null | undefined) {
  if (!token) throw new HttpError(401, "No has iniciado sesión.");
  const { data, error } = await db().auth.getUser(token);
  if (error || !data?.user) throw new HttpError(401, "Sesión inválida o expirada.");
  const allowed = env("ADMIN_EMAIL").split(",").map((e) => e.trim().toLowerCase());
  if (!allowed.includes((data.user.email || "").toLowerCase())) throw new HttpError(403, "Este usuario no tiene acceso al panel.");
  return data.user;
}

export function bearer(req: Request) {
  const h = req.headers.get("authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
}

export function handle(fn: (req: Request, ctx?: any) => Promise<Response>) {
  return async (req: Request, ctx?: any) => {
    try {
      return await fn(req, ctx);
    } catch (e: any) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      return Response.json({ error: e?.message || "Error interno" }, { status });
    }
  };
}

export async function getSettings() {
  const { data, error } = await db().from("settings").select("data").eq("id", 1).maybeSingle();
  if (error) throw new HttpError(500, `Supabase: ${error.message}`);
  return { ...DEFAULT_SETTINGS, ...(data?.data || {}) };
}

/** Sends an order to the cloud engine. With GITHUB_TOKEN it starts GitHub Actions right away;
 * without it, the order waits in Supabase and the hourly cloud run picks it up. */
export async function order(command: string, inputs: Record<string, string> = {}): Promise<"now" | "queued"> {
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_REPO) {
    await dispatch(command, inputs);
    return "now";
  }
  const cur = await getSettings();
  const job = { id: crypto.randomUUID(), command, video_id: inputs.video_id || null, private: inputs.private !== "false", publish: inputs.publish === "true", platform: inputs.platform || "youtube", at: new Date().toISOString() };
  const queue = [...(cur.job_queue || []), job].slice(-20);
  const { error } = await db().from("settings").upsert({ id: 1, data: { ...cur, job_queue: queue }, updated_at: new Date().toISOString() });
  if (error) throw new HttpError(500, `Supabase: ${error.message}`);
  return "queued";
}

/** Triggers the GitHub Actions "Studio" workflow (runs in the cloud). */
export async function dispatch(command: string, inputs: Record<string, string> = {}) {
  const repo = env("GITHUB_REPO");
  const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/studio.yml/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env("GITHUB_TOKEN")}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "shorts-ai-studio-panel",
    },
    body: JSON.stringify({ ref: "main", inputs: { command, ...inputs } }),
  });
  if (r.status !== 204) throw new HttpError(502, `GitHub respondió ${r.status}: ${(await r.text()).slice(0, 300)}`);
}

// ---- OAuth state (CSRF protection) ----
// Signed with OAUTH_STATE_SECRET if set; otherwise with a key derived from the service role key
// (also server-only), so there is one less secret to configure.
function stateKey() {
  return process.env.OAUTH_STATE_SECRET ||
    crypto.createHash("sha256").update("oauth-state:" + serviceKey()).digest("hex");
}
export function signState(payload: object) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", stateKey()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyState(state: string): any {
  const [body, sig] = (state || "").split(".");
  if (!body || !sig) throw new HttpError(400, "Estado OAuth inválido.");
  const expected = crypto.createHmac("sha256", stateKey()).update(body).digest("base64url");
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) throw new HttpError(400, "Firma OAuth inválida.");
  const data = JSON.parse(Buffer.from(body, "base64url").toString());
  if (Date.now() - data.ts > 10 * 60 * 1000) throw new HttpError(400, "La autorización expiró; vuelve a intentarlo.");
  return data;
}

export function origin(req: Request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const u = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") || u.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") || u.host;
  return `${proto}://${host}`;
}

export const YT_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
];
