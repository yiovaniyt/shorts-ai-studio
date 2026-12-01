import { db, env, origin, verifyState } from "@/lib/server";

export const dynamic = "force-dynamic";

function back(req: Request, q: string) {
  return new Response(null, { status: 302, headers: { Location: `${origin(req)}/?${q}`, "Set-Cookie": "tt_nonce=; Path=/api/tiktok; Max-Age=0; HttpOnly; Secure; SameSite=Lax" } });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  try {
    if (url.searchParams.get("error")) return back(req, "tt=denied");
    const st = verifyState(url.searchParams.get("state") || "");
    const cookie = (req.headers.get("cookie") || "").match(/tt_nonce=([a-f0-9]+)/)?.[1];
    if (!cookie || cookie !== st.nonce || st.p !== "tiktok") return back(req, "tt=badstate");
    const r = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_key: env("TIKTOK_CLIENT_KEY"), client_secret: env("TIKTOK_CLIENT_SECRET"),
        code: url.searchParams.get("code") || "", grant_type: "authorization_code", redirect_uri: `${origin(req)}/api/tiktok/callback` }),
    });
    const tok = await r.json();
    if (!r.ok || tok.error) return back(req, `tt=error&msg=${encodeURIComponent(tok.error_description || tok.error || "token")}`);
    let display_name: string | null = null;
    const u = await fetch("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name", { headers: { Authorization: `Bearer ${tok.access_token}` } });
    if (u.ok) display_name = (await u.json())?.data?.user?.display_name || null;
    const data = { refresh_token: tok.refresh_token, open_id: tok.open_id, scope: tok.scope, display_name, status: "ok",
      refresh_expires_in: tok.refresh_expires_in, connected_at: new Date().toISOString() };
    const { error } = await db().from("oauth_tokens").upsert({ provider: "tiktok", data, updated_at: new Date().toISOString() });
    if (error) return back(req, `tt=error&msg=${encodeURIComponent(error.message)}`);
    return back(req, "tt=ok");
  } catch (e: any) {
    return back(req, `tt=error&msg=${encodeURIComponent(e?.message || "error")}`);
  }
}
