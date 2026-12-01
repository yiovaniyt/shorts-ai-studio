import crypto from "crypto";
import { env, handle, origin, requireAdmin, signState } from "@/lib/server";

export const dynamic = "force-dynamic";
const SCOPES = ["user.info.basic", "video.publish", "video.upload"];

export const GET = handle(async (req) => {
  const url = new URL(req.url);
  await requireAdmin(url.searchParams.get("t"));
  const nonce = crypto.randomBytes(16).toString("hex");
  const state = signState({ ts: Date.now(), nonce, p: "tiktok" });
  const auth = new URL("https://www.tiktok.com/v2/auth/authorize/");
  auth.search = new URLSearchParams({
    client_key: env("TIKTOK_CLIENT_KEY"), scope: SCOPES.join(","), response_type: "code",
    redirect_uri: `${origin(req)}/api/tiktok/callback`, state,
  }).toString();
  return new Response(null, { status: 302, headers: { Location: auth.toString(),
    "Set-Cookie": `tt_nonce=${nonce}; Path=/api/tiktok; HttpOnly; Secure; SameSite=Lax; Max-Age=600` } });
});
