import { db, env, origin, verifyState } from "@/lib/server";

export const dynamic = "force-dynamic";

function back(req: Request, q: string) {
  return new Response(null, {
    status: 302,
    headers: { Location: `${origin(req)}/?${q}`, "Set-Cookie": "yt_nonce=; Path=/api/youtube; Max-Age=0; HttpOnly; Secure; SameSite=Lax" },
  });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  try {
    if (url.searchParams.get("error")) return back(req, `yt=denied`);
    const st = verifyState(url.searchParams.get("state") || "");
    const cookie = (req.headers.get("cookie") || "").match(/yt_nonce=([a-f0-9]+)/)?.[1];
    if (!cookie || cookie !== st.nonce) return back(req, "yt=badstate");

    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: url.searchParams.get("code") || "",
        client_id: env("GOOGLE_CLIENT_ID"),
        client_secret: env("GOOGLE_CLIENT_SECRET"),
        redirect_uri: `${origin(req)}/api/youtube/callback`,
        grant_type: "authorization_code",
      }),
    });
    const tok = await r.json();
    if (!r.ok) return back(req, `yt=error&msg=${encodeURIComponent(tok.error_description || tok.error || "token")}`);

    let channel_title: string | null = null, channel_id: string | null = null;
    const ch = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
      headers: { Authorization: `Bearer ${tok.access_token}` },
    });
    if (ch.ok) {
      const it = (await ch.json()).items?.[0];
      channel_title = it?.snippet?.title || null;
      channel_id = it?.id || null;
    }

    const sb = db();
    const { data: prev } = await sb.from("oauth_tokens").select("data").eq("provider", "youtube").maybeSingle();
    const refresh_token = tok.refresh_token || prev?.data?.refresh_token;
    if (!refresh_token) return back(req, "yt=norefresh");
    const data = { refresh_token, scope: tok.scope, channel_title, channel_id, status: "ok", connected_at: new Date().toISOString() };
    const { error } = await sb.from("oauth_tokens").upsert({ provider: "youtube", data, updated_at: new Date().toISOString() });
    if (error) return back(req, `yt=error&msg=${encodeURIComponent(error.message)}`);
    return back(req, channel_id ? "yt=ok" : "yt=nochannel");
  } catch (e: any) {
    return back(req, `yt=error&msg=${encodeURIComponent(e?.message || "error")}`);
  }
}
