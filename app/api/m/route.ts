// Recibe las visitas y acciones de la tienda (lo manda components/Medidor.tsx). Sin cookies.
import { cookies, headers } from 'next/headers';
import { ADMIN_COOKIE } from '@/lib/admin-auth';
import { registrar, visitante, fuente, type Evento } from '@/lib/stats';
import { idDeRuta } from '@/lib/data';
import { senal } from '@/lib/connect';

export const dynamic = 'force-dynamic';
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|uptime|curl|wget|python|node-fetch/i;
const TIPOS = new Set(['vista', 'cesta', 'pagar', 'error']);

export async function POST(req: Request) {
  const h = headers();
  const ua = h.get('user-agent') || '';
  if (!ua || BOT.test(ua)) return new Response(null, { status: 204 });
  if (cookies().get(ADMIN_COOKIE)?.value) return new Response(null, { status: 204 });   // Mónica mirando su tienda no cuenta
  let b: any = {};
  try { b = JSON.parse(await req.text()); } catch { return new Response(null, { status: 204 }); }
  if (!TIPOS.has(b?.t)) return new Response(null, { status: 204 });
  const ip = (h.get('cf-connecting-ip') || h.get('x-forwarded-for') || '').split(',')[0].trim();
  const p = typeof b.p === 'string' ? b.p.slice(0, 200) : undefined;
  let t: Evento['t'] = b.t;
  let id: string | undefined = typeof b.id === 'string' ? b.id.slice(0, 40) : undefined;
  if (t === 'vista' && p?.startsWith('/producto/')) { t = 'producto'; id = idDeRuta(p.split('/')[2] || ''); }
  const src = b.first ? fuente(String(b.ref || ''), String(b.utm || ''), h.get('host') || '') || undefined : undefined;
  if (t === 'error' && typeof b.msg === 'string') senal('error_pago', 1, b.msg).catch(() => {});
  await registrar({ v: visitante(ip, ua), t, p, id, src, msg: t === 'error' && typeof b.msg === 'string' ? b.msg.slice(0, 160) : undefined, m: /Mobi|Android|iPhone/i.test(ua) || undefined }).catch(() => {});
  return new Response(null, { status: 204 });
}
