// Botón «Terminar mi compra» del email de recordatorio: reabre el pago con las mismas prendas.
import { NextResponse } from 'next/server';
import { getOrder } from '@/lib/store';
import { firmaValida, senal } from '@/lib/connect';
import { siteUrl } from '@/lib/seo';
import { checkout } from '@/app/(shop)/cesta/actions';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const base = siteUrl();
  const t = new URL(req.url).searchParams.get('t') || '';
  const volver = (msg: string) => NextResponse.redirect(`${base}/cesta?aviso=${encodeURIComponent(msg)}`, 303);
  if (!/^[\w-]{4,64}$/.test(params.id) || !firmaValida(params.id, t)) return volver('Ese enlace no es válido. Vuelve a añadir las prendas a la cesta.');
  const o = await getOrder(params.id);
  if (!o) return volver('No encontramos ese pedido. Vuelve a añadir las prendas a la cesta.');
  if (o.paidAt) return NextResponse.redirect(`${base}/seguimiento?ref=${encodeURIComponent(o.ref)}`, 303);
  const r = await checkout({
    items: o.items.map((i) => ({ productId: i.productId, qty: i.qty, size: i.size, color: i.color })),
    name: o.customerName, email: o.customerEmail, delivery: o.delivery === 'recogida' ? 'recogida' : 'envio',
  });
  await senal('recordatorio_abierto', 1, o.ref);
  if (r.url) return NextResponse.redirect(r.url, 303);
  if (r.ok && r.ref) return NextResponse.redirect(`${base}/seguimiento`, 303);   // web sin pago online (solo pruebas)
  return volver(r.error || 'No se ha podido abrir el pago. Inténtalo desde la cesta.');
}
