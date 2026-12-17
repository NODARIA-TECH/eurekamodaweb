// Estado de un pedido para el Agente Connect: recibe { numero, email } y responde en texto.
import { listOrders } from '@/lib/store';
import { rateLimit, clientIp } from '@/lib/rate-limit';
import { STATUS_LABEL } from '@/lib/types';
import { siteUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';
const txt = (s: string, status = 200) => new Response(s, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

export async function POST(req: Request) {
  if (!rateLimit('connect-pedido:' + clientIp(), 20, 10 * 60e3).ok) return txt('Demasiadas consultas seguidas. Prueba en unos minutos.', 429);
  let b: any = {};
  try { b = await req.json(); } catch {}
  const numero = String(b?.numero || '').trim().toUpperCase().replace(/^#/, '');
  const email = String(b?.email || '').trim().toLowerCase();
  if (!numero || !email) return txt('Necesito el número de pedido y el email con el que se hizo.');
  const o = (await listOrders()).find((x) => x.ref.toUpperCase() === numero && (x.customerEmail || '').toLowerCase() === email);
  if (!o || (!o.paidAt && o.status !== 'pagado')) return txt('No encuentro ningún pedido pagado con ese número y ese email. Revisa los datos del email de confirmación.');
  const partes = [`Pedido ${o.ref}: ${STATUS_LABEL[o.status]}.`, o.delivery === 'recogida' ? 'Es para recoger en la tienda (te avisamos por email cuando esté listo).' : 'Es con envío a domicilio.'];
  if (o.trackingUrl) partes.push(`Seguimiento del transportista: ${o.trackingUrl}`);
  partes.push(`Detalle: ${siteUrl()}/seguimiento`);
  return txt(partes.join(' '));
}
