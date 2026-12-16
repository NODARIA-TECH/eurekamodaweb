// Foto de una prenda en JPEG 1080×1350 (4:5) para Instagram, Facebook y TikTok, que la descargan de aquí.
import { promises as fs } from 'fs';
import path from 'path';
import sharp from 'sharp';
import { UPLOAD_DIR } from '@/lib/uploads';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: { f: string } }) {
  let src = '';
  try { src = Buffer.from(params.f.replace(/\.jpg$/i, ''), 'base64url').toString('utf8'); } catch {}
  let file = '';
  const media = /^\/media\/([\w.-]+)$/.exec(src);
  if (media) file = path.join(UPLOAD_DIR, media[1]);
  else if (/^\/img\/[\w\-./]+$/.test(src) && !src.includes('..')) file = path.join(process.cwd(), 'public', src);
  if (!file) return new Response('No encontrada', { status: 404 });
  try {
    const buf = await sharp(await fs.readFile(file)).rotate().resize(1080, 1350, { fit: 'cover', position: 'attention' }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
    return new Response(new Uint8Array(buf), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' } });
  } catch {
    return new Response('No encontrada', { status: 404 });
  }
}
