// Vídeos (y sus fotogramas) de la cola de contenido, públicos para que Instagram y TikTok los descarguen.
// Admite «Range» (descarga por partes), que es como los piden los reproductores y las redes.
import { createReadStream, promises as fs } from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { MEDIA_DIR, validItemId } from '@/lib/contenido';

export const dynamic = 'force-dynamic';
const TIPOS: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', jpg: 'image/jpeg' };

export async function GET(req: Request, { params }: { params: { item: string; f: string } }) {
  const m = /^\d+(?:-f\d)?\.(mp4|mov|webm|jpg)$/.exec(params.f);
  if (!validItemId(params.item) || !m) return new Response('No encontrado', { status: 404 });
  const file = path.join(MEDIA_DIR, params.item, params.f);
  const st = await fs.stat(file).catch(() => null);
  if (!st?.isFile()) return new Response('No encontrado', { status: 404 });
  const base = { 'Content-Type': TIPOS[m[1]], 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400' };
  const rango = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (rango && (rango[1] || rango[2])) {
    let ini = rango[1] ? Number(rango[1]) : st.size - Number(rango[2]);
    let fin = rango[1] && rango[2] ? Number(rango[2]) : st.size - 1;
    ini = Math.max(0, ini); fin = Math.min(st.size - 1, fin);
    if (ini > fin) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${st.size}` } });
    const cuerpo = Readable.toWeb(createReadStream(file, { start: ini, end: fin })) as unknown as ReadableStream;
    return new Response(cuerpo, { status: 206, headers: { ...base, 'Content-Range': `bytes ${ini}-${fin}/${st.size}`, 'Content-Length': String(fin - ini + 1) } });
  }
  const cuerpo = Readable.toWeb(createReadStream(file)) as unknown as ReadableStream;
  return new Response(cuerpo, { headers: { ...base, 'Content-Length': String(st.size) } });
}

export async function HEAD(req: Request, ctx: { params: { item: string; f: string } }) {
  const r = await GET(req, ctx);
  return new Response(null, { status: r.status, headers: r.headers });
}
