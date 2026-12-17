// Bandeja del chat: Mónica lee y contesta, desde el panel de EUREKA, las conversaciones del asistente de la web
// (Agente Connect de Nodaria Connect IA). La clave de bandeja solo da acceso a las conversaciones de EUREKA.
// .env: CONNECT_IA_BANDEJA_TOKEN (inb_…, se crea en Connect IA → Agente Connect → EUREKA → «Bandeja en la web
//       de la tienda») y, si hiciera falta, CONNECT_IA_URL (por defecto https://connect.nodariatech.es).
import { createHash, createHmac, timingSafeEqual } from 'crypto';

export type Estado = 'open' | 'handoff' | 'resolved';
export interface Charla {
  id: string;
  status: Estado;
  messages: number;
  page: string | null;
  started_at: string;
  last_at: string;
  first_question: string | null;
  last_visitor?: string | null;
  last_message: { role: Rol; content: string; at: string } | null;
  needs_reply?: boolean;
}
export type Rol = 'visitor' | 'agent' | 'system' | 'owner';
export interface Mensaje { id: string; role: Rol; content: string; at: string }

const token = () => (process.env.CONNECT_IA_BANDEJA_TOKEN || '').trim();
const base = () => (process.env.CONNECT_IA_URL || 'https://connect.nodariatech.es').replace(/\/+$/, '');
export const bandejaConfigurada = () => /^inb_[\w-]{20,60}$/.test(token());

type R<T> = { ok: true; data: T } | { ok: false; error: string };
async function llamar<T>(method: 'GET' | 'POST', ruta: string, body?: unknown, ms = 8000): Promise<R<T>> {
  if (!bandejaConfigurada()) return { ok: false, error: 'Falta la clave de bandeja (CONNECT_IA_BANDEJA_TOKEN) en el .env de la web.' };
  try {
    const r = await fetch(base() + ruta, {
      method,
      headers: { authorization: `Bearer ${token()}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(ms),
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) return { ok: false, error: 'Connect IA no acepta la clave de bandeja: créala de nuevo en Connect IA y cámbiala en el .env.' };
    if (r.status === 404 && ruta.startsWith('/v1/inbox') && ruta !== '/v1/inbox' && !String(ruta).includes('?')) return { ok: false, error: 'Esa conversación ya no existe (se borran solas pasado el tiempo de guardado).' };
    if (r.status === 404) return { ok: false, error: 'Connect IA todavía no tiene la bandeja: hay que actualizarlo (rama «bandeja-tienda»).' };
    if (!r.ok) return { ok: false, error: data?.error || `Connect IA respondió ${r.status}` };
    return { ok: true, data: data as T };
  } catch (e: any) {
    return { ok: false, error: e?.name === 'TimeoutError' ? 'Connect IA no responde ahora mismo.' : `No se pudo conectar con Connect IA (${e?.message || e}).` };
  }
}

export const listarCharlas = (estado: 'all' | Estado = 'all') =>
  llamar<{ waiting: number; conversations: Charla[] }>('GET', `/v1/inbox?status=${estado}`);
export const leerCharla = (id: string) => llamar<{ status: Estado; messages: Mensaje[] }>('GET', `/v1/inbox/${encodeURIComponent(id)}`);
export const responderCharla = (id: string, text: string) => llamar<{ id: string }>('POST', `/v1/inbox/${encodeURIComponent(id)}/reply`, { text });
export const cerrarCharla = (id: string) => llamar<{ ok: true }>('POST', `/v1/inbox/${encodeURIComponent(id)}/resolve`, {});

/** Cuántas clientas esperan a una persona (para el globo del menú). Cacheado 15 s y con poco tiempo de espera. */
let cache: { n: number; t: number } | null = null;
export async function esperando(): Promise<number> {
  if (!bandejaConfigurada()) return 0;
  if (cache && Date.now() - cache.t < 15_000) return cache.n;
  const r = await llamar<{ waiting: number }>('GET', '/v1/inbox?status=handoff', undefined, 2500);
  cache = { n: r.ok ? r.data.waiting : cache?.n ?? 0, t: Date.now() };
  return cache.n;
}
export const olvidarEsperando = () => { cache = null; };

/** Los avisos de Connect IA llegan firmados con HMAC-SHA256 cuya clave es la huella sha256 de la clave de bandeja. */
export function avisoValido(cuerpo: string, firma: string | null): boolean {
  if (!bandejaConfigurada() || !firma || !/^[0-9a-f]{64}$/.test(firma)) return false;
  const huella = createHash('sha256').update(token()).digest('hex');
  const esperada = createHmac('sha256', huella).update(cuerpo).digest('hex');
  return timingSafeEqual(new Uint8Array(Buffer.from(esperada, 'hex')), new Uint8Array(Buffer.from(firma, 'hex')));
}

/** Email o teléfono que la clienta haya escrito en el chat, para poder contestarle por otra vía si se fue. */
export function contactos(textos: string[]): { emails: string[]; telefonos: string[] } {
  const t = textos.join(' \n ');
  const emails = Array.from(new Set(t.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [])).slice(0, 3);
  const telefonos = Array.from(new Set((t.match(/(?:\+?34[\s.-]?)?[6789](?:[\s.-]?\d){8}\b/g) ?? []).map((x) => x.replace(/\D/g, '').replace(/^34(?=\d{9}$)/, '')))).slice(0, 3);
  return { emails, telefonos };
}
