// Emails de pedidos: confirmación a la clienta, aviso a la tienda y "tu pedido va de camino".
// Mismo estilo que el email de bienvenida del Club. Nunca rompen el pedido si el correo falla.
import type { Order } from './types';
import { sendMail, mailConfigured } from './mailer';
import { noteOrderEmail } from './store';
import { TITULAR } from './legal';
import { esRecogida, esReserva, statusLabel, RECOGIDA, DIAS_RESERVA } from './envio';

const esc = (s: string) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const eur = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
const line = (i: Order['items'][number]) => `${i.qty} × ${i.name}${i.size || i.color ? ` (${[i.size && `talla ${i.size}`, i.color].filter(Boolean).join(', ')})` : ''}`;

function address(o: Order): string[] {
  const a = o.shipping;
  if (!a) return [];
  return [a.name, a.line1, a.line2, [a.postalCode, a.city].filter(Boolean).join(' '), a.state && a.state !== a.city ? a.state : '', a.country && a.country !== 'ES' ? a.country : '']
    .filter((x): x is string => !!x && !!x.trim());
}

function frame(base: string, title: string, intro: string, body: string) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#F4EEE3;font-family:Helvetica,Arial,sans-serif;color:#2A2018">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4EEE3;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFDF8;border-radius:18px;overflow:hidden;border:1px solid #E7DCC8">
<tr><td align="center" style="padding:30px 28px 6px"><img src="${esc(base)}/eureka-logo.png" width="150" alt="EUREKA" style="display:block;width:150px;max-width:55%;height:auto;border:0"></td></tr>
<tr><td style="padding:8px 32px 0" align="center">
<h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-weight:normal;font-size:27px;line-height:1.25;color:#2A2018">${esc(title)}</h1>
<p style="margin:12px 0 0;font-size:15px;line-height:1.6;color:#5B4E3F">${intro}</p>
</td></tr>
<tr><td style="padding:20px 32px 26px">${body}</td></tr>
<tr><td style="padding:18px 28px;background:#F7F1E6;border-top:1px solid #EFE5D4" align="center">
<p style="margin:0;font-size:12px;line-height:1.6;color:#8C7E6A">EUREKA · Moda de mujer · Écija<br><a href="${esc(base)}" style="color:#8C7650">eurekamoda.com</a> · ${esc(TITULAR.email)}</p>
</td></tr></table></td></tr></table></body></html>`;
}

function itemsTable(o: Order) {
  const rows = o.items.map((i) => `<tr><td style="padding:7px 0;border-bottom:1px solid #EFE5D4;font-size:14px;color:#2A2018">${esc(line(i))}</td><td align="right" style="padding:7px 0;border-bottom:1px solid #EFE5D4;font-size:14px;white-space:nowrap">${eur(i.price * i.qty)}</td></tr>`).join('');
  const extra: string[] = [];
  if (o.shippingCost != null || esRecogida(o)) extra.push(`<tr><td style="padding:6px 0;font-size:14px;color:#5B4E3F">${esRecogida(o) ? 'Recogida en tienda' : 'Envío'}</td><td align="right" style="font-size:14px">${o.shippingCost ? eur(o.shippingCost) : 'Gratis'}</td></tr>`);
  if (o.discount) extra.push(`<tr><td style="padding:6px 0;font-size:14px;color:#5B4E3F">Descuento</td><td align="right" style="font-size:14px">−${eur(o.discount)}</td></tr>`);
  const total = o.amountPaid ?? o.total;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}${extra.join('')}
<tr><td style="padding:10px 0 0;font-size:15px;font-weight:bold">Total</td><td align="right" style="padding:10px 0 0;font-size:15px;font-weight:bold">${eur(total)}</td></tr></table>`;
}

const box = (label: string, html: string) => `<div style="margin-top:18px;padding:14px 16px;background:#FBF6EC;border:1px solid #EFE5D4;border-radius:12px"><p style="margin:0 0 6px;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#8C7650">${label}</p><div style="font-size:14px;line-height:1.55;color:#2A2018">${html}</div></div>`;
const btn = (href: string, text: string) => `<p style="margin:22px 0 0;text-align:center"><a href="${esc(href)}" style="display:inline-block;background:#2A2018;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:bold;letter-spacing:1px;padding:13px 28px;border-radius:999px">${esc(text)}</a></p>`;
const track = (base: string, o: Order) => `${base}/seguimiento?ref=${encodeURIComponent(o.ref)}&email=${encodeURIComponent(o.customerEmail || '')}`;

const pickupBox = () => box('Recogida en tienda', `<b>${esc(RECOGIDA.direccion)}</b><br>${esc(RECOGIDA.nota)}`);

function confirmation(base: string, o: Order) {
  const rec = esRecogida(o);
  const dir = rec ? [] : address(o);
  const html = frame(base, '¡Gracias por tu compra!',
    rec ? `Hemos recibido tu pedido <b>${esc(o.ref)}</b> y ya lo estamos preparando. Te avisaremos por email cuando esté listo para recoger en la tienda.`
      : `Hemos recibido tu pedido <b>${esc(o.ref)}</b> y ya lo estamos preparando. Te avisaremos cuando salga hacia tu casa.`,
    itemsTable(o) + (rec ? pickupBox() : dir.length ? box('Envío a', dir.map(esc).join('<br>')) : '') + btn(track(base, o), 'Seguir mi pedido')
    + `<p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:#5B4E3F;text-align:center">¿Alguna duda? Responde a este correo o escríbenos a ${esc(TITULAR.email)}.</p>`);
  const text = `¡Gracias por tu compra!\n\nPedido ${o.ref}\n${o.items.map(line).join('\n')}\nTotal: ${eur(o.amountPaid ?? o.total)}\n${rec ? `\nRecogida en tienda: ${RECOGIDA.direccion}\n${RECOGIDA.nota}\n` : dir.length ? '\nEnvío a:\n' + dir.join('\n') + '\n' : ''}\nSigue tu pedido: ${track(base, o)}\n\nEUREKA · eurekamoda.com`;
  return { subject: `Pedido ${o.ref} confirmado · EUREKA`, html, text };
}

function trackingBox(o: Order) {
  if (!o.carrier && !o.trackingNumber) return '';
  const num = o.trackingNumber ? (o.trackingUrl ? `<a href="${esc(o.trackingUrl)}" style="color:#2A2018;font-weight:bold">${esc(o.trackingNumber)}</a>` : `<b>${esc(o.trackingNumber)}</b>`) : '';
  return box('Envío', [o.carrier ? esc(o.carrier) : '', num ? `Nº de seguimiento: ${num}` : ''].filter(Boolean).join('<br>'));
}
const trackingText = (o: Order) => [o.carrier, o.trackingNumber && `Nº de seguimiento: ${o.trackingNumber}`, o.trackingUrl].filter(Boolean).join('\n');

function readyForPickup(base: string, o: Order) {
  const pagar = esReserva(o) ? ` Lo pagas allí mismo al recogerlo (tarjeta o efectivo): <b>${eur(o.total)}</b>.` : '';
  const html = frame(base, 'Tu pedido está listo para recoger',
    `Tu pedido <b>${esc(o.ref)}</b> ya está preparado. Puedes pasar a recogerlo por la tienda cuando quieras, en horario de apertura.${pagar}`,
    itemsTable(o) + box('Dónde recogerlo', `<b>${esc(RECOGIDA.direccion)}</b><br>Di la referencia <b>${esc(o.ref)}</b> o tu nombre al llegar.`) + btn(track(base, o), 'Ver mi pedido'));
  const text = `Tu pedido ${o.ref} está listo para recoger.${esReserva(o) ? ` Lo pagas al recogerlo: ${eur(o.total)}.` : ''}\n\n${o.items.map(line).join('\n')}\n\nRecógelo en: ${RECOGIDA.direccion}\nDi la referencia ${o.ref} o tu nombre al llegar.\n\nVer tu pedido: ${track(base, o)}\n\nEUREKA · eurekamoda.com`;
  return { subject: `Tu pedido ${o.ref} está listo para recoger · EUREKA`, html, text };
}

function shipped(base: string, o: Order) {
  if (esRecogida(o)) return readyForPickup(base, o);
  const html = frame(base, 'Tu pedido va de camino',
    `Tu pedido <b>${esc(o.ref)}</b> ya ha salido de la tienda. Pronto lo tendrás contigo.`,
    itemsTable(o) + trackingBox(o) + btn(o.trackingUrl || track(base, o), o.trackingUrl ? 'Seguir el envío' : 'Seguir mi pedido'));
  const text = `Tu pedido ${o.ref} ya ha salido de la tienda.\n\n${o.items.map(line).join('\n')}\n${trackingText(o) ? '\n' + trackingText(o) + '\n' : ''}\nSigue tu pedido: ${track(base, o)}\n\nEUREKA · eurekamoda.com`;
  return { subject: `Tu pedido ${o.ref} va de camino · EUREKA`, html, text };
}

function shopNotice(base: string, o: Order) {
  const rec = esRecogida(o);
  const dir = rec ? [] : address(o);
  const who = [o.customerName, o.customerEmail, o.phone].filter(Boolean).map((x) => esc(String(x))).join('<br>');
  const html = frame(base, `Nuevo pedido ${o.ref}`, `Pagado: <b>${eur(o.amountPaid ?? o.total)}</b>`,
    itemsTable(o) + box('Clienta', who || '—') + (rec ? box('Entrega', '<b>RECOGIDA EN TIENDA</b> · la clienta pasará a por él. Márcalo «Listo para recoger» cuando esté preparado y le llega el aviso.') : box('Enviar a', dir.length ? dir.map(esc).join('<br>') : 'Sin dirección')) + btn(`${base}/admin/pedidos`, 'Ver en el panel'));
  const text = `Nuevo pedido ${o.ref} · ${eur(o.amountPaid ?? o.total)}\n\n${o.items.map(line).join('\n')}\n\nClienta: ${[o.customerName, o.customerEmail, o.phone].filter(Boolean).join(' · ')}${rec ? '\nRECOGIDA EN TIENDA' : `\nEnviar a:\n${dir.join('\n') || '—'}`}\n\n${base}/admin/pedidos`;
  return { subject: `Nuevo pedido ${o.ref}${rec ? ' (recogida en tienda)' : ''} · ${eur(o.amountPaid ?? o.total)}`, html, text };
}

// Reserva (recoger y pagar en tienda): confirmación a la clienta y aviso a la tienda para que la aparte.
function reservaClienta(base: string, o: Order) {
  const html = frame(base, '¡Te la guardamos!',
    `Tu reserva <b>${esc(o.ref)}</b> está hecha. Te la guardamos <b>${DIAS_RESERVA} días</b> en la tienda: pásate, pruébatela si quieres y la pagas allí.`,
    itemsTable(o)
    + box('Pago', `Al recogerla, en la tienda: <b>${eur(o.total)}</b> (tarjeta o efectivo). No has pagado nada por adelantado.`)
    + box('Dónde', `<b>${esc(RECOGIDA.direccion)}</b><br>Di la referencia <b>${esc(o.ref)}</b> o tu nombre al llegar. Si no puedes venir, responde a este correo y lo hablamos.`)
    + btn(track(base, o), 'Ver mi reserva'));
  const text = `¡Te la guardamos!\n\nReserva ${o.ref} · la guardamos ${DIAS_RESERVA} días.\n${o.items.map(line).join('\n')}\nA pagar en la tienda: ${eur(o.total)} (tarjeta o efectivo)\n\nDónde: ${RECOGIDA.direccion}\nDi la referencia ${o.ref} o tu nombre al llegar.\n\nVer tu reserva: ${track(base, o)}\n\nEUREKA · eurekamoda.com`;
  return { subject: `Reserva ${o.ref} confirmada: te la guardamos ${DIAS_RESERVA} días · EUREKA`, html, text };
}
function reservaTienda(base: string, o: Order) {
  const who = [o.customerName, o.customerEmail, o.phone].filter(Boolean).map((x) => esc(String(x))).join('<br>');
  const html = frame(base, `Nueva reserva ${o.ref}`, `<b>Apártala</b>: la clienta pasará a recogerla y pagarla en la tienda (${eur(o.total)}). Se la guardamos ${DIAS_RESERVA} días.`,
    itemsTable(o) + box('Clienta', who || '—')
    + box('Qué hacer', '1) Aparta las prendas. 2) Si quieres avisarla, márcala «Listo para recoger» en el panel y le llega un email. 3) Al recogerla, cóbrala en el TPV como una venta normal y márcala «Recogido y pagado». Si no viene, cancélala en el panel y la prenda vuelve a estar a la venta en la web.')
    + btn(`${base}/admin/pedidos/${o.id}`, 'Ver la reserva'));
  const text = `Nueva reserva ${o.ref} (paga en tienda) · ${eur(o.total)}\n\n${o.items.map(line).join('\n')}\n\nClienta: ${[o.customerName, o.customerEmail, o.phone].filter(Boolean).join(' · ')}\n\nApártala. Al recogerla, cóbrala en el TPV y márcala «Recogido y pagado». Si no viene en ${DIAS_RESERVA} días, cancélala en el panel.\n\n${base}/admin/pedidos/${o.id}`;
  return { subject: `Nueva RESERVA ${o.ref} · paga en tienda · ${eur(o.total)}`, html, text };
}
export async function sendReservationEmails(base: string, o: Order): Promise<void> {
  if (!mailConfigured()) return;
  try {
    if (o.customerEmail && !o.emails?.confirmacion) {
      const r = await sendMail({ to: o.customerEmail, ...reservaClienta(base, o) });
      if (r.ok) await noteOrderEmail(o.id, 'confirmacion');
    }
    if (shopEmail() && !o.emails?.tienda) {
      const r = await sendMail({ to: shopEmail(), ...reservaTienda(base, o), replyTo: o.customerEmail || undefined });
      if (r.ok) await noteOrderEmail(o.id, 'tienda');
    }
  } catch (e: any) { console.error('[pedidos] Email de reserva', o.ref, e?.message); }
}

// A quién avisar en la tienda: SHOP_NOTIFY_EMAIL, si no MAIL_REPLY_TO, si no el correo del aviso legal.
export const shopEmail = () => (process.env.SHOP_NOTIFY_EMAIL || process.env.MAIL_REPLY_TO || TITULAR.email).trim();

export async function sendOrderPaidEmails(base: string, o: Order): Promise<void> {
  if (!mailConfigured()) return;
  try {
    if (o.customerEmail && !o.emails?.confirmacion) {
      const m = confirmation(base, o);
      const r = await sendMail({ to: o.customerEmail, ...m });
      if (r.ok) await noteOrderEmail(o.id, 'confirmacion');
    }
    if (shopEmail() && !o.emails?.tienda) {
      const m = shopNotice(base, o);
      const r = await sendMail({ to: shopEmail(), ...m, replyTo: o.customerEmail || undefined });   // responder = escribir a la clienta
      if (r.ok) await noteOrderEmail(o.id, 'tienda');
    }
  } catch (e: any) { console.error('[pedidos] Email de pedido', o.ref, e?.message); }
}

// Aviso de cambio de estado o mensaje de la tienda ("lo estamos preparando", "ya puedes recogerlo"…)
export async function sendOrderUpdateEmail(base: string, o: Order, note?: string): Promise<boolean> {
  if (!mailConfigured() || !o.customerEmail) return false;
  const st = statusLabel(o.status, esRecogida(o), esReserva(o));
  const html = frame(base, `Tu pedido ${o.ref}: ${st.toLowerCase()}`,
    note ? esc(note).replace(/\n/g, '<br>') : `El estado de tu pedido ha cambiado a <b>${esc(st)}</b>.`,
    itemsTable(o) + (esRecogida(o) ? pickupBox() : trackingBox(o)) + btn(track(base, o), 'Ver mi pedido'));
  const text = `Tu pedido ${o.ref}: ${st}\n\n${note || ''}\n\n${o.items.map(line).join('\n')}\n${trackingText(o) ? '\n' + trackingText(o) + '\n' : ''}\nVer tu pedido: ${track(base, o)}\n\nEUREKA · eurekamoda.com`;
  try { return (await sendMail({ to: o.customerEmail, subject: `Tu pedido ${o.ref}: ${st.toLowerCase()} · EUREKA`, html, text })).ok; }
  catch { return false; }
}

// «Tu pedido va de camino» (o «listo para recoger» en la recogida en tienda). Devuelve si salió.
export async function sendOrderShippedEmail(base: string, o: Order): Promise<boolean> {
  if (!mailConfigured() || !o.customerEmail || o.emails?.enviado) return false;
  try {
    const r = await sendMail({ to: o.customerEmail, ...shipped(base, o) });
    if (r.ok) await noteOrderEmail(o.id, 'enviado');
    return r.ok;
  } catch (e: any) { console.error('[pedidos] Email de envío', o.ref, e?.message); return false; }
}

// Recordatorio a quien fue a pagar y no terminó: una sola vez, con un botón que reabre el pago con las mismas prendas.
export async function sendRecoveryEmail(base: string, o: Order, enlace: string): Promise<boolean> {
  if (!o.customerEmail || !mailConfigured()) return false;
  const nombre = (o.customerName || '').split(' ')[0];
  const body = `${itemsTable({ ...o, shippingCost: undefined, discount: undefined } as Order)}
<p style="margin:22px 0 0;text-align:center"><a href="${esc(enlace)}" style="display:inline-block;background:#2A2018;color:#FFFDF8;text-decoration:none;padding:14px 28px;border-radius:999px;font-size:14px;letter-spacing:.08em;text-transform:uppercase">Terminar mi compra</a></p>
<p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#5B4E3F;text-align:center">¿Alguna duda con la talla, el envío o el pago? Responde a este email o escríbenos y te ayudamos.<br>Si vives cerca, puedes <b>recogerlo gratis en la tienda</b> (${esc(RECOGIDA.direccion)}).</p>
<p style="margin:16px 0 0;font-size:11px;line-height:1.5;color:#8C7E6A;text-align:center">Te escribimos porque empezaste un pedido en eurekamoda.com. Es el único recordatorio: no te enviaremos más.</p>`;
  const r = await sendMail({
    to: o.customerEmail,
    subject: `${nombre ? nombre + ', ¿' : '¿'}se te quedó algo en la cesta? 🛍️`,
    html: frame(base, 'Tu pedido te está esperando', `${nombre ? `Hola, ${esc(nombre)}. ` : ''}Vimos que empezaste a pagar y no terminaste. Te lo hemos guardado: con un clic lo retomas donde lo dejaste.`, body),
    text: `${nombre ? `Hola, ${nombre}. ` : ''}Tu pedido en EUREKA te está esperando:\n${o.items.map(line).join('\n')}\n\nTerminar mi compra: ${enlace}\n\nEs el único recordatorio que te enviaremos.`,
  }).catch(() => ({ ok: false }));
  if (r.ok) await noteOrderEmail(o.id, 'recuperacion');
  return r.ok;
}

// Aviso a la tienda: una clienta pide hablar con una persona en el chat de la web (o sigue escribiendo).
export async function sendChatAlertEmail(base: string, a: { event: 'persona' | 'mensaje'; conversationId: string; texto?: string; contacto?: string }): Promise<boolean> {
  if (!mailConfigured()) return false;
  const enlace = `${base}/admin/mensajes?c=${encodeURIComponent(a.conversationId)}`;
  const titulo = a.event === 'persona' ? 'Una clienta quiere hablar contigo' : 'Te han vuelto a escribir en el chat';
  const body = `${a.texto ? `<blockquote style="margin:0;padding:14px 18px;background:#F6F1E7;border-radius:12px;font-size:15px;line-height:1.55;color:#2A2018">«${esc(a.texto)}»</blockquote>` : ''}
${a.contacto ? `<p style="margin:14px 0 0;font-size:13px;color:#5B4E3F">Contacto que ha dejado: <b>${esc(a.contacto)}</b></p>` : ''}
<p style="margin:22px 0 0;text-align:center"><a href="${esc(enlace)}" style="display:inline-block;background:#2A2018;color:#FFFDF8;text-decoration:none;padding:14px 28px;border-radius:999px;font-size:14px;letter-spacing:.08em;text-transform:uppercase">Contestar en el panel</a></p>
<p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#8C7E6A;text-align:center">Le llega a la clienta en el mismo chat de la web mientras siga con la página abierta. Si ya se fue y dejó email o teléfono, escríbele por ahí.</p>`;
  const r = await sendMail({
    to: shopEmail(),
    subject: `💬 ${titulo} · EUREKA`,
    html: frame(base, titulo, 'Desde el chat de eurekamoda.com.', body),
    text: `${titulo} (chat de eurekamoda.com)\n\n${a.texto ? `«${a.texto}»\n\n` : ''}${a.contacto ? `Contacto: ${a.contacto}\n\n` : ''}Contestar: ${enlace}`,
  }).catch(() => ({ ok: false }));
  return r.ok;
}
