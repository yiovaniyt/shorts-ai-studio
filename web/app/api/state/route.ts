import { bearer, db, getSettings, handle, requireAdmin } from "@/lib/server";

export const dynamic = "force-dynamic";

export const GET = handle(async (req) => {
  await requireAdmin(bearer(req));
  const sb = db();
  const settings = await getSettings();

  const { data: rows, error } = await sb.from("videos").select("*").order("created_at", { ascending: false }).limit(60);
  if (error) throw new Error(`Supabase: ${error.message}`);

  const videos = await Promise.all((rows || []).map(async (r: any) => {
    const d = r.data || {};
    const v: any = {
      id: r.id, created_at: r.created_at, status: r.status, slot_key: r.slot_key, title: r.title, topic: r.topic,
      language: r.language, duration: d.duration, youtube_url: d.youtube_url, youtube_id: d.youtube_id,
      privacy: d.privacy, publish_at: d.publish_at, stats: d.stats || null, error: d.error || null,
      providers: d.providers || null, description: d.script?.description || "",
      tiktok_status: d.tiktok_status || null, tiktok_privacy: d.tiktok_privacy || null, tiktok_error: d.tiktok_error || d.tiktok_fail_reason || null,
    };
    const want = ["pending_approval", "approved", "published", "uploading", "rejected"].includes(r.status);
    if (want && d.file) {
      const [vid, th] = await Promise.all([
        sb.storage.from("videos").createSignedUrl(d.file, 3600),
        d.thumb ? sb.storage.from("videos").createSignedUrl(d.thumb, 3600) : Promise.resolve({ data: null }),
      ]);
      v.video_url = vid.data?.signedUrl || null;
      v.thumb_url = (th as any).data?.signedUrl || null;
    }
    return v;
  }));

  const tz = settings.timezone || "America/Chicago";
  const now = new Date();
  const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now); // YYYY-MM-DD
  const monthStart = new Date(now.getTime() - 30 * 864e5).toISOString();
  const { data: costRows } = await sb.from("costs").select("created_at,provider,usd").gte("created_at", monthStart).order("created_at", { ascending: false }).limit(2000);
  let today = 0, month = 0;
  const byProvider: Record<string, number> = {};
  for (const c of costRows || []) {
    const usd = Number(c.usd) || 0;
    month += usd;
    byProvider[c.provider] = (byProvider[c.provider] || 0) + usd;
    if (new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(c.created_at)) === localDay) today += usd;
  }

  const { data: errors } = await sb.from("errors").select("*").order("created_at", { ascending: false }).limit(40);
  const { data: tok } = await sb.from("oauth_tokens").select("data,updated_at").eq("provider", "youtube").maybeSingle();
  const yt = tok?.data || null;
  const { data: ttok } = await sb.from("oauth_tokens").select("data").eq("provider", "tiktok").maybeSingle();
  const tt = ttok?.data || null;

  const published = videos.filter((v) => v.status === "published");
  const totals = published.reduce((a, v) => ({
    views: a.views + Number(v.stats?.viewCount || 0),
    likes: a.likes + Number(v.stats?.likeCount || 0),
    comments: a.comments + Number(v.stats?.commentCount || 0),
  }), { views: 0, likes: 0, comments: 0 });

  return Response.json({
    settings,
    videos,
    costs: { today, month, byProvider },
    errors: errors || [],
    youtube: yt ? { connected: !!yt.refresh_token, status: yt.status || "ok", channel_title: yt.channel_title || null, connected_at: yt.connected_at || null } : { connected: false },
    totals: { published: published.length, ...totals },
    tiktok: tt ? { connected: !!tt.refresh_token, status: tt.status || "ok", display_name: tt.display_name || null } : { connected: false },
    queued_jobs: (settings.job_queue || []).length,
    configured: { github: true, instant: !!(process.env.GITHUB_TOKEN && process.env.GITHUB_REPO), google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), tiktok: !!(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET) },
  });
});
