export const metadata = { title: "Términos · Shorts AI Studio" };

export default function Terms() {
  return (
    <div className="wrap" style={{ paddingTop: 40 }}>
      <div className="brand" style={{ marginBottom: 20 }}><i>▶</i> Shorts AI Studio</div>
      <div className="card">
        <h1 style={{ marginTop: 0 }}>Términos de uso</h1>
        <p>Shorts AI Studio es una herramienta privada para el propietario de un canal de YouTube. El propietario es responsable
          del contenido que publica y de cumplir las políticas de YouTube. Los videos se generan con contenido original y recursos
          con licencia. La app se ofrece tal cual, sin garantías.</p>
        <p><a href="/privacy">Política de privacidad</a></p>
      </div>
    </div>
  );
}
