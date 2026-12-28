// Subida de vídeos para redes, por trozos (como las fotos: ver lib/chunked.ts). Se guardan en disco sin
// cargarlos en memoria y quedan en data/redes/subidas/<id>.<ext> hasta que se meten en la cola.
//   POST /admin/api/video?id=<id>&i=<trozo>&n=<total>&name=<archivo>  · Cuerpo: los bytes del trozo.
import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { adminGuard, noCache } from '@/lib/admin-api';
import { putChunk, assembleToFile, sweep, MAX_CHUNK } from '@/lib/chunked';
import { SUBIDAS_DIR, MAX_VIDEO, sniffVideo } from '@/lib/contenido';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noCache });

export async function POST(req: Request) {
  const deny = adminGuard(req, { write: true });
  if (deny) return deny;
  const u = new URL(req.url);
  const id = u.searchParams.get('id') || '';
  const i = Number(u.searchParams.get('i'));
  const n = Number(u.searchParams.get('n'));
  let data: Buffer;
  try { data = Buffer.from(await req.arrayBuffer()); } catch { return fail('No llegó el trozo completo. Revisa la conexión y vuelve a intentarlo.'); }
  if (data.length > MAX_CHUNK) return fail('Trozo demasiado grande.', 413);
  if (i === 0 && !sniffVideo(data)) return fail('Esto no parece un vídeo (vale MP4, MOV o WebM).', 422);
  try {
    await putChunk(id, i, n, data);
    if (i < n - 1) return NextResponse.json({ ok: true, i }, { headers: noCache });
    const tmp = path.join(SUBIDAS_DIR, `${id}.tmp`);
    await assembleToFile(id, n, tmp, MAX_VIDEO);
    const fd = await fs.open(tmp, 'r');
    const cab = Buffer.alloc(16);
    await fd.read(new Uint8Array(cab.buffer), 0, 16, 0);
    await fd.close();
    const ext = sniffVideo(cab);
    if (!ext) { await fs.rm(tmp, { force: true }); return fail('Esto no parece un vídeo (vale MP4, MOV o WebM).', 422); }
    await fs.rename(tmp, path.join(SUBIDAS_DIR, `${id}.${ext}`));
    sweep().catch(() => undefined);
    return NextResponse.json({ video: id }, { headers: noCache });
  } catch (e: any) {
    const msg = e?.code === 'ENOSPC' ? 'El servidor se ha quedado sin espacio en disco.' : e?.message || 'Error al guardar el vídeo.';
    console.error('[contenido] Subida de vídeo:', msg);
    return fail(msg, 500);
  }
}
