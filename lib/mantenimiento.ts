// Mantenimiento de la web: Mónica ve y paga la cuota desde su panel (/admin/mantenimiento).
// El cobro lo hace Nodaria con SU cuenta de Stripe a través de Connect IA: no tiene nada que ver con el Stripe
// de la tienda (STRIPE_SECRET_KEY). Si Connect IA no responde, la web y el panel siguen funcionando igual.
// .env: CONNECT_MNT_TOKEN (mnt_…, se crea en Connect IA → Cobros → EUREKA → «Crear clave») y, si hiciera falta,
//       CONNECT_IA_URL (por defecto https://connect.nodariatech.es).

export type EstadoCuota = 'pending' | 'trial' | 'active' | 'past_due' | 'paused' | 'canceled';
export interface Pago { amount: number; currency: string; status: 'pending' | 'paid' | 'failed' | 'void'; at: string }
export interface Mantenimiento {
  plan: string;
  amount: number;
  currency: string;
  status: EstadoCuota;
  starts_on: string | null;
  next_charge_at: string | null;
  ends_at: string | null;
  payment_method: string | null;
  can_activate: boolean;
  test_mode: boolean;
  payments: Pago[];
}

const token = () => (process.env.CONNECT_MNT_TOKEN || '').trim();
const base = () => (process.env.CONNECT_IA_URL || 'https://connect.nodariatech.es').replace(/\/+$/, '');
export const mantenimientoConfigurado = () => /^mnt_[\w-]{20,60}$/.test(token());

type R<T> = { ok: true; data: T } | { ok: false; error: string };
async function llamar<T>(method: 'GET' | 'POST', ruta: string, ms: number): Promise<R<T>> {
  if (!mantenimientoConfigurado()) return { ok: false, error: 'El pago del mantenimiento aún no está activado en esta web.' };
  try {
    const r = await fetch(base() + '/v1/mantenimiento' + ruta, {
      method,
      headers: { authorization: `Bearer ${token()}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(ms),
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 404) {
      console.error(`[mantenimiento] Connect IA respondió ${r.status}: revisar CONNECT_MNT_TOKEN o actualizar Connect IA`);
      return { ok: false, error: 'No se puede consultar el mantenimiento. Avisa a Nodaria para que lo revise.' };
    }
    if (r.status === 429) return { ok: false, error: 'Demasiados intentos seguidos. Espera un minuto y vuelve a probar.' };
    if (r.status >= 500 || !r.ok) return { ok: false, error: r.status < 500 && data?.error ? String(data.error) : 'No responde ahora mismo. Inténtalo más tarde.' };
    return { ok: true, data: data as T };
  } catch (e: any) {
    console.error('[mantenimiento]', e?.message || e);
    return { ok: false, error: 'No responde ahora mismo. Inténtalo más tarde.' };
  }
}

export const verMantenimiento = () => llamar<Mantenimiento>('GET', '', 8000);

/** Dirección de la página de Stripe: para activar la cuota, o para cambiar tarjeta o cuenta y ver recibos. */
export async function abrirStripe(accion: 'activar' | 'portal'): Promise<R<{ url: string }>> {
  const r = await llamar<{ url: string }>('POST', '/' + accion, 25_000);
  if (!r.ok) return r;
  let url: URL | null = null;
  try { url = new URL(r.data.url); } catch {}
  // Solo se manda a la clienta a páginas de Stripe
  if (!url || url.protocol !== 'https:' || !/(^|\.)stripe\.com$/.test(url.hostname)) return { ok: false, error: 'No se ha podido abrir la página de pago. Avisa a Nodaria.' };
  return { ok: true, data: { url: url.toString() } };
}
