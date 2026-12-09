"use client";
import { useCallback, useEffect, useState } from "react";
import { api, supa, token } from "@/lib/browser";

type Tab = "home" | "videos" | "schedule" | "settings" | "more";
const STATUS: Record<string, string> = {
  generating: "Generando", pending_approval: "Por aprobar", approved: "Aprobado", rejected: "Rechazado",
  uploading: "Subiendo", published: "Publicado", failed: "Error",
};
const VOICES = [
  { id: "auto", name: "Automática" },
  { id: "pNInz6obpgDQGcFmaJgB", name: "Adam (grave)" },
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah (suave)" },
  { id: "TX3LPaxmHKxFdv7VOQHJ", name: "Liam (juvenil)" },
  { id: "XB0fDUnXU5powFXDhCwa", name: "Charlotte (cálida)" },
];
const fmt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n || 0));
const usd = (n: number) => "$" + (n || 0).toFixed(2);

function Switch({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={!!on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </label>
  );
}

const Icon = {
  home: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z" /></svg>,
  videos: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M10 9v6l5-3z" fill="currentColor" /></svg>,
  schedule: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  settings: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>,
  more: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 19V9M10 19V5M16 19v-7M22 19H2" /></svg>,
};

export default function Panel() {
  const [tab, setTab] = useState<Tab>("home");
  const [st, setSt] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [toast, setToast] = useState<{ msg: string; ok?: boolean } | null>(null);
  const [busy, setBusy] = useState<string>("");
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");

  const say = (msg: string, ok = true) => { setToast({ msg, ok }); setTimeout(() => setToast(null), 4500); };

  const load = useCallback(async () => {
    try {
      const d = await api("/api/state");
      setSt(d);
      setForm((f: any) => f || { ...d.settings });
    } catch (e: any) {
      if (/sesión|401/i.test(e.message)) window.location.href = "/login";
      else say(e.message, false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      if (!(await token())) { window.location.href = "/login"; return; }
      await load();
      const q = new URLSearchParams(window.location.search);
      const tt = q.get("tt");
      if (tt) {
        const m: Record<string, string> = { ok: "TikTok conectado ✅", denied: "Cancelaste la autorización de TikTok.", badstate: "La autorización expiró, intenta de nuevo.", error: "TikTok: " + (q.get("msg") || "") };
        say(m[tt] || tt, tt === "ok"); window.history.replaceState({}, "", "/"); setTab("more");
      }
      const yt = q.get("yt");
      if (yt) {
        const m: Record<string, string> = {
          ok: "Canal de YouTube conectado ✅", denied: "Cancelaste la autorización.", badstate: "La autorización expiró, intenta de nuevo.",
          norefresh: "Google no entregó acceso permanente. Quita el acceso en myaccount.google.com/permissions y conecta otra vez.",
          nochannel: "Conectado, pero esa cuenta no tiene canal de YouTube.", error: "Error: " + (q.get("msg") || ""),
        };
        say(m[yt] || yt, yt === "ok");
        window.history.replaceState({}, "", "/");
        setTab("more");
      }
    })();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  async function save(patch: any, label = "Guardado") {
    setBusy("save");
    try {
      const d = await api("/api/settings", { method: "POST", body: JSON.stringify(patch) });
      setSt((s: any) => ({ ...s, settings: d.settings }));
      setForm({ ...d.settings });
      say(label);
    } catch (e: any) { say(e.message, false); }
    setBusy("");
  }

  async function run(command: string, publish = false) {
    if (publish && !st.youtube.connected) { say("Primero conecta YouTube en la pestaña Más.", false); return; }
    setBusy(command + (publish ? "+pub" : ""));
    try { const d = await api("/api/run", { method: "POST", body: JSON.stringify({ command, publish }) }); say(d.message); await load(); }
    catch (e: any) { say(e.message, false); }
    setBusy("");
  }

  async function act(id: string, action: string) {
    if (action === "publish_private_test" && !confirm("Se subirá a tu canal como PRIVADO (solo tú lo ves). ¿Continuar?")) return;
    if (action === "publish_youtube" && !confirm(s.public_publishing_enabled ? "Se subirá a YouTube PÚBLICO ahora. ¿Continuar?" : "Se subirá a YouTube como PRIVADO (la publicación pública está apagada). ¿Continuar?")) return;
    if (action === "publish_tiktok" && !confirm(`Se subirá este mismo video a TikTok (${s.tiktok_mode === "draft" ? "a tu bandeja de borradores" : "publicación directa"}). ¿Continuar?`)) return;
    setBusy(id + action);
    try {
      const d = await api(`/api/videos/${id}`, { method: "POST", body: JSON.stringify({ action }) });
      const where = action === "publish_tiktok" ? "TikTok" : "YouTube";
      say(action === "approve" ? "Aprobado: se publicará en su horario." : action === "reject" ? "Rechazado." : d.queued ? `Subida a ${where} en cola: la nube la hace en máx. ~10 min.` : `¡Subiendo a ${where}! Revisa en unos minutos.`);
      await load();
    } catch (e: any) { say(e.message, false); }
    setBusy("");
  }

  async function connectTikTok() {
    const t = await token();
    window.location.href = `/api/tiktok/connect?t=${encodeURIComponent(t || "")}`;
  }

  async function connectYouTube() {
    const t = await token();
    window.location.href = `/api/youtube/connect?t=${encodeURIComponent(t || "")}`;
  }

  if (!st || !form) {
    return <div className="wrap"><div className="top"><div className="brand"><i>▶</i> Shorts AI Studio</div></div><div className="empty">Cargando…</div></div>;
  }

  const s = st.settings;
  const vids = st.videos as any[];
  const queue = vids.filter((v) => ["generating", "pending_approval", "approved", "uploading"].includes(v.status));
  const shown = filter === "all" ? vids : vids.filter((v) => v.status === filter);
  const budgetPct = Math.min(100, (st.costs.today / Math.max(0.01, s.daily_budget_usd)) * 100);

  // Upload buttons: the same video file can go to YouTube and/or TikTok.
  const canYT = (v: any) => !v.youtube_id && ["pending_approval", "approved", "rejected"].includes(v.status);
  const canTT = (v: any) => !["generating", "failed"].includes(v.status) && (!v.tiktok_status || ["failed", "FAILED"].includes(v.tiktok_status));
  const VideoCard = ({ v }: { v: any }) => (
    <div className="card">
      <div className="vid" onClick={() => setOpen(open === v.id ? null : v.id)}>
        <div className="thumb" style={v.thumb_url ? { backgroundImage: `url(${v.thumb_url})` } : {}} />
        <div>
          <div className="row" style={{ alignItems: "flex-start" }}>
            <p className="title">{v.title || v.topic || "Generando guion…"}</p>
            <span className={`badge ${v.status}`}>{STATUS[v.status] || v.status}</span>
          </div>
          <div className="sub">
            {v.slot_key ? `🕒 ${v.slot_key.replace("T", " · ")}` : "Manual"}
            {v.duration ? ` · ${Math.round(v.duration)}s` : ""}{v.language ? ` · ${v.language.toUpperCase()}` : ""}
          </div>
          {v.stats && <div className="sub">👁 {fmt(+v.stats.viewCount)} · ❤️ {fmt(+v.stats.likeCount)} · 💬 {fmt(+v.stats.commentCount)}</div>}
          {v.youtube_url && <a href={v.youtube_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Ver en YouTube ({v.privacy})</a>}
          {v.tiktok_status && <div className="sub">TikTok: {({ PUBLISH_COMPLETE: "publicado ✅", queued: "en cola…", SEND_TO_USER_INBOX: "en tu bandeja (toca Publicar en TikTok)", sent: "enviado", uploading: "subiendo…", PROCESSING_UPLOAD: "procesando…", PROCESSING: "procesando…", failed: "error", FAILED: "error" } as any)[v.tiktok_status] || v.tiktok_status}{v.tiktok_privacy === "SELF_ONLY" ? " · privado" : ""}</div>}
          {v.tiktok_error && <p className="err">TikTok: {v.tiktok_error}</p>}
          {v.error && <p className="err">{v.error}</p>}
        </div>
      </div>
      {open === v.id && v.video_url && <video className="player" src={v.video_url} controls playsInline preload="metadata" poster={v.thumb_url || undefined} />}
      {v.video_url && (canYT(v) || canTT(v)) && (
        <div className="btns">
          <button className="btn yt sm" disabled={!!busy || !canYT(v) || !st.youtube.connected} onClick={() => act(v.id, "publish_youtube")}>
            {busy === v.id + "publish_youtube" ? "Enviando…" : v.youtube_id ? "✓ En YouTube" : "▶ Subir a YouTube"}</button>
          <button className="btn tt sm" disabled={!!busy || !canTT(v) || !st.tiktok.connected} onClick={() => act(v.id, "publish_tiktok")}>
            {busy === v.id + "publish_tiktok" ? "Enviando…" : !canTT(v) ? "✓ En TikTok" : v.tiktok_status && ["failed", "FAILED"].includes(v.tiktok_status) ? "♪ Reintentar TikTok" : "♪ Subir a TikTok"}</button>
        </div>
      )}
      {(v.status === "pending_approval" || v.status === "approved") && (
        <div className="btns">
          {v.status === "pending_approval" && <button className="btn red sm" disabled={!!busy} onClick={() => act(v.id, "approve")}>Aprobar</button>}
          <button className="btn sm" disabled={!!busy} onClick={() => act(v.id, "reject")}>Rechazar</button>
          {v.video_url && open !== v.id && <button className="btn ghost sm" onClick={() => setOpen(v.id)}>▶ Ver</button>}
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="wrap">
        <div className="top">
          <div className="brand"><i>▶</i> Shorts AI Studio</div>
          <button className="btn ghost sm" onClick={async () => { await supa().auth.signOut(); window.location.href = "/login"; }}>Salir</button>
        </div>

        {tab === "home" && (
          <>
            <div className="grid2">
              <div className="stat"><b>{st.totals.published}</b><span>Videos publicados</span></div>
              <div className="stat red"><b>{fmt(st.totals.views)}</b><span>Visualizaciones</span></div>
              <div className="stat"><b>{fmt(st.totals.likes)}</b><span>Likes</span></div>
              <div className="stat"><b>{usd(st.costs.today)}</b><span>Gasto hoy / {usd(s.daily_budget_usd)}</span><div className="bar"><i style={{ width: budgetPct + "%" }} /></div></div>
            </div>

            <h2>Motor</h2>
            <div className="card">
              <div className="row">
                <div><b><span className={`dot ${s.automation_enabled ? "on" : ""}`} />Motor automático</b>
                  <div className="sub">{s.automation_enabled ? "Activo" : "Apagado"} · {s.schedule.length} videos diarios · {s.language === "es" ? "Español" : "English"}</div></div>
                <Switch on={s.automation_enabled} disabled={busy === "save"} onChange={(v) => save({ automation_enabled: v }, v ? "Motor activado" : "Motor apagado")} />
              </div>
              <div className="row">
                <div><b>Publicación pública</b><div className="sub">{s.public_publishing_enabled ? "Los videos aprobados se publican públicos en su horario" : "Apagada: todo se sube como privado"}</div></div>
                <Switch on={s.public_publishing_enabled} disabled={busy === "save"} onChange={(v) => {
                  if (v && !confirm("¿Confirmas que las pruebas funcionan? Los videos aprobados se publicarán PÚBLICOS en su horario.")) return;
                  save({ public_publishing_enabled: v }, v ? "Publicación pública activada" : "Publicación pública desactivada");
                }} />
              </div>
              <div className="row">
                <div><b>Aprobar antes de publicar</b><div className="sub">{s.require_approval ? "Encendido: cada video espera a que le des Aprobar" : "Apagado: los videos programados se suben solos a su hora"}</div></div>
                <Switch on={s.require_approval} onChange={(v) => save({ require_approval: v })} />
              </div>
            </div>
            <button className="btn red block" disabled={!!busy} onClick={() => run("generate", true)}>
              {busy === "generate+pub" ? "Enviando…" : st.tiktok.connected ? "🚀 Crear y subir a YouTube + TikTok" : "🚀 Crear y subir ahora"}
            </button>
            <div style={{ height: 10 }} />
            <button className="btn block" disabled={!!busy} onClick={() => run("generate")}>
              {busy === "generate" ? "Enviando…" : "＋ Crear video para revisar"}
            </button>
            <p className="sub" style={{ textAlign: "center" }}>
              {s.public_publishing_enabled ? "“Crear y subir” publica PÚBLICO." : "“Crear y subir” lo sube PRIVADO (la publicación pública está apagada)."}
              {!st.configured.instant && " Arranca en la próxima revisión de la nube (máx. ~10 min)."}
            </p>
            {st.queued_jobs > 0 && <div className="warn">{st.queued_jobs} orden(es) en cola: la nube las ejecuta en su próxima revisión (máx. ~10 min).</div>}
            {!st.youtube.connected && <div className="warn">YouTube no está conectado. Ve a la pestaña Más → Conectar YouTube.</div>}

            <h2>Cola de publicaciones</h2>
            {queue.length ? queue.map((v) => <VideoCard key={v.id} v={v} />) : <div className="card empty">No hay videos en cola. Toca “Crear nuevo video”.</div>}
          </>
        )}

        {tab === "videos" && (
          <>
            <h2>Videos</h2>
            <div className="btns" style={{ marginTop: 0, marginBottom: 12 }}>
              {["all", "pending_approval", "approved", "published", "failed"].map((f) => (
                <button key={f} className={`btn sm ${filter === f ? "red" : ""}`} onClick={() => setFilter(f)}>{f === "all" ? "Todos" : STATUS[f]}</button>
              ))}
            </div>
            {shown.length ? shown.map((v) => <VideoCard key={v.id} v={v} />) : <div className="card empty">Nada por aquí todavía.</div>}
            <button className="btn block" disabled={!!busy} onClick={() => run("stats")}>Actualizar estadísticas de YouTube</button>
          </>
        )}

        {tab === "schedule" && (
          <>
            <h2>Horarios · {s.timezone}</h2>
            <div className="card">
              <p className="sub" style={{ marginTop: 0 }}>Hora de Chicago. El cambio de horario de verano se aplica solo.</p>
              <div className="times">
                {form.schedule.map((t: string, i: number) => (
                  <div className="time" key={i}>
                    <input className="in" type="time" value={t} onChange={(e) => { const sc = [...form.schedule]; sc[i] = e.target.value; setForm({ ...form, schedule: sc }); }} />
                    <button className="btn sm" onClick={() => setForm({ ...form, schedule: form.schedule.filter((_: any, j: number) => j !== i) })}>Quitar</button>
                  </div>
                ))}
              </div>
              <div className="btns">
                <button className="btn sm" onClick={() => setForm({ ...form, schedule: [...form.schedule, "12:00"] })}>＋ Agregar horario</button>
              </div>
            </div>
            <button className="btn red block" disabled={busy === "save"} onClick={() => save({ schedule: form.schedule }, "Horarios guardados")}>Guardar horarios ({form.schedule.length} al día)</button>
          </>
        )}

        {tab === "settings" && (
          <>
            <h2>Contenido</h2>
            <div className="card">
              <label className="f"><span>Temática del canal</span>
                <textarea className="in" value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value })} /></label>
              <label className="f"><span>Tipo de historias</span>
                <select className="in" value={form.story_style || "lessons"} onChange={(e) => setForm({ ...form, story_style: e.target.value })}>
                  <option value="lessons">Historias con enseñanza (valores)</option>
                  <option value="adventure">Aventuras y misterio</option>
                  <option value="mix">Variado (alterna enseñanza y aventura)</option></select></label>
              <label className="f"><span>Estilo visual</span>
                <select className="in" value={form.visual_style || "3d"} onChange={(e) => setForm({ ...form, visual_style: e.target.value })}>
                  <option value="3d">Animación 3D con personajes</option>
                  <option value="stock">Clips reales (Pexels) / imágenes</option>
                  <option value="mix">Mixto</option></select></label>
              <label className="f"><span>Idioma</span>
                <select className="in" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
                  <option value="es">Español</option><option value="en">English</option></select></label>
              <label className="f"><span>Voz (ElevenLabs)</span>
                <select className="in" value={VOICES.some((v) => v.id === form.voice_id) ? form.voice_id : "custom"} onChange={(e) => setForm({ ...form, voice_id: e.target.value === "custom" ? "" : e.target.value })}>
                  {VOICES.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}<option value="custom">Otra (pegar ID)…</option></select></label>
              {!VOICES.some((v) => v.id === form.voice_id) && (
                <label className="f"><span>ID de voz</span><input className="in" value={form.voice_id} onChange={(e) => setForm({ ...form, voice_id: e.target.value })} placeholder="ID de ElevenLabs" /></label>)}
              <label className="f"><span>Duración: {form.duration_seconds} segundos</span>
                <input type="range" min={30} max={60} step={5} value={form.duration_seconds} onChange={(e) => setForm({ ...form, duration_seconds: +e.target.value })} /></label>
            </div>
            <h2>Seguridad y gastos</h2>
            <div className="card">
              <label className="f"><span>Presupuesto máximo diario (USD)</span>
                <input className="in" type="number" inputMode="decimal" min={0} step={0.5} value={form.daily_budget_usd} onChange={(e) => setForm({ ...form, daily_budget_usd: e.target.value })} /></label>
              <div className="row"><div><b>Declarar contenido sintético</b><div className="sub">Avisa a YouTube que usa voz/imágenes de IA</div></div>
                <Switch on={form.synthetic_media} onChange={(v) => setForm({ ...form, synthetic_media: v })} /></div>
              <div className="row"><div><b>Hecho para niños</b><div className="sub">Marca los videos como contenido infantil (COPPA)</div></div>
                <Switch on={form.made_for_kids} onChange={(v) => setForm({ ...form, made_for_kids: v })} /></div>
            </div>
            <button className="btn red block" disabled={busy === "save"} onClick={() => save({
              theme: form.theme, language: form.language, visual_style: form.visual_style || "3d", story_style: form.story_style || "lessons", voice_id: form.voice_id, duration_seconds: form.duration_seconds,
              daily_budget_usd: +form.daily_budget_usd, synthetic_media: form.synthetic_media, made_for_kids: form.made_for_kids,
            }, "Ajustes guardados")}>Guardar ajustes</button>
          </>
        )}

        {tab === "more" && (
          <>
            <h2>YouTube</h2>
            <div className="card">
              <div className="row">
                <div><b><span className={`dot ${st.youtube.connected && st.youtube.status === "ok" ? "on" : ""}`} />{st.youtube.connected ? (st.youtube.channel_title || "Canal conectado") : "No conectado"}</b>
                  <div className="sub">{st.youtube.status === "reconnect_required" ? "Google pidió volver a autorizar." : st.youtube.connected ? "Permisos: subir videos y ver estadísticas" : "Solo pedimos subir videos y ver estadísticas"}</div></div>
              </div>
              <button className="btn red block" style={{ marginTop: 12 }} disabled={!st.configured.google} onClick={connectYouTube}>
                {st.youtube.connected ? "Reconectar YouTube" : "Conectar YouTube"}</button>
              {!st.configured.google && <div className="warn">Falta GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET en Vercel.</div>}
            </div>

            <h2>TikTok</h2>
            <div className="card">
              <div className="row">
                <div><b><span className={`dot ${st.tiktok.connected && st.tiktok.status === "ok" ? "on" : ""}`} />{st.tiktok.connected ? (st.tiktok.display_name || "Cuenta conectada") : "No conectado"}</b>
                  <div className="sub">{st.tiktok.status === "reconnect_required" ? "TikTok pidió volver a autorizar." : "Publica cada video también en TikTok, a la misma hora"}</div></div>
                <Switch on={s.tiktok_enabled} disabled={!st.tiktok.connected} onChange={(v) => save({ tiktok_enabled: v }, v ? "TikTok activado" : "TikTok desactivado")} />
              </div>
              <div className="row">
                <div style={{ flex: 1 }}><b>Modo</b>
                  <select className="in" style={{ marginTop: 6 }} value={s.tiktok_mode} onChange={(e) => save({ tiktok_mode: e.target.value })}>
                    <option value="direct">Publicar directo</option><option value="draft">Enviar a borradores (yo toco Publicar)</option></select></div>
              </div>
              <div className="row">
                <div style={{ flex: 1 }}><b>Privacidad (modo directo)</b>
                  <select className="in" style={{ marginTop: 6 }} value={s.tiktok_privacy} onChange={(e) => save({ tiktok_privacy: e.target.value })}>
                    <option value="SELF_ONLY">Solo yo (obligatorio hasta que TikTok apruebe la app)</option><option value="PUBLIC_TO_EVERYONE">Público</option>
                    <option value="FOLLOWER_OF_CREATOR">Seguidores</option><option value="MUTUAL_FOLLOW_FRIENDS">Amigos</option></select></div>
              </div>
              <button className="btn red block" style={{ marginTop: 12 }} disabled={!st.configured.tiktok} onClick={connectTikTok}>
                {st.tiktok.connected ? "Reconectar TikTok" : "Conectar TikTok"}</button>
              {!st.configured.tiktok && <div className="warn">Falta TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET en Vercel.</div>}
            </div>

            <h2>Gastos de API</h2>
            <div className="card">
              <div className="row"><span>Hoy</span><b>{usd(st.costs.today)}</b></div>
              <div className="row"><span>Últimos 30 días</span><b>{usd(st.costs.month)}</b></div>
              {Object.entries(st.costs.byProvider).map(([k, v]: any) => <div className="row" key={k}><span className="sub">{k}</span><span>{usd(v)}</span></div>)}
            </div>

            <h2>Errores recientes</h2>
            {st.errors.length ? st.errors.map((e: any) => (
              <div className="card" key={e.id}>
                <div className="row"><b className="mono">{e.location}</b><span className="sub">{new Date(e.created_at).toLocaleString("es")}</span></div>
                <p className="err mono" style={{ whiteSpace: "pre-wrap", maxHeight: 140, overflow: "auto" }}>{e.message}</p>
              </div>
            )) : <div className="card empty">Sin errores 🎉</div>}
          </>
        )}
      </div>

      {toast && <div className={`toast ${toast.ok ? "ok" : ""}`}>{toast.msg}</div>}

      <nav className="tabs">
        {([["home", "Inicio"], ["videos", "Videos"], ["schedule", "Horarios"], ["settings", "Ajustes"], ["more", "Más"]] as [Tab, string][]).map(([k, label]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{Icon[k]}{label}</button>
        ))}
      </nav>
    </>
  );
}
