// Estadísticas propias de la tienda (sin cookies ni servicios externos): visitas, de dónde vienen,
// qué prendas miran, quién añade a la cesta, quién va a pagar, errores al pagar… y los pedidos pagados.
// Cada visitante se cuenta con un identificador anónimo que cambia cada día (huella de IP + navegador
// cifrada con una sal diaria): no se guarda la IP ni nada que identifique a la persona.
import { promises as fs } from 'fs';
import path from 'path';
import { createHash } from 'crypto';

const DIR = path.join(process.cwd(), 'data', 'stats');
export type Evento = { at: string; v: string; t: 'vista' | 'producto' | 'cesta' | 'pagar' | 'error'; p?: string; id?: string; src?: string; msg?: string; m?: boolean };

const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
export function visitante(ip: string, ua: string) {
  const sal = createHash('sha256').update((process.env.EUREKA_SESSION_SECRET || 'eureka') + hoy()).digest('hex');
  return createHash('sha256').update(sal + ip + ua).digest('hex').slice(0, 16);
}

export function fuente(ref: string, utm: string, host: string): string {
  const u = (utm || '').toLowerCase();
  if (u) {
    if (u.includes('insta') || u === 'ig') return 'Instagram';
    if (u.includes('tiktok') || u === 'tt') return 'TikTok';
    if (u.includes('face') || u === 'fb') return 'Facebook';
    if (u.includes('whats') || u === 'wa') return 'WhatsApp';
    if (u.includes('qr') || u.includes('tienda')) return 'QR de la tienda';
    if (u.includes('google')) return 'Google';
    if (u.includes('mail') || u.includes('boletin')) return 'Email';
    return u.slice(0, 30);
  }
  if (!ref) return 'Directo (escriben la web o vienen de WhatsApp)';
  let h = '';
  try { h = new URL(ref).hostname.replace(/^www\./, ''); } catch { return 'Otros'; }
  if (host && h === host.replace(/^www\./, '')) return '';
  if (/instagram\./.test(h)) return 'Instagram';
  if (/facebook\.|fb\.|messenger\./.test(h)) return 'Facebook';
  if (/tiktok\./.test(h)) return 'TikTok';
  if (/whatsapp\.|wa\.me/.test(h)) return 'WhatsApp';
  if (/google\./.test(h)) return 'Google';
  if (/bing\.|duckduckgo\.|yahoo\.|ecosia\./.test(h)) return 'Otros buscadores';
  return h.slice(0, 40);
}

export async function registrar(e: Omit<Evento, 'at'>) {
  const at = new Date().toISOString();
  await fs.mkdir(DIR, { recursive: true });
  await fs.appendFile(path.join(DIR, at.slice(0, 7) + '.jsonl'), JSON.stringify({ at, ...e }) + '\n');
}

async function leerDesde(desde: Date): Promise<Evento[]> {
  const out: Evento[] = [];
  const meses = new Set<string>();
  for (let d = new Date(desde); d <= new Date(); d.setMonth(d.getMonth() + 1, 1)) meses.add(d.toISOString().slice(0, 7));
  meses.add(new Date().toISOString().slice(0, 7));
  for (const m of Array.from(meses)) {
    let txt = '';
    try { txt = await fs.readFile(path.join(DIR, m + '.jsonl'), 'utf8'); } catch { continue; }
    for (const l of txt.split('\n')) {
      if (!l) continue;
      try { const e = JSON.parse(l) as Evento; if (new Date(e.at) >= desde) out.push(e); } catch {}
    }
  }
  return out;
}

const diaMadrid = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });

export async function resumen(dias: number) {
  const desde = new Date(Date.now() - dias * 864e5);
  const evs = await leerDesde(desde);
  // Visitante = id anónimo + día
  const clave = (e: Evento) => e.v + '|' + diaMadrid(e.at);
  const fuenteDe = new Map<string, string>(), visitantes = new Set<string>();
  const porDia = new Map<string, { vis: Set<string>; vistas: number }>();
  const conProducto = new Set<string>(), conCesta = new Set<string>(), conPagar = new Set<string>();
  const productos = new Map<string, Set<string>>(), errores: { at: string; msg: string }[] = [];
  let moviles = 0; const movilVis = new Set<string>();
  for (const e of evs) {
    const k = clave(e), d = diaMadrid(e.at);
    visitantes.add(k);
    if (e.src && !fuenteDe.has(k)) fuenteDe.set(k, e.src);
    if (e.m && !movilVis.has(k)) { movilVis.add(k); moviles++; }
    const pd = porDia.get(d) || { vis: new Set(), vistas: 0 }; pd.vis.add(k); if (e.t === 'vista' || e.t === 'producto') pd.vistas++; porDia.set(d, pd);
    if (e.t === 'producto') { conProducto.add(k); if (e.id) { const s = productos.get(e.id) || new Set(); s.add(k); productos.set(e.id, s); } }
    if (e.t === 'cesta') conCesta.add(k);
    if (e.t === 'pagar') conPagar.add(k);
    if (e.t === 'error' && e.msg) errores.push({ at: e.at, msg: e.msg });
  }
  const fuentes = new Map<string, number>();
  for (const k of Array.from(visitantes)) { const f = fuenteDe.get(k) || 'Directo (escriben la web o vienen de WhatsApp)'; fuentes.set(f, (fuentes.get(f) || 0) + 1); }
  const diasLista: { dia: string; visitantes: number; vistas: number }[] = [];
  for (let i = dias - 1; i >= 0; i--) {
    const d = diaMadrid(new Date(Date.now() - i * 864e5).toISOString());
    const pd = porDia.get(d);
    diasLista.push({ dia: d, visitantes: pd?.vis.size || 0, vistas: pd?.vistas || 0 });
  }
  return {
    visitantes: visitantes.size,
    moviles,
    vistas: evs.filter((e) => e.t === 'vista' || e.t === 'producto').length,
    embudo: { visitas: visitantes.size, producto: conProducto.size, cesta: conCesta.size, pagar: conPagar.size },
    fuentes: Array.from(fuentes, ([nombre, n]) => ({ nombre, n })).sort((a, b) => b.n - a.n),
    productos: Array.from(productos, ([id, s]) => ({ id, n: s.size })).sort((a, b) => b.n - a.n).slice(0, 15),
    dias: diasLista,
    errores: errores.slice(-30).reverse(),
    hayDatos: evs.length > 0,
  };
}
