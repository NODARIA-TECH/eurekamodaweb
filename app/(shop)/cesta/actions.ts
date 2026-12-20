'use server';
import { revalidatePath } from 'next/cache';
import { baseUrl } from '@/lib/base-url';
import Stripe from 'stripe';
import { createOrder, createPendingOrder, setOrderStripeSession, listOrders } from '@/lib/store';
import { costeEnvio, RECOGIDA, type Entrega } from '@/lib/envio';
import { sendReservationEmails } from '@/lib/order-emails';
import { senal } from '@/lib/connect';

type Payload = {
  items: { productId: string; qty: number; size?: string; color?: string }[];
  name?: string;
  email?: string;
  code?: string; // código de descuento (promotion code de Stripe)
  delivery?: Entrega; // envío a domicilio o recogida en tienda
  pago?: 'tarjeta' | 'tienda'; // «tienda» = reservar y pagar al recoger (solo con recogida)
  phone?: string;     // obligatorio al reservar
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Móvil o fijo español: 9 cifras (admite +34 / 0034 y espacios)
const telefono = (t?: string) => { const d = String(t || '').replace(/[\s.()-]/g, '').replace(/^(\+|00)34/, ''); return /^[6789]\d{8}$/.test(d) ? d : null; };

// Checkout. Si hay STRIPE_SECRET_KEY configurada, crea una sesión de Stripe Checkout
// y devuelve la URL para redirigir. Si no, cae al flujo antiguo (pedido directo sin pago).
export async function checkout(payload: Payload): Promise<{ ok: boolean; url?: string; ref?: string; error?: string; reserva?: boolean }> {
  const key = process.env.STRIPE_SECRET_KEY;
  const delivery: Entrega = payload.delivery === 'recogida' ? 'recogida' : 'envio';
  const recogida = delivery === 'recogida';

  // --- Reservar y pagar en la tienda (solo recogida) ---
  if (payload.pago === 'tienda') {
    if (!recogida) return { ok: false, error: 'Pagar en la tienda solo es posible con recogida en tienda.' };
    const name = String(payload.name || '').trim().slice(0, 80);
    const email = String(payload.email || '').trim().toLowerCase().slice(0, 120);
    const phone = telefono(payload.phone);
    if (name.length < 2) return { ok: false, error: 'Escribe tu nombre para la reserva.' };
    if (!EMAIL.test(email)) return { ok: false, error: 'Escribe un email válido: ahí te llega la confirmación de la reserva.' };
    if (!phone) return { ok: false, error: 'Escribe un teléfono (9 cifras) por si la tienda necesita avisarte.' };
    // Para que nadie bloquee prendas sin intención de venir: como mucho 2 reservas abiertas por email o teléfono
    const abiertas = (await listOrders()).filter((o) => o.pagoTienda && o.status === 'pendiente' && (o.customerEmail?.toLowerCase() === email || o.phone === phone)).length;
    if (abiertas >= 2) return { ok: false, error: 'Ya tienes 2 reservas pendientes de recoger. Recógelas o escríbenos por WhatsApp y te ayudamos.' };
    const res = await createOrder({ items: payload.items, customerName: name, customerEmail: email, delivery, phone, pagoTienda: true });
    if (!res.ok) return { ok: false, error: res.error };
    const o = res.order!;
    await sendReservationEmails(baseUrl(), o);
    await senal('reserva', o.total / 100, `${o.ref} · recoger y pagar en tienda`).catch(() => {});
    revalidatePath('/tienda');
    revalidatePath('/');
    return { ok: true, ref: o.ref, reserva: true };
  }

  // --- Fallback sin Stripe: comportamiento anterior ---
  if (!key) {
    const res = await createOrder({ items: payload.items, customerName: payload.name, customerEmail: payload.email, delivery });
    if (!res.ok) return { ok: false, error: res.error };
    revalidatePath('/tienda');
    revalidatePath('/');
    return { ok: true, ref: res.order!.ref };
  }

  // --- Flujo con Stripe ---
  const stripe = new Stripe(key);

  // Si hay código de descuento, lo validamos ANTES de crear el pedido (y lo resolvemos a su promotion_code).
  let discounts: Stripe.Checkout.SessionCreateParams.Discount[] | undefined;
  const code = (payload.code || '').trim();
  if (code) {
    try {
      const list = await stripe.promotionCodes.list({ code, active: true, limit: 1 });
      const pc = list.data[0];
      if (!pc) return { ok: false, error: 'El código de descuento no es válido o ha caducado.' };
      discounts = [{ promotion_code: pc.id }];
    } catch (e) {
      console.error('[stripe] promotionCodes.list falló:', (e as any)?.message || e);
      return { ok: false, error: 'No se pudo validar el código de descuento.' };
    }
  }

  const res = await createPendingOrder({ items: payload.items, customerName: payload.name, customerEmail: payload.email, delivery });
  if (!res.ok) return { ok: false, error: res.error };
  const order = res.order!;

  const envio = costeEnvio(order.total, delivery); // gratis desde 50 € y siempre en la recogida en tienda

  // URL base para las vueltas de Stripe. Prioriza EUREKA_BASE_URL (p.ej. https://eurekamoda.com);
  // si no, la deduce de la petición (host + protocolo reenviado por Nginx/Cloudflare).
  const base = baseUrl();

  const line_items: Stripe.Checkout.SessionCreateParams.LineItem[] = order.items.map((it) => ({
    price_data: {
      currency: 'eur',
      product_data: { name: it.name + (it.size || it.color ? ` (${[it.size && `Talla ${it.size}`, it.color && `Color ${it.color}`].filter(Boolean).join(', ')})` : '') },
      unit_amount: it.price, // céntimos
    },
    quantity: it.qty,
  }));
  if (envio > 0) {
    line_items.push({
      price_data: { currency: 'eur', product_data: { name: 'Envío' }, unit_amount: envio },
      quantity: 1,
    });
  }

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items,
      // Si el cliente metió un código válido en la cesta, lo aplicamos ya; si no, dejamos
      // que pueda introducirlo en la página de Stripe.
      ...(discounts ? { discounts } : { allow_promotion_codes: true }),
      customer_email: payload.email || undefined,
      // Dirección de envío (solo si se envía a casa) y teléfono (siempre, para avisar o llamar)
      ...(recogida ? {} : { shipping_address_collection: { allowed_countries: ['ES'] as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[] } }),
      phone_number_collection: { enabled: true },
      locale: 'es',
      // La sesión caduca a las 2 h: si no se paga, el pedido pendiente se cancela (webhook)
      expires_at: Math.floor(Date.now() / 1000) + 2 * 60 * 60,
      metadata: { orderId: order.id, ref: order.ref, entrega: delivery },
      ...(recogida ? { custom_text: { submit: { message: `Recogida en tienda: ${RECOGIDA.direccion}. Te avisaremos por email cuando esté listo.` } } } : {}),
      success_url: `${base}/cesta/gracias?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/cesta`,
    });
    await setOrderStripeSession(order.id, session.id);
    return { ok: true, url: session.url || undefined };
  } catch (e) {
    console.error('[stripe] checkout.sessions.create falló:', (e as any)?.message || e);
    return { ok: false, error: 'No se pudo iniciar el pago. Inténtalo de nuevo.' };
  }
}
