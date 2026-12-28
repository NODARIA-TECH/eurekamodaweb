// Publicación automática: cada día (a la hora y los días elegidos en Panel → Redes) la web elige una prenda,
// la IA escribe el texto mirando las fotos y se publica en Instagram (y llega como borrador a TikTok).
// Lo lanza lib/tareas.ts cada 20 minutos; aquí se decide si toca.
import { promises as fs } from 'fs';
import path from 'path';
import type { Product } from './types';
import { listProducts, listCategories, shownInShop } from './store';
import { describirPrenda, iaConfigurada } from './ia';
import { estadoRedes, leerAuto, guardarAuto, publicar, publicarMedios, fotoRedes, todasPublicaciones, type AutoCfg, type ResultadoRed } from './redes';
import { siguienteDeCola, publicarItem, escribirTexto, retomarPendientes, limpiarContenido } from './contenido';
import { sendMail, mailConfigured } from './mailer';
import { shopEmail } from './order-emails';
import { siteUrl } from './seo';
import { RECOGIDA } from './envio';

const DIAS = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const nombreDia = (n: number) => DIAS[n] || '';

/** Fecha, día de la semana (1 = lunes) y hora en Madrid */
export function ahoraMadrid(d = new Date()) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const dia = ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 } as Record<string, number>)[p.weekday] || 1;
  return { fecha: `${p.year}-${p.month}-${p.day}`, dia, hora: Number(p.hour) };
}

/** Fotos de la prenda que valen para redes (subidas a la web), la principal primero. Máximo 6. */
export const fotosDe = (p: Product) =>
  Array.from(new Set([p.image, ...(p.images || []), ...Object.values(p.colorImages || {})])).filter((f) => /^\/(media|img)\//.test(f || '')).slice(0, 6);

// Categorías que no salen solas en los posts de prendas (no son ropa). Se pueden subir igual en «Contenido redes».
export const FUERA_DE_AUTO = ['ambientadores'];

const conStock = (p: Product) => (p.variants?.length ? p.variants.some((v) => v.stock > 0) : p.stock > 0);

/** Prendas que se pueden publicar: se ven en la tienda, tienen stock y foto, y no están excluidas. */
export async function candidatas(cfg?: AutoCfg): Promise<Product[]> {
  const c = cfg || (await leerAuto());
  const fuera = new Set(c.excluidos || []);
  return (await listProducts()).filter((p) => shownInShop(p) && conStock(p) && fotosDe(p).length > 0 && !fuera.has(p.id) && !FUERA_DE_AUTO.includes(p.category));
}

/**
 * Qué prenda toca: la elegida a mano; si no, la novedad más reciente que nunca se ha publicado;
 * si ya se publicaron todas, la que lleva más tiempo sin salir.
 */
export async function siguientePrenda(cfg?: AutoCfg): Promise<Product | null> {
  return (await ordenPrendas(cfg))[0] || null;
}

/** Prendas en el orden en que tocan: la elegida a mano, las novedades nunca publicadas y luego las que llevan más sin salir. */
export async function ordenPrendas(cfg?: AutoCfg): Promise<Product[]> {
  const c = cfg || (await leerAuto());
  const lista = await candidatas(c);
  const ultima = new Map<string, string>();
  for (const x of await todasPublicaciones()) {
    if (!x.ok) continue;
    for (const id of x.prendas?.length ? x.prendas : [x.productId]) if (!ultima.has(id) || x.at > ultima.get(id)!) ultima.set(id, x.at);
  }
  const nunca = lista.filter((p) => !ultima.has(p.id)).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const ya = lista.filter((p) => ultima.has(p.id)).sort((a, b) => ultima.get(a.id)!.localeCompare(ultima.get(b.id)!));
  const orden = [...nunca, ...ya];
  const fijada = c.siguiente ? orden.find((p) => p.id === c.siguiente) : undefined;
  return fijada ? [fijada, ...orden.filter((p) => p !== fijada)] : orden;
}

/** Las 3–4 prendas del próximo post de varias prendas (si no hay contenido en la cola). */
export async function prendasLook(cfg?: AutoCfg): Promise<Product[]> {
  return (await ordenPrendas(cfg)).slice(0, 4);
}

const eur = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

/** Texto de la publicación: con IA (mirando las fotos) o, si no hay IA o falla, una plantilla bonita. */
export async function textoPara(p: Product): Promise<{ texto: string; ia: boolean }> {
  if (iaConfigurada()) {
    const cat = (await listCategories().catch(() => [])).find((c) => c.slug === p.category)?.name;
    const r = await describirPrenda(p, cat).catch(() => null);
    if (r?.ok && r.caption.trim()) return { texto: r.caption.trim().slice(0, 2200), ia: true };
  }
  const tallas = p.sizes?.length ? `\nTallas: ${p.sizes.join(' · ')}` : '';
  return {
    ia: false,
    texto: `✨ ${p.name} ✨\n\n${(p.description || '').split('\n')[0].slice(0, 220)}${tallas}\n💶 ${eur(p.price)}\n\n🛍️ Disponible en nuestra tienda (${RECOGIDA.direccion}) y en eurekamoda.com\n\n#eurekamoda #ecija #modamujer #moda #tiendadeecija #outfit`.replace(/\n\n\n+/g, '\n\n'),
  };
}

export type ResultadoAuto = { ok: boolean; error?: string; prenda?: { id: string; name: string }; resultados?: ResultadoRed[]; ia?: boolean; texto?: string; que?: 'cola' | 'look' | 'prenda' };

export async function redesListas(cfg: AutoCfg) {
  const e = await estadoRedes();
  return cfg.redes.filter((r) => (r === 'instagram' ? e.instagram && !e.instagram.caducada : e.tiktok && !e.tiktok.caducada));
}

/**
 * Publica lo que toca hoy: lo primero de la cola de contenido (vídeos y fotos subidos por la tienda);
 * si está vacía, según «relleno»: un post de 3–4 prendas, una prenda, o nada.
 */
export async function publicarLoDeHoy(): Promise<ResultadoAuto | null> {
  const cfg = await leerAuto();
  const redes = await redesListas(cfg);
  if (!redes.length) return { ok: false, error: 'No hay ninguna de las redes elegidas conectada (Panel → Redes).' };
  const it = await siguienteDeCola();
  if (it) {
    const r = await publicarItem(it.id, redes, { auto: true });
    return { ok: r.ok, error: r.error, prenda: { id: 'cola:' + it.id, name: r.nombre || 'Contenido' }, resultados: r.resultados, texto: r.texto, que: 'cola' };
  }
  const relleno = cfg.relleno || 'look';
  if (relleno === 'nada') return null;
  if (relleno === 'prenda') return { ...(await publicarSiguiente()), que: 'prenda' };
  return publicarLook(cfg, redes);
}

/** Post de 3–4 prendas: carrusel con la foto principal de cada una (y una segunda si son pocas). */
export async function publicarLook(cfg: AutoCfg, redes: ('instagram' | 'tiktok')[]): Promise<ResultadoAuto> {
  const prendas = await prendasLook(cfg);
  if (prendas.length < 2) return { ...(await publicarSiguiente()), que: 'prenda' };
  const fotos: string[] = prendas.map((p) => fotosDe(p)[0]);
  for (const p of prendas) if (fotos.length < 6 && fotosDe(p)[1]) fotos.push(fotosDe(p)[1]);
  const ids = prendas.map((p) => p.id);
  const t = await escribirTexto({ id: 'look', piezas: fotos.map((src) => ({ tipo: 'foto' as const, src })), productos: ids }, 'look');
  const nombre = `Post de ${prendas.length} prendas · ${prendas[0].name} y ${prendas.length - 1} más`;
  const resultados = await publicarMedios({ id: 'look:' + new Date().toISOString().slice(0, 10), name: nombre }, fotos.map((src) => ({ tipo: 'foto' as const, url: fotoRedes(src) })), t.texto, redes, { auto: true, prendas: ids });
  const ok = resultados.some((r) => r.ok);
  if (ok && cfg.siguiente && ids.includes(cfg.siguiente)) await guardarAuto({ siguiente: undefined });
  return { ok, prenda: { id: 'look', name: nombre }, resultados, ia: t.ia, texto: t.texto, que: 'look', error: ok ? undefined : resultados.map((r) => `${r.red}: ${r.error}`).join(' · ') };
}

/** Publica ya la siguiente prenda (una sola) en las redes elegidas y conectadas. */
export async function publicarSiguiente(): Promise<ResultadoAuto> {
  const cfg = await leerAuto();
  const redes = await redesListas(cfg);
  if (!redes.length) return { ok: false, error: 'No hay ninguna de las redes elegidas conectada (Panel → Redes).' };
  const p = await siguientePrenda(cfg);
  if (!p) return { ok: false, error: 'No hay ninguna prenda para publicar (necesitan foto, precio y stock).' };
  const { texto, ia } = await textoPara(p);
  const resultados = await publicar({ id: p.id, name: p.name }, fotosDe(p), texto, redes, { auto: true });
  const ok = resultados.some((r) => r.ok);
  if (ok && cfg.siguiente === p.id) await guardarAuto({ siguiente: undefined });
  return { ok, prenda: { id: p.id, name: p.name }, resultados, ia, texto, error: ok ? undefined : resultados.map((r) => `${r.red}: ${r.error}`).join(' · ') };
}

export async function avisarPublicacion(r: ResultadoAuto, ultimoIntento = true) { return avisar(r, ultimoIntento); }
async function avisar(r: ResultadoAuto, ultimoIntento: boolean) {
  if (!mailConfigured() || !shopEmail()) return;
  const base = siteUrl();
  const lineas = (r.resultados || []).map((x) => `${x.red === 'instagram' ? 'Instagram' : 'TikTok'}: ${x.ok ? (x.red === 'tiktok' ? 'borrador listo en la app de TikTok (ábrela y pulsa Publicar)' : `publicado ${x.url || ''}`) : `no se pudo (${x.error})`}`);
  const ok = r.ok;
  if (!ok && !ultimoIntento) return;   // solo se avisa del fallo cuando ya no quedan reintentos
  const titulo = ok ? `📸 Publicado hoy: ${r.prenda?.name}` : '⚠️ Hoy no se ha podido publicar en redes';
  const cuerpo = ok ? lineas : [r.error || 'Error desconocido', ...lineas];
  if (ok && r.texto && r.resultados?.some((x) => x.red === 'tiktok' && x.ok)) cuerpo.push(`Texto para pegar en TikTok:\n${r.texto}`);
  await sendMail({
    to: shopEmail(),
    subject: `${titulo} · EUREKA`,
    text: `${titulo}\n\n${cuerpo.join('\n')}\n\nPublicación en redes de la web. Cambiar hora, días o lo próximo que sale: ${base}/admin/redes`,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#2A2018"><h2 style="font-weight:normal">${titulo.replace(/</g, '&lt;')}</h2><ul style="line-height:1.6">${cuerpo.map((l) => `<li style="white-space:pre-wrap">${l.replace(/</g, '&lt;').replace(/(https:\/\/\S+)/g, '<a href="$1">ver</a>')}</li>`).join('')}</ul><p style="font-size:13px;color:#8C7E6A">Publicación en redes de la web. <a href="${base}/admin/redes">Cambiar hora, días o lo próximo que sale</a>.</p></div>`,
  }).catch(() => {});
}

// Cerrojo propio: que nunca se publiquen dos a la vez (dos procesos, o el botón «Publicar ahora» a la vez)
const CERROJO = path.join(process.cwd(), 'data', 'redes-auto.lock');
export async function conCerrojoRedes<T>(fn: () => Promise<T>): Promise<T | null> {
  await fs.mkdir(path.dirname(CERROJO), { recursive: true });
  try { await (await fs.open(CERROJO, 'wx')).close(); }
  catch {
    const st = await fs.stat(CERROJO).catch(() => null);
    if (st && Date.now() - st.mtimeMs < 10 * 60e3) return null;
    await fs.rm(CERROJO, { force: true });
    try { await (await fs.open(CERROJO, 'wx')).close(); } catch { return null; }
  }
  try { return await fn(); } finally { await fs.rm(CERROJO, { force: true }); }
}

/** Llamado cada 20 min: publica si hoy toca, ya es la hora y aún no se ha publicado. Hasta 3 intentos al día. */
export async function revisarPublicacionDiaria(): Promise<ResultadoAuto | null> {
  await retomarPendientes().catch(() => undefined);
  limpiarContenido().catch(() => undefined);
  const cfg = await leerAuto();
  if (!cfg.activo) return null;
  const { fecha, dia, hora } = ahoraMadrid();
  if (!cfg.dias.includes(dia) || hora < cfg.hora || hora > 22 || cfg.ultimoDia === fecha) return null;
  const fallos = cfg.fallosDia === fecha ? cfg.fallos || 0 : 0;
  if (fallos >= 3) return null;
  return conCerrojoRedes(async () => {
    const r = await publicarLoDeHoy();
    if (!r) { await guardarAuto({ ultimoDia: fecha }); return null; }   // cola vacía y «no publicar nada»
    if (r.ok) await guardarAuto({ ultimoDia: fecha, fallosDia: undefined, fallos: 0 });
    else await guardarAuto({ fallosDia: fecha, fallos: fallos + 1 });
    await avisar(r, r.ok || fallos + 1 >= 3);
    console.log(`[redes] Publicación automática ${r.ok ? 'hecha' : 'fallida'}: ${r.prenda?.name || ''} ${r.error || ''}`);
    return r;
  });
}

/** «Publicar ahora» del panel: lo mismo que la diaria pero en el momento, en segundo plano (los vídeos tardan). */
export function publicarAhoraEnSegundoPlano() {
  conCerrojoRedes(async () => {
    const r = await publicarLoDeHoy();
    if (r?.ok) await guardarAuto({ ultimoDia: ahoraMadrid().fecha });
    if (r) await avisar(r, true);
    return r;
  }).catch((e) => console.error('[redes] Publicar ahora:', e?.message));
}
