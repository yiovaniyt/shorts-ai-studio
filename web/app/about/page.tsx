export const metadata = { title: "Shorts AI Studio", robots: { index: true, follow: true } };

export default function About() {
  return (
    <div className="wrap" style={{ paddingTop: 40 }}>
      <div className="brand" style={{ marginBottom: 20 }}><i>▶</i> Shorts AI Studio</div>
      <div className="card">
        <h1 style={{ marginTop: 0 }}>Historias animadas para toda la familia</h1>
        <p>Shorts AI Studio es una herramienta privada que crea cortos animados originales con enseñanzas y los publica
          en el canal de YouTube de su propietario, usando la API oficial de YouTube con su autorización.</p>
        <p className="sub">Shorts AI Studio is a private tool that creates original animated short stories with a lesson
          and publishes them to its owner's YouTube channel through the official YouTube Data API, with the owner's authorization.</p>
        <p><a href="/privacy">Política de privacidad</a> · <a href="/terms">Términos</a></p>
      </div>
    </div>
  );
}
