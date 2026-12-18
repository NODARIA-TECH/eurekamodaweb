// EUREKA ↔ Nodaria Connect IA
// - Señales: la web avisa a Connect IA de lo que pasa (pedido pagado, pago a medias, error al pagar, visitas del día,
//   avisos de salud). Solo se manda el nombre del evento, un número y una etiqueta corta: nunca datos de clientas.
// - Salud de la tienda: avisos antes de que cuesten ventas (prendas sin precio o sin foto, código del Club inactivo…).
// - Recuperar pagos a medias: un email amable con un botón que reabre el pago con las mismas prendas.
// .env: CONNECT_IA_SENAL_URL (la URL de la fuente de señales, con su token), CONNECT_IA_KEY (clave que usan
//       el n8n y Connect IA para llamar a /api/connect/*).
import { promises as fs } from 'fs';
import path from 'path';
import { createHmac, timingSafeEqual } from 'crypto';
import Stripe from 'stripe';
import type { Order } from './types';
import { listOrders, listProducts } from './store';
import { welcomeCode } from './newsletter';
import { mailConfigured } from './mailer';
import { fsConfigurado, pausaFs } from './facturascripts';
import { resumen } from './stats';

/* ---------------- Señales ---------------- */
export async function senal(event: string, value?: number, label?: string) {
  const url = process.env.CONNECT_IA_SENAL_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ event, ...(value != null ? { value: Math.round(value * 100) / 100 } : {}), ...(label ? { label: label.slice(0, 80) } : {}) }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {}
}

/* ---------------- Acceso de Connect IA / n8n ---------------- */
export function connectAutorizado(req: Request) {
  const clave = process.env.CONNECT_IA_KEY || '';
  const dada = req.headers.get('x-connect-key') || '';
  if (!clave || dada.length !== clave.length) return false;
  return timingSafeEqual(new Uint8Array(Buffer.from(dada)), new Uint8Array(Buffer.from(clave)));
}

/* ---------------- Pagos a medias ---------------- */
const PAGADO = new Set(['pagado', 'preparando', 'enviado', 'entregado']);
// Fueron a la página de pago de Stripe y no pagaron (la sesión caduca a las 2 h y el pedido pasa a «cancelado»).
export const esAMedias = (o: Order) => !!o.stripeSessionId && !o.paidAt && (o.status === 'pendiente' || o.status === 'cancelado') && Date.now() - new Date(o.createdAt).getTime() > 3600e3;

export function pagosAMedias(pedidos: Order[], desde: number) {
  const pagados = pedidos.filter((o) => PAGADO.has(o.status) && o.customerEmail);
  return pedidos.filter((o) => new Date(o.createdAt).getTime() >= desde && esAMedias(o)).map((o) => {
    const t = new Date(o.createdAt).getTime();
    // ¿Acabó comprando? (un pedido pagado con el mismo email en los 7 días siguientes)
    const compro = !!o.customerEmail && pagados.some((p) => p.customerEmail!.toLowerCase() === o.customerEmail!.toLowerCase() && new Date(p.createdAt).getTime() > t && new Date(p.createdAt).getTime() - t < 7 * 864e5);
    return { o, compro };
  });
}

const firma = (id: string) => createHmac('sha256', process.env.EUREKA_SESSION_SECRET || process.env.CONNECT_IA_KEY || 'eureka').update('recuperar:' + id).digest('base64url').slice(0, 24);
export const enlaceRecuperar = (base: string, id: string) => `${base}/recuperar/${id}?t=${firma(id)}`;
export const firmaValida = (id: string, t: string) => t.length === 24 && timingSafeEqual(new Uint8Array(Buffer.from(t)), new Uint8Array(Buffer.from(firma(id))));

/* ---------------- Salud de la tienda ---------------- */
export type Aviso = { nivel: 'critico' | 'alto' | 'medio'; texto: string; arreglo: string };

let cacheCodigo: { at: number; ok: boolean | null } | null = null;
async function codigoActivo(): Promise<boolean | null> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (cacheCodigo && Date.now() - cacheCodigo.at < 30 * 60e3) return cacheCodigo.ok;
  try {
    const l = await new Stripe(key).promotionCodes.list({ code: welcomeCode(), active: true, limit: 1 });
    cacheCodigo = { at: Date.now(), ok: l.data.length > 0 };
  } catch { cacheCodigo = { at: Date.now(), ok: null }; }
  return cacheCodigo.ok;
}

export async function avisosTienda(): Promise<Aviso[]> {
  const out: Aviso[] = [];
  const prods = (await listProducts()).filter((p) => !p.hidden);
  const sinPrecio = prods.filter((p) => !p.price || p.price <= 0);
  const sinFoto = prods.filter((p) => !p.image || /sin-foto/.test(p.image) || /^\d+$/.test(p.image));
  const codigo = await codigoActivo();
  if (codigo === false) out.push({ nivel: 'critico', texto: `El código del Club (${welcomeCode()}) no funciona en Stripe: quien se suscribe no puede usar su descuento.`, arreglo: 'Stripe → Productos → Cupones: crear el código de promoción de nuevo, sin límite de usos.' });
  if (!mailConfigured()) out.push({ nivel: 'critico', texto: 'La web no puede enviar emails (confirmaciones de pedido, Club, recordatorios).', arreglo: 'Revisar la configuración del correo en el .env del servidor.' });
  if (sinPrecio.length) out.push({ nivel: 'alto', texto: `${sinPrecio.length} prendas visibles no tienen precio y no se pueden comprar.`, arreglo: 'Panel → Productos: ponerles precio (o dejarlas ocultas).' });
  if (sinFoto.length) out.push({ nivel: 'medio', texto: `${sinFoto.length} prendas visibles no tienen foto.`, arreglo: 'Panel → 📷 Fotos (móvil): subirles foto.' });
  const r = await resumen(1);
  if (r.errores.length >= 3) out.push({ nivel: 'alto', texto: `Hoy ha habido ${r.errores.length} errores al intentar pagar (el último: «${r.errores[0].msg}»).`, arreglo: 'Panel → Estadísticas → Errores al intentar pagar.' });
  if (!fsConfigurado()) out.push({ nivel: 'medio', texto: 'La web no está conectada con FacturaScripts (el stock y las prendas nuevas no se pasan al TPV).', arreglo: 'Poner FS_API_TOKEN en el .env.' });
  else if (pausaFs()) out.push({ nivel: 'alto', texto: 'FacturaScripts está rechazando a la web ahora mismo.', arreglo: pausaFs()!.motivo });
  return out;
}

/* ---------------- Tarea periódica (la lanza el n8n de EUREKA cada 20 min) ---------------- */
const ESTADO = path.join(process.cwd(), 'data', 'connect.json');
async function leerEstado(): Promise<{ ultimoDiario?: string }> { try { return JSON.parse(await fs.readFile(ESTADO, 'utf8')); } catch { return {}; } }
async function guardarEstado(e: object) { await fs.mkdir(path.dirname(ESTADO), { recursive: true }); await fs.writeFile(ESTADO, JSON.stringify(e)); }

export async function tarea(base: string, enviarRecuperacion: (base: string, o: Order) => Promise<boolean>) {
  const pedidos = await listOrders();
  const out = { recordatorios: 0, aMedias: 0, diario: false, avisos: 0 };
  // 0) Mantener viva la conexión con Instagram (token de 60 días; se renueva como mucho una vez por semana)
  await import('./redes').then((r) => r.renovarInstagram()).catch(() => {});
  // 1) Recordatorio a quien se quedó a medias: una sola vez, entre 1 h y 48 h después, si no ha comprado después.
  for (const { o, compro } of pagosAMedias(pedidos, Date.now() - 48 * 3600e3)) {
    if (o.emails?.recuperacion || compro || !o.customerEmail) continue;
    out.aMedias++;
    if (await enviarRecuperacion(base, o)) { out.recordatorios++; await senal('pago_a_medias', o.total / 100, `${o.ref} · recordatorio enviado`); }
  }
  // 2) Una vez al día (a partir de las 9:00): visitas de ayer y avisos de salud
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
  const hora = Number(new Date().toLocaleString('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hour12: false }));
  const est = await leerEstado();
  if (est.ultimoDiario !== hoy && hora >= 9) {
    const r = await resumen(2);
    const ayer = r.dias[r.dias.length - 2];
    if (ayer) await senal('visitas', ayer.visitantes, `${ayer.dia}`);
    const avisos = await avisosTienda();
    for (const a of avisos.filter((x) => x.nivel !== 'medio')) await senal('aviso', a.nivel === 'critico' ? 3 : 2, a.texto);
    out.avisos = avisos.length; out.diario = true;
    await guardarEstado({ ...est, ultimoDiario: hoy });
  }
  return out;
}
