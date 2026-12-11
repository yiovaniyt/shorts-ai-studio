# Shorts AI Studio

Sistema en la nube para crear, editar y publicar YouTube Shorts con IA, controlado desde un panel web optimizado para iPhone.

> Estado: en construcción. Lo que funciona hoy está verificado con pruebas; lo pendiente se lista abajo.

## Qué funciona (verificado)
- Motor de video en Python + FFmpeg: guion → voz → visuales → subtítulos animados → música/efectos → MP4 1080×1920.
- Proveedores intercambiables: Claude API (guion), ElevenLabs (voz), Pexels (videos con licencia).
  Sin claves usa alternativas gratuitas: plantillas, voz Kokoro (local) y arte procedural.
- Programador con zona horaria America/Chicago (horario de verano incluido) y protección contra duplicados.
- Integración YouTube Data API v3 (OAuth 2.0, subida reanudable, privacidad, contenido sintético).
- Control de gasto diario y registro de errores.
- 19 pruebas automáticas (`pytest`).

## Historias con IA (3D)
- Con el secreto `ANTHROPIC_API_KEY` en GitHub, Claude escribe una historia nueva de 3 partes para cada serie,
  cada una con un tema distinto (cazadores, fútbol, piratas, la Luna, dinosaurios, cocina…, 40 temas que rotan).
  Una llamada por historia (unos $0.15, dentro del límite de gasto diario). Las partes 2 y 3 reutilizan la misma historia.
- Sin clave, o si la llamada falla, usa la biblioteca gratis de historias. Ajuste `story_writer`: `auto` | `templates`.

## Estilo 2D y temas virales

- `animation_look` = `"2d"` (por defecto): los mismos personajes y escenarios dibujados como caricatura plana
  (3 tonos de color, sin brillos, contorno negro). `"3d"` vuelve al estilo anterior.
- `trending_stories` = `true` (por defecto, solo con historias de Claude): cada historia nueva se basa en algo que está
  en tendencia hoy (Google Trends México, gratis, y lo más visto en YouTube si existe `YOUTUBE_API_KEY`). Claude elige
  solo temas aptos para niños; si ninguno sirve, usa un tema de la rotación.

## GitHub Actions
- **CI**: corre las pruebas en cada cambio.
- **Studio**: motor en la nube. Cada 30 min (`tick`), estadísticas diarias, y ejecución manual:
  GitHub → Actions → Studio → Run workflow → elige `demo`, `generate`, `publish`, `stats`.
  Las ejecuciones programadas se omiten hasta que Supabase esté configurado.

## Pendiente
- Panel web (Vercel), esquema Supabase y guía de configuración desde iPhone.
- Conexión del canal de YouTube (requiere autorización del dueño).

## Uso local
```bash
pip install -r requirements.txt
python -m pytest -q
python -m studio demo --out demo.mp4   # video de demostración sin claves
```

Las publicaciones públicas automáticas están **desactivadas** por defecto (`public_publishing_enabled = false`).
