// Publicación automática: cada día (a la hora y los días elegidos en Panel → Redes) la web elige una prenda,
// la IA escribe el texto mirando las fotos y se publica en Instagram (y llega como borrador a TikTok).
// Lo lanza lib/tareas.ts cada 20 minutos; aquí se decide si toca.
import { promises as fs } from 'fs';
import path from 'path';
import type { Product } from './types';
import { listProducts, listCategories, shownInShop } from './store';
import { describirPrenda, iaConfigurada } from './ia';
import { estadoRedes, leerAuto, guardarAuto, publicar, todasPublicaciones, type AutoCfg, type ResultadoRed } from './redes';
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

const conStock = (p: Product) => (p.variants?.length ? p.variants.some((v) => v.stock > 0) : p.stock > 0);

/** Prendas que se pueden publicar: se ven en la tienda, tienen stock y foto, y no están excluidas. */
export async function candidatas(cfg?: AutoCfg): Promise<Product[]> {
  const c = cfg || (await leerAuto());
  const fuera = new Set(c.excluidos || []);
  return (await listProducts()).filter((p) => shownInShop(p) && conStock(p) && fotosDe(p).length > 0 && !fuera.has(p.id));
}

/**
 * Qué prenda toca: la elegida a mano; si no, la novedad más reciente que nunca se ha publicado;
 * si ya se publicaron todas, la que lleva más tiempo sin salir.
 */
export async function siguientePrenda(cfg?: AutoCfg): Promise<Product | null> {
  const c = cfg || (await leerAuto());
  const lista = await candidatas(c);
  if (!lista.length) return null;
  const fijada = c.siguiente && lista.find((p) => p.id === c.siguiente);
  if (fijada) return fijada;
  const ultima = new Map<string, string>();
  for (const x of await todasPublicaciones()) if (x.ok && (!ultima.has(x.productId) || x.at > ultima.get(x.productId)!)) ultima.set(x.productId, x.at);
  const nunca = lista.filter((p) => !ultima.has(p.id)).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  if (nunca.length) return nunca[0];
  return lista.sort((a, b) => ultima.get(a.id)!.localeCompare(ultima.get(b.id)!))[0];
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

export type ResultadoAuto = { ok: boolean; error?: string; prenda?: { id: string; name: string }; resultados?: ResultadoRed[]; ia?: boolean };

/** Publica ya la siguiente prenda en las redes elegidas y conectadas. */
export async function publicarSiguiente(): Promise<ResultadoAuto> {
  const cfg = await leerAuto();
  const e = await estadoRedes();
  const redes = cfg.redes.filter((r) => (r === 'instagram' ? e.instagram && !e.instagram.caducada : e.tiktok && !e.tiktok.caducada));
  if (!redes.length) return { ok: false, error: 'No hay ninguna de las redes elegidas conectada (Panel → Redes).' };
  const p = await siguientePrenda(cfg);
  if (!p) return { ok: false, error: 'No hay ninguna prenda para publicar (necesitan foto, precio y stock).' };
  const { texto, ia } = await textoPara(p);
  const resultados = await publicar({ id: p.id, name: p.name }, fotosDe(p), texto, redes, { auto: true });
  const ok = resultados.some((r) => r.ok);
  if (ok && cfg.siguiente === p.id) await guardarAuto({ siguiente: undefined });
  return { ok, prenda: { id: p.id, name: p.name }, resultados, ia, error: ok ? undefined : resultados.map((r) => `${r.red}: ${r.error}`).join(' · ') };
}

async function avisar(r: ResultadoAuto, ultimoIntento: boolean) {
  if (!mailConfigured() || !shopEmail()) return;
  const base = siteUrl();
  const lineas = (r.resultados || []).map((x) => `${x.red === 'instagram' ? 'Instagram' : 'TikTok'}: ${x.ok ? (x.red === 'tiktok' ? 'borrador listo en la app de TikTok (ábrela y pulsa Publicar)' : `publicado ${x.url || ''}`) : `no se pudo (${x.error})`}`);
  const ok = r.ok;
  if (!ok && !ultimoIntento) return;   // solo se avisa del fallo cuando ya no quedan reintentos
  const titulo = ok ? `📸 Publicado hoy: ${r.prenda?.name}` : '⚠️ Hoy no se ha podido publicar en redes';
  const cuerpo = ok ? lineas : [r.error || 'Error desconocido', ...lineas];
  await sendMail({
    to: shopEmail(),
    subject: `${titulo} · EUREKA`,
    text: `${titulo}\n\n${cuerpo.join('\n')}\n\nPublicación automática diaria. Cambiar hora, días o la próxima prenda: ${base}/admin/redes`,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#2A2018"><h2 style="font-weight:normal">${titulo.replace(/</g, '&lt;')}</h2><ul style="line-height:1.6">${cuerpo.map((l) => `<li>${l.replace(/</g, '&lt;').replace(/(https:\/\/\S+)/g, '<a href="$1">ver</a>')}</li>`).join('')}</ul><p style="font-size:13px;color:#8C7E6A">Publicación automática diaria. <a href="${base}/admin/redes">Cambiar hora, días o la próxima prenda</a>.</p></div>`,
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
  const cfg = await leerAuto();
  if (!cfg.activo) return null;
  const { fecha, dia, hora } = ahoraMadrid();
  if (!cfg.dias.includes(dia) || hora < cfg.hora || hora > 22 || cfg.ultimoDia === fecha) return null;
  const fallos = cfg.fallosDia === fecha ? cfg.fallos || 0 : 0;
  if (fallos >= 3) return null;
  return conCerrojoRedes(async () => {
    const r = await publicarSiguiente();
    if (r.ok) await guardarAuto({ ultimoDia: fecha, fallosDia: undefined, fallos: 0 });
    else await guardarAuto({ fallosDia: fecha, fallos: fallos + 1 });
    await avisar(r, r.ok || fallos + 1 >= 3);
    console.log(`[redes] Publicación automática ${r.ok ? 'hecha' : 'fallida'}: ${r.prenda?.name || ''} ${r.error || ''}`);
    return r;
  });
}
