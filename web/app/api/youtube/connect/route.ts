import crypto from "crypto";
import { env, handle, origin, requireAdmin, signState, YT_SCOPES } from "@/lib/server";

export const dynamic = "force-dynamic";

// The browser navigates here (no Authorization header possible), so the session token
// comes as ?t=... once, over HTTPS, and is verified before redirecting to Google.
export const GET = handle(async (req) => {
  const url = new URL(req.url);
  await requireAdmin(url.searchParams.get("t"));
  const nonce = crypto.randomBytes(16).toString("hex");
  const state = signState({ ts: Date.now(), nonce });
  const redirect = `${origin(req)}/api/youtube/callback`;
  const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  google.search = new URLSearchParams({
    client_id: env("GOOGLE_CLIENT_ID"),
    redirect_uri: redirect,
    response_type: "code",
    scope: YT_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  }).toString();
  return new Response(null, {
    status: 302,
    headers: {
      Location: google.toString(),
      "Set-Cookie": `yt_nonce=${nonce}; Path=/api/youtube; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
    },
  });
});
