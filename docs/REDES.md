# Redes sociales (Instagram y TikTok)

## Conectar (una vez)
- **Instagram** — app de Meta con «API setup with Unified login». En el `.env`: `META_APP_ID`, `META_APP_SECRET`
  (Configuración de la app → Básica) y `META_IG_CONFIG_ID` (el «Identificador de configuración»).
  Dirección de vuelta en Meta: `https://eurekamoda.com/admin/redes/instagram/callback`. La cuenta de Instagram tiene
  que ser profesional y estar invitada (y aceptada) como evaluadora mientras la app esté en desarrollo.
  Después: Panel → Redes → «Conectar con Instagram».
- **TikTok** — app en developers.tiktok.com con Login Kit + Content Posting API, dominio verificado.
  `.env`: `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`. Lo publicado llega como **borrador** a la app de TikTok
  (sus normas piden que la persona confirme cada publicación).
- **IA** (texto): `ANTHROPIC_API_KEY`. Sin ella, los textos salen de una plantilla.
- **ffmpeg** en el servidor (`sudo apt install -y ffmpeg`): convierte los vídeos al formato que piden Instagram y
  TikTok y saca fotogramas para que la IA vea el vídeo. Sin ffmpeg los vídeos MP4/MOV se publican tal cual.

## Cómo se usa
1. **Panel → 📲 Contenido redes**: Mónica sube vídeos y/o fotos (desde el móvil), marca qué prendas salen y, si
   quiere, una nota. Se mete en la **cola**; la IA escribe el texto con el estilo de sus últimos posts de Instagram
   (se puede retocar). Varios archivos = carrusel; un vídeo solo = Reel.
2. **Panel → Redes → Publicación automática**: activar, hora y días. Cada día sale lo primero de la cola. Si la
   cola está vacía: post con 3–4 prendas (lo normal), una prenda o nada. Las novedades salen primero; luego rota.
   Los ambientadores no salen solos (`FUERA_DE_AUTO` en `lib/auto-redes.ts`).
3. Tras cada publicación llega un email a la tienda con el enlace (y el texto para pegar en TikTok).

Archivos: `data/redes.json` (conexiones, ajustes, historial) · `data/redes/` (cola, vídeos y fotogramas).
Los vídeos publicados se borran solos a los 60 días.
