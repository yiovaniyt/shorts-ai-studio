export const metadata = { title: "Privacidad · Shorts AI Studio", robots: { index: true, follow: true } };

export default function Privacy() {
  return (
    <div className="wrap" style={{ paddingTop: 40 }}>
      <div className="brand" style={{ marginBottom: 20 }}><i>▶</i> Shorts AI Studio</div>
      <div className="card">
        <h1 style={{ marginTop: 0 }}>Política de privacidad</h1>
        <p className="sub">Última actualización: 30 de noviembre de 2026</p>
        <p>Shorts AI Studio es una aplicación de uso personal. Solo su propietario puede iniciar sesión y conectar su cuenta.</p>
        <h3>Datos de Google que usamos</h3>
        <p>Con tu autorización, la app solicita dos permisos de YouTube: <b>subir videos</b> (youtube.upload) y <b>ver información de
          tu canal y estadísticas</b> (youtube.readonly). Se usan únicamente para publicar en tu canal los videos que la app crea
          y para mostrarte visualizaciones y likes en tu panel.</p>
        <h3>Datos de TikTok que usamos</h3>
        <p>Si conectas TikTok, la app solicita <b>user.info.basic</b> (nombre visible de tu cuenta), <b>video.publish</b> (publicar
          tus videos) y <b>video.upload</b> (enviarlos a tus borradores). Se usan solo para publicar en tu cuenta los videos creados
          por la app. Puedes revocar el acceso en la configuración de TikTok → Seguridad → Apps.</p>
        <h3>Almacenamiento</h3>
        <p>Los tokens de acceso de YouTube y TikTok se guardan cifrado en reposo en una base de datos privada (Supabase) a la que solo accede
          el servidor de la app. No se comparte, no se vende y no se usa para publicidad ni para entrenar modelos.</p>
        <h3>Uso limitado</h3>
        <p>El uso de la información recibida de las APIs de Google cumple la Política de datos de usuario de los servicios de
          API de Google, incluidos los requisitos de Uso limitado.</p>
        <h3>Revocar acceso</h3>
        <p>Puedes revocar el acceso en cualquier momento en myaccount.google.com/permissions. Al revocarlo, la app deja de poder
          publicar y se puede eliminar el token guardado.</p>
        <h3>Contacto</h3>
        <p>Para cualquier duda, escribe al correo de asistencia indicado en la pantalla de consentimiento de Google.</p>
        <hr style={{ borderColor: "var(--line)" }} />
        <p className="sub">English summary: this personal app requests YouTube upload and read-only scopes only to publish the owner's
          own videos and show channel statistics. Tokens are stored privately, never shared or sold. Google API data use complies
          with the Google API Services User Data Policy, including the Limited Use requirements. Revoke access anytime at
          myaccount.google.com/permissions.</p>
      </div>
    </div>
  );
}
