// Contenido para redes: Mónica sube vídeos o tandas de fotos (Panel → Contenido redes), marca qué prendas
// salen y, si quiere, una nota. La IA escribe el texto con el estilo de su Instagram y cada día se publica
// lo primero de la cola (lib/auto-redes.ts). Si la cola está vacía se prepara un post de 3–4 prendas.
//
// Archivos: data/redes/cola.json · data/redes/subidas/<id>.<ext> (vídeo recién subido) ·
//           data/redes/media/<item>/<n>.mp4 y <n>-f1.jpg… (vídeo convertido y fotogramas)
// Los vídeos se sirven públicamente en /redes/video/<item>/<archivo> (Instagram y TikTok los descargan de ahí).
import { promises as fs } from 'fs';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import { randomBytes } from 'crypto';
import type { Product } from './types';
import { listProducts, listCategories } from './store';
import { escribirPost, iaConfigurada } from './ia';
import { publicarMedios, estiloInstagram, fotoRedes, type Medio, type ResultadoRed } from './redes';
import { siteUrl } from './seo';
import { RECOGIDA } from './envio';

export const REDES_DIR = path.join(process.cwd(), 'data', 'redes');
export const SUBIDAS_DIR = path.join(REDES_DIR, 'subidas');
export const MEDIA_DIR = path.join(REDES_DIR, 'media');
const COLA = path.join(REDES_DIR, 'cola.json');

export const MAX_VIDEO = 300 * 1024 * 1024;   // 300 MB
export const MAX_SEGUNDOS = 180;              // los vídeos se recortan a 3 minutos
export const MAX_PIEZAS = 10;                 // lo máximo de un carrusel de Instagram
export const MAX_PRENDAS = 6;

export type Pieza =
  | { tipo: 'foto'; src: string }                                                        // /media/xxx.webp (subida a la web)
  | { tipo: 'video'; archivo: string; frames: string[]; segundos?: number; ancho?: number; alto?: number };
export type EstadoItem = 'procesando' | 'listo' | 'publicando' | 'publicado' | 'error';
export type ItemCola = {
  id: string;
  creado: string;
  estado: EstadoItem;
  piezas: Pieza[];
  productos: string[];      // prendas que salen (ids)
  nota?: string;            // lo que quiere contar Mónica
  texto?: string;           // texto de la publicación (lo escribe la IA y se puede editar)
  textoIA?: boolean;
  editado?: boolean;        // si Mónica lo ha retocado, la IA no lo vuelve a escribir sola
  orden: number;
  error?: string;
  aviso?: string;           // p. ej. «el vídeo se ha recortado a 3 minutos»
  publicado?: string;
  resultados?: ResultadoRed[];
  intentado?: string;       // cuándo empezó a procesarse / publicarse (para retomar si se cortó)
};

/* ------------------------------ cola (archivo JSON, escritura atómica y en fila) ------------------------------ */
async function leerCola(): Promise<ItemCola[]> {
  try { return JSON.parse(await fs.readFile(COLA, 'utf8')); } catch { return []; }
}
async function guardarCola(items: ItemCola[]) {
  await fs.mkdir(REDES_DIR, { recursive: true });
  const tmp = COLA + '.' + process.pid + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(items, null, 2));
  await fs.rename(tmp, COLA);
}
let fila: Promise<unknown> = Promise.resolve();
function cambiarCola<T>(fn: (items: ItemCola[]) => T | Promise<T>): Promise<T> {
  const p = fila.then(async () => { const items = await leerCola(); const r = await fn(items); await guardarCola(items); return r; });
  fila = p.catch(() => undefined);
  return p;
}
export async function listarCola(): Promise<ItemCola[]> {
  return (await leerCola()).sort((a, b) => a.orden - b.orden);
}
export async function itemCola(id: string) { return (await leerCola()).find((x) => x.id === id) || null; }
export async function actualizarItem(id: string, cambios: Partial<ItemCola>) {
  return cambiarCola((items) => { const it = items.find((x) => x.id === id); if (it) Object.assign(it, cambios); return it || null; });
}
export const validItemId = (id: string) => /^[a-z0-9]{12,32}$/.test(id);

/** Lo siguiente que se publica: el primero «listo» de la cola. */
export async function siguienteDeCola(): Promise<ItemCola | null> {
  return (await listarCola()).find((x) => x.estado === 'listo') || null;
}

/* ------------------------------ vídeo: comprobar, convertir y sacar fotogramas ------------------------------ */
let ffmpegOk: boolean | null = null;
export function hayFfmpeg(): boolean {
  if (ffmpegOk === null) {
    try { ffmpegOk = spawnSync('ffmpeg', ['-version'], { timeout: 5000 }).status === 0; } catch { ffmpegOk = false; }
  }
  return ffmpegOk;
}

/** ¿Es un vídeo? MP4/MOV (caja «ftyp») o WebM. Devuelve la extensión. */
export function sniffVideo(b: Buffer): 'mp4' | 'mov' | 'webm' | null {
  if (b.length >= 12 && b.toString('latin1', 4, 8) === 'ftyp') return b.toString('latin1', 8, 10) === 'qt' ? 'mov' : 'mp4';
  if (b.length >= 4 && b.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  return null;
}

function ejecutar(cmd: string, args: string[], ms: number): Promise<{ ok: boolean; salida: string }> {
  return new Promise((resolve) => {
    let salida = '';
    let p: ReturnType<typeof spawn>;
    try { p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e: any) { resolve({ ok: false, salida: String(e?.message || e) }); return; }
    const t = setTimeout(() => p.kill('SIGKILL'), ms);
    p.stdout?.on('data', (d) => { salida = (salida + d).slice(-4000); });
    p.stderr?.on('data', (d) => { salida = (salida + d).slice(-4000); });
    p.on('error', (e) => { clearTimeout(t); resolve({ ok: false, salida: String(e.message) }); });
    p.on('close', (code) => { clearTimeout(t); resolve({ ok: code === 0, salida }); });
  });
}

async function datosVideo(file: string): Promise<{ segundos?: number; ancho?: number; alto?: number }> {
  const r = await ejecutar('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file], 30000);
  try {
    const j = JSON.parse(r.salida);
    return { segundos: Number(j.format?.duration) || undefined, ancho: j.streams?.[0]?.width, alto: j.streams?.[0]?.height };
  } catch { return {}; }
}

/**
 * Deja el vídeo como lo piden Instagram y TikTok: MP4 H.264 + AAC, 30 fps, máx. 1080 de ancho, «faststart»,
 * recortado a 3 minutos. Saca 3 fotogramas (para que la IA vea el vídeo y como portada).
 * Sin ffmpeg en el servidor se usa el archivo tal cual (MP4/MOV) y la IA solo ve las fotos de las prendas.
 */
async function convertirVideo(dir: string, n: number, original: string, ext: string): Promise<{ pieza: Pieza; aviso?: string }> {
  if (!hayFfmpeg()) {
    const archivo = `${n}.${ext === 'webm' ? 'webm' : ext}`;
    await fs.rename(original, path.join(dir, archivo));
    return { pieza: { tipo: 'video', archivo, frames: [] }, aviso: ext === 'webm' ? 'Este vídeo es WebM: Instagram no lo acepta sin convertir. Instala ffmpeg en el servidor.' : undefined };
  }
  const antes = await datosVideo(original);
  const archivo = `${n}.mp4`;
  const r = await ejecutar('ffmpeg', [
    '-y', '-i', original, '-t', String(MAX_SEGUNDOS),
    '-vf', "scale='min(1080,iw)':-2:flags=lanczos,format=yuv420p", '-r', '30',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-profile:v', 'high', '-level', '4.1',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
    '-movflags', '+faststart', path.join(dir, archivo),
  ], 20 * 60e3);
  if (!r.ok) throw new Error('No se ha podido convertir el vídeo. ¿Está bien grabado? ' + r.salida.split('\n').filter(Boolean).slice(-1)[0]?.slice(0, 160));
  await fs.rm(original, { force: true });
  const d = await datosVideo(path.join(dir, archivo));
  const frames: string[] = [];
  const dur = d.segundos || antes.segundos || 3;
  const puntos = [0.15, 0.5, 0.85];
  for (let i = 0; i < puntos.length; i++) {
    const f = puntos[i];
    const nombre = `${n}-f${i + 1}.jpg`;
    const fr = await ejecutar('ffmpeg', ['-y', '-ss', (dur * f).toFixed(2), '-i', path.join(dir, archivo), '-frames:v', '1', '-vf', 'scale=720:-2', '-q:v', '3', path.join(dir, nombre)], 60000);
    if (fr.ok) frames.push(nombre);
  }
  const recortado = (antes.segundos || 0) > MAX_SEGUNDOS + 0.5;
  return {
    pieza: { tipo: 'video', archivo, frames, segundos: d.segundos, ancho: d.ancho, alto: d.alto },
    aviso: recortado ? `El vídeo duraba ${Math.round(antes.segundos!)} s: se ha recortado a ${MAX_SEGUNDOS / 60} minutos.` : undefined,
  };
}

/* ------------------------------ crear y procesar ------------------------------ */
export type PiezaNueva = { tipo: 'foto'; src: string } | { tipo: 'video'; subida: string };

/** Mete en la cola lo que ha subido Mónica. Los vídeos se convierten en segundo plano. */
export async function crearItem(input: { piezas: PiezaNueva[]; productos: string[]; nota?: string }): Promise<ItemCola> {
  const id = randomBytes(9).toString('hex');
  const dir = path.join(MEDIA_DIR, id);
  await fs.mkdir(dir, { recursive: true });
  const piezas: Pieza[] = [];
  const pendientes: { n: number; file: string; ext: string }[] = [];
  for (const p of input.piezas.slice(0, MAX_PIEZAS)) {
    if (p.tipo === 'foto') { if (/^\/media\/[\w.-]+$/.test(p.src)) piezas.push({ tipo: 'foto', src: p.src }); continue; }
    const sub = await subidaVideo(p.subida);
    if (!sub) continue;
    const n = piezas.length;   // posición real en el post
    const destino = path.join(dir, `${n}.orig.${sub.ext}`);
    await fs.rename(sub.file, destino);
    pendientes.push({ n, file: destino, ext: sub.ext });
    piezas.push({ tipo: 'video', archivo: '', frames: [] });   // se rellena al convertir
  }
  if (!piezas.length) throw new Error('No ha llegado ningún vídeo ni foto.');
  const item: ItemCola = {
    id, creado: new Date().toISOString(), estado: 'procesando', piezas,
    productos: Array.from(new Set(input.productos)).slice(0, MAX_PRENDAS),
    nota: input.nota?.trim().slice(0, 500) || undefined,
    orden: Date.now(), intentado: new Date().toISOString(),
  };
  await cambiarCola((items) => { items.push(item); });
  procesarItem(id, pendientes).catch((e) => console.error('[contenido] Error procesando', id, e?.message));
  return item;
}

async function subidaVideo(subida: string): Promise<{ file: string; ext: string } | null> {
  if (!/^[a-z0-9]{10,40}$/i.test(subida)) return null;
  for (const ext of ['mp4', 'mov', 'webm']) {
    const file = path.join(SUBIDAS_DIR, `${subida}.${ext}`);
    try { await fs.access(file); return { file, ext }; } catch { /* siguiente */ }
  }
  return null;
}

const enMarcha = new Set<string>();
/** Convierte los vídeos y escribe el texto; deja el elemento «listo» (o «error» con el motivo). */
export async function procesarItem(id: string, pendientes?: { n: number; file: string; ext: string }[]) {
  if (enMarcha.has(id)) return;
  enMarcha.add(id);
  try {
    const dir = path.join(MEDIA_DIR, id);
    // retomar tras un reinicio: buscar los originales que quedaron sin convertir
    const lista = pendientes || (await fs.readdir(dir).catch(() => [] as string[]))
      .map((f) => /^(\d+)\.orig\.(mp4|mov|webm)$/.exec(f)).filter((m): m is RegExpExecArray => !!m)
      .map((m) => ({ n: Number(m[1]), file: path.join(dir, m[0]), ext: m[2] }));
    const avisos: string[] = [];
    for (const v of lista) {
      const r = await convertirVideo(dir, v.n, v.file, v.ext);
      if (r.aviso) avisos.push(r.aviso);
      await cambiarCola((items) => { const it = items.find((x) => x.id === id); if (it) it.piezas[v.n] = r.pieza; });
    }
    const it = await itemCola(id);
    if (!it) return;
    if (it.piezas.some((p) => p.tipo === 'video' && !p.archivo)) throw new Error('Falta un vídeo: vuelve a subirlo.');
    const t = it.texto && it.editado ? { texto: it.texto, ia: !!it.textoIA } : await escribirTexto(it);
    await actualizarItem(id, { estado: 'listo', texto: t.texto, textoIA: t.ia, aviso: avisos.join(' ') || undefined, error: undefined, intentado: undefined });
  } catch (e: any) {
    await actualizarItem(id, { estado: 'error', error: e?.message || String(e), intentado: undefined });
  } finally {
    enMarcha.delete(id);
  }
}

/** Retoma lo que se quedó a medias por un reinicio (lo llama la tarea periódica). */
export async function retomarPendientes() {
  const ahora = Date.now();
  for (const it of await leerCola()) {
    const parado = !it.intentado || ahora - Date.parse(it.intentado) > 30 * 60e3;
    if (it.estado === 'procesando' && parado && !enMarcha.has(it.id)) {
      await actualizarItem(it.id, { intentado: new Date().toISOString() });
      procesarItem(it.id).catch(() => undefined);
    }
    if (it.estado === 'publicando' && parado) await actualizarItem(it.id, { estado: 'listo', error: 'Se cortó la publicación (reinicio del servidor). Se volverá a intentar.' });
  }
}

/* ------------------------------ texto ------------------------------ */
const eur = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
const archivoLocal = (id: string, nombre: string) => path.join(MEDIA_DIR, id, nombre);

export async function prendasDe(ids: string[]): Promise<Product[]> {
  const todas = await listProducts();
  return ids.map((id) => todas.find((p) => p.id === id)).filter((p): p is Product => !!p);
}

function plantilla(tipo: 'video' | 'mixto' | 'fotos' | 'look', prendas: Product[], nota?: string): string {
  const intro = nota || (tipo === 'video' || tipo === 'mixto' ? '¡Mirad lo que tenemos en tienda! ✨' : tipo === 'look' ? 'Nuevos looks para esta semana ✨' : 'Novedades en EUREKA ✨');
  const lista = prendas.map((p) => `• ${p.name} · ${eur(p.price)}`).join('\n');
  return `${intro}\n\n${lista}${lista ? '\n\n' : ''}🛍️ En nuestra tienda (${RECOGIDA.direccion}) y en eurekamoda.com\n\n#eurekamoda #ecija #modamujer #moda #tiendadeecija #outfit`;
}

/** Texto con IA (mirando fotos / fotogramas y con el estilo de su Instagram) o con plantilla. */
export async function escribirTexto(it: Pick<ItemCola, 'id' | 'piezas' | 'productos' | 'nota'>, tipoForzado?: 'look'): Promise<{ texto: string; ia: boolean; error?: string }> {
  const prendas = await prendasDe(it.productos);
  const nv = it.piezas.filter((p) => p.tipo === 'video').length;
  const tipo = tipoForzado || (nv && nv === it.piezas.length ? 'video' : nv ? 'mixto' : 'fotos');
  if (!iaConfigurada()) return { texto: plantilla(tipo, prendas, it.nota), ia: false };
  const imagenes: string[] = [];
  for (const p of it.piezas) {
    if (p.tipo === 'foto') imagenes.push(p.src);
    else for (const f of p.frames) imagenes.push('archivo:' + archivoLocal(it.id, f));
  }
  if (!imagenes.length) for (const p of prendas) if (p.image) imagenes.push(p.image);
  const cats = await listCategories().catch(() => []);
  const r = await escribirPost({
    tipo,
    imagenes: imagenes.slice(0, 6),
    prendas: prendas.map((p) => ({ nombre: p.name, precio: p.price, tallas: p.sizes, colores: p.colors, categoria: cats.find((c) => c.slug === p.category)?.name, descripcion: p.description })),
    nota: it.nota,
    ejemplos: await estiloInstagram().catch(() => []),
  });
  if (r.ok) return { texto: r.caption, ia: true };
  return { texto: plantilla(tipo, prendas, it.nota), ia: false, error: r.error };
}

/* ------------------------------ publicar ------------------------------ */
export const urlVideo = (id: string, archivo: string) => `${siteUrl()}/redes/video/${id}/${archivo}`;

export function mediosDe(it: Pick<ItemCola, 'id' | 'piezas'>): Medio[] {
  return it.piezas.map((p): Medio => p.tipo === 'foto'
    ? { tipo: 'foto', url: fotoRedes(p.src) }
    : { tipo: 'video', url: urlVideo(it.id, p.archivo), portada: p.frames[0] ? urlVideo(it.id, p.frames[0]) : undefined });
}

export function etiqueta(it: Pick<ItemCola, 'piezas'>, prendas: Product[]): string {
  const v = it.piezas.filter((p) => p.tipo === 'video').length, f = it.piezas.length - v;
  const que = v && !f ? (v === 1 ? 'Vídeo' : `${v} vídeos`) : !v ? (f === 1 ? 'Foto' : `${f} fotos`) : `${v} vídeo(s) + ${f} foto(s)`;
  return prendas.length ? `${que} · ${prendas[0].name}${prendas.length > 1 ? ` y ${prendas.length - 1} más` : ''}` : que;
}

/** Publica un elemento de la cola. */
export async function publicarItem(id: string, redes: ('instagram' | 'tiktok')[], opts: { auto?: boolean } = {}): Promise<{ ok: boolean; error?: string; resultados?: ResultadoRed[]; nombre?: string; texto?: string }> {
  const it = await itemCola(id);
  if (!it) return { ok: false, error: 'Ya no existe en la cola.' };
  if (it.estado !== 'listo' && it.estado !== 'error') return { ok: false, error: it.estado === 'procesando' ? 'Aún se está preparando el vídeo.' : 'Ya se está publicando o ya se publicó.' };
  if (!it.texto?.trim()) return { ok: false, error: 'Falta el texto.' };
  const prendas = await prendasDe(it.productos);
  const nombre = etiqueta(it, prendas);
  await actualizarItem(id, { estado: 'publicando', intentado: new Date().toISOString(), error: undefined });
  try {
    const resultados = await publicarMedios({ id: 'cola:' + id, name: nombre }, mediosDe(it), it.texto, redes, { ...opts, prendas: it.productos });
    const ok = resultados.some((r) => r.ok);
    await actualizarItem(id, ok
      ? { estado: 'publicado', publicado: new Date().toISOString(), resultados, intentado: undefined }
      : { estado: 'listo', resultados, error: resultados.map((r) => `${r.red}: ${r.error}`).join(' · '), intentado: undefined });
    return { ok, resultados, nombre, texto: it.texto, error: ok ? undefined : resultados.map((r) => `${r.red}: ${r.error}`).join(' · ') };
  } catch (e: any) {
    await actualizarItem(id, { estado: 'listo', error: e?.message || String(e), intentado: undefined });
    return { ok: false, error: e?.message || String(e), nombre };
  }
}

/** Mover arriba del todo (lo próximo que sale) */
export async function primeroEnCola(id: string) {
  await cambiarCola((items) => { const it = items.find((x) => x.id === id); if (it) it.orden = Math.min(...items.map((x) => x.orden)) - 1; });
}
export async function borrarItem(id: string) {
  if (!validItemId(id)) return;
  await cambiarCola((items) => { const i = items.findIndex((x) => x.id === id); if (i >= 0) items.splice(i, 1); });
  await fs.rm(path.join(MEDIA_DIR, id), { recursive: true, force: true });
}

/** Limpieza: vídeos subidos que nunca se metieron en la cola (más de 1 día) y publicados hace más de 60 días. */
export async function limpiarContenido() {
  const ahora = Date.now();
  for (const f of await fs.readdir(SUBIDAS_DIR).catch(() => [] as string[])) {
    const st = await fs.stat(path.join(SUBIDAS_DIR, f)).catch(() => null);
    if (st && ahora - st.mtimeMs > 864e5) await fs.rm(path.join(SUBIDAS_DIR, f), { force: true });
  }
  for (const it of await leerCola()) if (it.estado === 'publicado' && it.publicado && ahora - Date.parse(it.publicado) > 60 * 864e5) await borrarItem(it.id);
}
