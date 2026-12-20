#!/usr/bin/env node
// Diagnóstico de pagos cancelados / a medias (SOLO LEE: no cambia nada ni en la web ni en Stripe).
// Uso, dentro de /var/www/eureka-web:
//   node scripts/revisar-pagos.mjs              → últimos 30 días
//   node scripts/revisar-pagos.mjs --dias 7     → últimos 7 días
//   node scripts/revisar-pagos.mjs --ref EUR-15 → un pedido concreto, con todo el detalle
// Cruza: pedidos de la web (data/live.json) · Stripe (sesiones de pago, intentos, motivos de rechazo,
// webhook y avisos sin entregar, métodos de pago) · estadísticas (errores al pagar) · logs de PM2 y Nginx.
// No muestra claves; los emails salen tapados (an***@gmail.com).
import { readFileSync, existsSync, readdirSync, statSync, openSync, readSync, closeSync } from 'fs';
import { execSync } from 'child_process';
import path from 'path';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; };
const DIAS = Math.max(1, Math.min(365, Number(arg('--dias', 30)) || 30));
const REF = arg('--ref', '')?.toUpperCase();
const DESDE = Date.now() - DIAS * 86400e3;
const B = (s) => `\x1b[1m${s}\x1b[0m`, R = (s) => `\x1b[31m${s}\x1b[0m`, V = (s) => `\x1b[32m${s}\x1b[0m`, A = (s) => `\x1b[33m${s}\x1b[0m`, G = (s) => `\x1b[90m${s}\x1b[0m`;
const tit = (s) => console.log('\n' + B(s) + '\n' + '─'.repeat(Math.min(70, s.length + 4)));
const eur = (c) => (c == null ? '—' : (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }));
const hora = (d) => new Date(d).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const tapar = (e) => { if (!e) return '(sin email)'; const [u, d] = String(e).split('@'); return d ? `${u.slice(0, 2)}***@${d}` : '***'; };
const limpiar = (s) => String(s)
  .replace(/(sk|rk|pk)_(live|test)_[A-Za-z0-9]+/g, '$1_$2_***')
  .replace(/whsec_[A-Za-z0-9]+/g, 'whsec_***')
  .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, (m) => tapar(m));
const avisos = []; // conclusiones globales para el resumen final
const aviso = (nivel, txt) => avisos.push({ nivel, txt });

// ---------------------------------------------------------------- .env
let env = {};
try {
  for (const l of readFileSync('.env', 'utf8').split('\n')) {
    const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { console.log(R('No encuentro el .env: ejecútalo dentro de /var/www/eureka-web')); process.exit(1); }
const BASE = (env.EUREKA_BASE_URL || env.NEXT_PUBLIC_SITE_URL || 'https://eurekamoda.com').replace(/\/+$/, '');

console.log(B(`\n🔎 Revisión de pagos de EUREKA — ${REF ? `pedido ${REF}` : `últimos ${DIAS} días`} (${hora(Date.now())})`));

// ---------------------------------------------------------------- 1) pedidos de la web
tit('1) Pedidos de la web');
let db;
try { db = JSON.parse(readFileSync('data/live.json', 'utf8')); } catch (e) { console.log(R('No puedo leer data/live.json: ' + e.message)); process.exit(1); }
const todos = db.orders || [];
const enPeriodo = todos.filter((o) => (REF ? o.ref?.toUpperCase() === REF : new Date(o.createdAt).getTime() >= DESDE));
if (REF && !enPeriodo.length) { console.log(R(`No existe el pedido ${REF}.`)); process.exit(1); }
const online = enPeriodo.filter((o) => o.stripeSessionId);
const pagados = online.filter((o) => o.paidAt || !['pendiente', 'cancelado'].includes(o.status));
const cancelados = online.filter((o) => o.status === 'cancelado' && !o.paidAt);
const pendientes = online.filter((o) => o.status === 'pendiente' && !o.paidAt);
const sinStripe = enPeriodo.filter((o) => !o.stripeSessionId);
console.log(`Pedidos creados: ${enPeriodo.length}  ·  online (Stripe): ${online.length}  ·  sin Stripe (pago en tienda/a mano): ${sinStripe.length}`);
console.log(`  ${V('Pagados')}: ${pagados.length} (${eur(pagados.reduce((s, o) => s + (o.amountPaid ?? o.total), 0))})`);
console.log(`  ${R('Cancelados sin pagar')}: ${cancelados.length} (${eur(cancelados.reduce((s, o) => s + o.total, 0))} en artículos)`);
console.log(`  ${A('Pendientes de pago')}: ${pendientes.length}`);
if (online.length) console.log(`  Tasa de pago: ${Math.round((pagados.length / online.length) * 100)}% de quienes llegaron a la página de pago`);
const recuperacion = cancelados.filter((o) => o.emails?.recuperacion).length;
if (cancelados.length) console.log(`  Recordatorio «¿se te quedó algo en la cesta?» enviado a: ${recuperacion} de ${cancelados.length}`);

// mismo cliente que después sí compró
const compraDespues = (o) => {
  if (!o.customerEmail) return null;
  const e = o.customerEmail.toLowerCase();
  return todos.find((x) => x !== o && x.customerEmail?.toLowerCase() === e && (x.paidAt || !['pendiente', 'cancelado'].includes(x.status)) && new Date(x.createdAt) >= new Date(o.createdAt)) || null;
};

// ---------------------------------------------------------------- 2) Stripe
tit('2) Stripe');
let stripe = null;
const key = env.STRIPE_SECRET_KEY || '';
if (!key) { console.log(R('No hay STRIPE_SECRET_KEY en el .env: no puedo preguntar a Stripe.')); aviso('grave', 'Falta STRIPE_SECRET_KEY en el .env: la web no puede cobrar.'); }
else {
  try {
    const { default: Stripe } = await import('stripe');
    const opts = env.STRIPE_API_HOST || process.env.STRIPE_API_HOST ? { host: env.STRIPE_API_HOST || process.env.STRIPE_API_HOST, port: Number(process.env.STRIPE_API_PORT || 443), protocol: process.env.STRIPE_API_PROTOCOL || 'https' } : {};
    stripe = new Stripe(key, { maxNetworkRetries: 2, timeout: 20000, ...opts });
  } catch (e) { console.log(R('No puedo cargar la librería de Stripe: ' + e.message)); }
  const modo = key.startsWith('sk_live_') ? V('REAL (live)') : key.startsWith('sk_test_') ? A('PRUEBAS (test)') : key.startsWith('rk_') ? 'clave restringida' : '¿?';
  console.log(`Clave: modo ${modo}`);
  if (key.startsWith('sk_test_')) aviso('grave', 'La web usa la clave de PRUEBAS de Stripe: los pagos de verdad no funcionan. Cambia STRIPE_SECRET_KEY por la sk_live_….');
}

const lista = async (fn, params, max = 1000) => { const out = []; for await (const x of fn(params)) { out.push(x); if (out.length >= max) break; } return out; };

// 2a) webhook
const webhookUrl = `${BASE}/api/stripe/webhook`;
let pendientesEntrega = 0;
if (stripe) {
  try {
    const eps = await lista((p) => stripe.webhookEndpoints.list(p), { limit: 100 });
    const nuestros = eps.filter((w) => /\/api\/stripe\/webhook\/?$/.test(w.url));
    if (!nuestros.length) {
      console.log(R(`✗ No hay ningún webhook apuntando a …/api/stripe/webhook.`) + G(` (hay ${eps.length} webhooks en total)`));
      aviso('grave', `No hay webhook en Stripe hacia ${webhookUrl}. Sin él, si la clienta cierra el navegador al pagar, la web no se entera, y los abandonos no se cierran.`);
    }
    for (const w of nuestros) {
      const ev = w.enabled_events || [];
      const tiene = (t) => ev.includes('*') || ev.includes(t);
      const faltan = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired'].filter((t) => !tiene(t));
      const urlBien = w.url.replace(/\/+$/, '') === webhookUrl;
      console.log(`${w.status === 'enabled' ? V('✓') : R('✗')} Webhook ${w.url} — ${w.status === 'enabled' ? 'activo' : R('DESACTIVADO')}${urlBien ? '' : A(`  (la web es ${BASE})`)}`);
      if (faltan.length) console.log(A(`  Le faltan eventos: ${faltan.join(', ')}`));
      if (w.status !== 'enabled') aviso('grave', 'El webhook de Stripe está desactivado (Stripe lo apaga solo si falla muchos días seguidos). Actívalo en Stripe → Desarrolladores → Webhooks.');
      if (faltan.includes('checkout.session.completed')) aviso('grave', 'Al webhook le falta el evento checkout.session.completed: los pagos solo se registran si la clienta vuelve a la web.');
      else if (faltan.length) aviso('medio', `Al webhook le faltan eventos: ${faltan.join(', ')}.`);
      if (!urlBien && nuestros.length === 1) aviso('medio', `El webhook apunta a ${w.url} y la web es ${BASE}: comprueba que es el dominio bueno.`);
    }
  } catch (e) { console.log(A('No he podido leer los webhooks: ' + limpiar(e.message))); }

  // 2b) avisos que Stripe no ha conseguido entregar
  try {
    const ck = await lista((p) => stripe.events.list(p), { limit: 100, type: 'checkout.session.*', created: { gte: Math.floor(DESDE / 1000) } }, 2000);
    pendientesEntrega = ck.filter((e) => e.pending_webhooks > 0).length;
    const porTipo = {};
    for (const e of ck) porTipo[e.type] = (porTipo[e.type] || 0) + 1;
    console.log(`Eventos de pago en el periodo: ${Object.entries(porTipo).map(([t, n]) => `${t.replace('checkout.session.', '')} ${n}`).join(' · ') || 'ninguno'}`);
    if (pendientesEntrega) {
      console.log(R(`✗ ${pendientesEntrega} avisos de Stripe SIN ENTREGAR a la web (Stripe los sigue reintentando).`));
      aviso('grave', `${pendientesEntrega} avisos de Stripe no han llegado a la web. Mira en Stripe → Desarrolladores → Webhooks → (el de EUREKA) → «Intentos de entrega» qué error da (400 = clave whsec_ mal en el .env; 503 = falta STRIPE_WEBHOOK_SECRET; 502/504 = la web estaba caída).`);
    } else if (ck.length) console.log(V('✓ Todos los avisos de pago se han entregado a la web.'));
  } catch (e) { console.log(A('No he podido leer los eventos: ' + limpiar(e.message))); }

  // 2c) métodos de pago activos
  try {
    const cfgs = await stripe.paymentMethodConfigurations.list({ limit: 20 });
    const c = cfgs.data.find((x) => x.is_default) || cfgs.data[0];
    if (c) {
      const on = Object.entries(c).filter(([, v]) => v && typeof v === 'object' && v.display_preference?.value === 'on' && v.available !== false).map(([k]) => k);
      console.log(`Métodos de pago activos: ${on.join(', ') || '(no lo sé)'}`);
      if (on.length && !on.includes('card')) aviso('grave', 'La tarjeta no está activa como método de pago en Stripe.');
    }
  } catch { /* cuentas antiguas o clave restringida: no pasa nada */ }
}
if (!env.STRIPE_WEBHOOK_SECRET) aviso('grave', 'Falta STRIPE_WEBHOOK_SECRET (whsec_…) en el .env: la web rechaza todos los avisos de Stripe.');

// ---------------------------------------------------------------- 3) pedido a pedido
const MOTIVO = {
  insufficient_funds: 'sin saldo suficiente', generic_decline: 'el banco la rechazó sin dar motivo', do_not_honor: 'el banco la rechazó sin dar motivo',
  expired_card: 'tarjeta caducada', incorrect_cvc: 'código CVC incorrecto', invalid_cvc: 'código CVC incorrecto', incorrect_number: 'número de tarjeta mal escrito',
  invalid_number: 'número de tarjeta mal escrito', invalid_expiry_month: 'fecha de caducidad mal puesta', invalid_expiry_year: 'fecha de caducidad mal puesta',
  card_not_supported: 'la tarjeta no admite este tipo de compra', currency_not_supported: 'la tarjeta no admite euros', card_velocity_exceeded: 'ha superado el límite de la tarjeta',
  withdrawal_count_limit_exceeded: 'ha superado el límite de la tarjeta', lost_card: 'tarjeta denunciada como perdida', stolen_card: 'tarjeta denunciada como robada',
  fraudulent: 'el banco o Stripe la consideraron sospechosa', pickup_card: 'el banco ha retenido la tarjeta', restricted_card: 'tarjeta restringida por el banco',
  transaction_not_allowed: 'el banco no permite esta compra con esa tarjeta', processing_error: 'error momentáneo del banco', issuer_not_available: 'el banco no respondió',
  authentication_required: 'el banco pedía verificación (3D Secure) y no se hizo', payment_intent_authentication_failure: 'no superó la verificación del banco (3D Secure)',
  approve_with_id: 'el banco no autorizó el pago', call_issuer: 'el banco pide que llame a su banco', not_permitted: 'pago no permitido por el banco',
  highest_risk_level: 'bloqueado por el antifraude de Stripe (Radar)', elevated_risk_level: 'bloqueado por el antifraude de Stripe (Radar)', rule: 'bloqueado por una regla de Radar',
};
const motivo = (c) => MOTIVO[c] || c;
// Por qué se rechazó un intento: bloqueo de Radar, código del banco o error de la tarjeta
const motivoCargo = (c, pi) => {
  const oc = c.outcome || {};
  if (oc.type === 'blocked') return { radar: true, txt: motivo(oc.rule ? 'rule' : oc.risk_level === 'highest' ? 'highest_risk_level' : oc.reason || 'fraudulent') };
  const cod = (oc.reason && oc.reason !== 'card_declined' ? oc.reason : '') || pi?.last_payment_error?.decline_code || c.failure_code || 'generic_decline';
  return { radar: false, txt: motivo(cod) };
};

const categorias = {};
const cat = (k) => (categorias[k] = (categorias[k] || 0) + 1);
const ESTADO = { pendiente: A('pendiente'), cancelado: R('cancelado'), pagado: V('pagado'), preparando: V('preparando'), enviado: V('enviado'), entregado: V('entregado') };

const revisar = REF ? online : [...cancelados, ...pendientes];
tit(`3) ${REF ? 'Detalle del pedido' : `Pagos cancelados o pendientes (${revisar.length})`}`);
if (!revisar.length) console.log(V('No hay pagos cancelados ni pendientes en el periodo.'));
const bug = [];
for (const o of revisar.sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
  const art = (o.items || []).map((i) => `${i.qty}× ${i.name || i.productId}${i.size ? ` (${i.size}${i.color ? ` ${i.color}` : ''})` : ''}`).join(', ');
  console.log(`\n${B(o.ref)} · ${hora(o.createdAt)} · ${eur(o.total)} · ${ESTADO[o.status] || o.status} · ${tapar(o.customerEmail)} · ${o.delivery === 'recogida' ? 'recogida en tienda' : 'envío'}`);
  console.log(G(`  ${art.slice(0, 160)}`));
  let diag = '', k = '';
  if (stripe) {
    try {
      const s = await stripe.checkout.sessions.retrieve(o.stripeSessionId, { expand: ['payment_intent', 'payment_intent.latest_charge'] });
      const pi = s.payment_intent && typeof s.payment_intent === 'object' ? s.payment_intent : null;
      const extra = [s.total_details?.amount_discount ? `descuento ${eur(s.total_details.amount_discount)}` : '', s.amount_total != null ? `total en Stripe ${eur(s.amount_total)}` : ''].filter(Boolean).join(' · ');
      console.log(`  Stripe: sesión ${s.status === 'complete' ? V('completada') : s.status === 'expired' ? 'caducada' : A('abierta')} · cobro ${s.payment_status}${extra ? ' · ' + extra : ''}${s.expires_at && s.status === 'open' ? ` · caduca ${hora(s.expires_at * 1000)}` : ''}`);
      let cargos = [];
      if (pi) { try { cargos = (await stripe.charges.list({ payment_intent: pi.id, limit: 20 })).data; } catch {} }
      for (const c of cargos.sort((a, b) => a.created - b.created)) {
        const pm = c.payment_method_details || {}; const t = pm.type || '';
        const medio = t === 'card' ? `${pm.card?.wallet?.type ? pm.card.wallet.type.replace('_', ' ') + ' · ' : ''}tarjeta ${pm.card?.brand || ''}${pm.card?.country ? ' (' + pm.card.country + ')' : ''}` : t;
        const oc = c.outcome || {};
        const porque = c.status === 'failed' ? motivoCargo(c, pi).txt : '';
        console.log(`  · intento ${hora(c.created * 1000)} con ${medio}: ${c.status === 'succeeded' ? V('cobrado') : c.status === 'pending' ? A('en proceso') : R('rechazado — ' + porque)}${oc.risk_level && oc.risk_level !== 'normal' ? A(` · riesgo ${oc.risk_level}`) : ''}`);
      }
      const err = pi?.last_payment_error;
      if (s.payment_status === 'paid' && o.status !== 'pagado' && !o.paidAt) {
        diag = R('⚠️ COBRADO EN STRIPE PERO LA WEB NO LO TIENE COMO PAGADO'); k = 'cobrado en Stripe pero no registrado (¡revisar!)'; bug.push(o.ref);
      } else if (!pi && s.status !== 'complete') {
        diag = s.status === 'open' ? 'Está en la página de pago ahora mismo o la dejó abierta (la sesión aún no ha caducado).' : 'Llegó a la página de pago de Stripe y la cerró SIN INTENTAR PAGAR (no metió ninguna tarjeta).';
        k = s.status === 'open' ? 'aún abierta' : 'abandonó sin intentar pagar';
      } else if (pi?.status === 'requires_action' || err?.code === 'payment_intent_authentication_failure' || cargos.some((c) => c.failure_code === 'authentication_required')) {
        diag = 'Metió la tarjeta pero NO COMPLETÓ LA VERIFICACIÓN DEL BANCO (3D Secure: SMS, app del banco…).'; k = 'no completó la verificación del banco (3D Secure)';
      } else if (cargos.some((c) => c.status === 'failed')) {
        const { radar, txt: m } = motivoCargo(cargos.filter((c) => c.status === 'failed').pop(), pi);
        diag = `Intentó pagar ${cargos.length > 1 ? cargos.length + ' veces ' : ''}y se RECHAZÓ: ${m}.`; k = radar ? 'bloqueado por el antifraude de Stripe' : `tarjeta rechazada: ${m}`;
      } else if (err) {
        diag = `Error al pagar: ${motivo(err.decline_code || err.code) || limpiar(err.message || '')}`; k = `error al pagar: ${motivo(err.decline_code || err.code)}`;
      } else if (s.status === 'complete' && s.payment_status === 'unpaid') {
        diag = `Eligió un pago que se confirma más tarde (${(s.payment_method_types || []).join(', ')}) y no llegó a confirmarse.`; k = 'pago diferido no confirmado';
      } else if (pi) {
        diag = `Empezó el pago pero no lo terminó (estado del pago: ${pi.status}).`; k = 'empezó a pagar y no terminó';
      } else { diag = 'Sin más datos en Stripe.'; k = 'sin datos'; }
    } catch (e) {
      const m = limpiar(e?.message || e);
      if (/No such checkout\.session/i.test(m)) { diag = A('Stripe no encuentra esa sesión (¿se creó con otra clave, de pruebas o de otra cuenta?).'); k = 'sesión no encontrada en Stripe'; }
      else { diag = A('No he podido consultar Stripe: ' + m); k = 'error consultando Stripe'; }
    }
  } else { diag = 'Sin clave de Stripe no puedo ver por qué no se pagó.'; k = 'sin datos de Stripe'; }
  const luego = compraDespues(o);
  console.log(`  → ${diag}`);
  if (o.emails?.recuperacion) console.log(G(`  Recordatorio enviado el ${hora(o.emails.recuperacion)}.`));
  if (luego) console.log(V(`  ✓ Esta clienta compró después: ${luego.ref} (${hora(luego.createdAt)}, ${eur(luego.amountPaid ?? luego.total)}).`));
  cat(luego ? `${k} → luego compró` : k);
  if (REF && o.history?.length) console.log(G('  Historial: ' + o.history.map((h) => `${h.status} ${hora(h.at)}${h.note ? ' (' + h.note + ')' : ''}`).join(' → ')));
}
if (bug.length) aviso('grave', `Pedidos COBRADOS en Stripe que la web no tiene como pagados: ${bug.join(', ')}. Pásame esta salida: hay que marcarlos y revisar el webhook.`);

// sesiones de Stripe que no tienen pedido en la web
if (stripe && !REF) {
  try {
    const ses = await lista((p) => stripe.checkout.sessions.list(p), { limit: 100, created: { gte: Math.floor(DESDE / 1000) } }, 1000);
    const nuestras = new Set(todos.map((o) => o.stripeSessionId).filter(Boolean));
    const ajenas = ses.filter((s) => !nuestras.has(s.id));
    const deEureka = ajenas.filter((s) => (s.success_url || '').includes(new URL(BASE).hostname));
    if (deEureka.length) {
      console.log('\n' + A(`${deEureka.length} sesiones de pago de esta web que no tienen pedido en data/live.json:`));
      for (const s of deEureka.slice(0, 15)) console.log(`  ${hora(s.created * 1000)} · ${eur(s.amount_total)} · ${s.status} · ${s.payment_status} · pedido ${s.metadata?.orderId || '¿?'}`);
      if (deEureka.some((s) => s.payment_status === 'paid')) aviso('grave', 'Hay pagos COBRADOS en Stripe sin pedido en la web (¿se restauró una copia antigua de data/live.json?). Pásame esta salida.');
    }
    if (ajenas.length > deEureka.length) console.log(G(`(${ajenas.length - deEureka.length} sesiones de otras webs/cuentas en el periodo: no son de EUREKA, se ignoran)`));
  } catch (e) { console.log(A('No he podido listar las sesiones de Stripe: ' + limpiar(e.message))); }
}

// ---------------------------------------------------------------- 4) estadísticas: lo que vio la clienta
tit('4) Lo que pasó en la web (estadísticas)');
try {
  const dir = 'data/stats';
  const ficheros = existsSync(dir) ? readdirSync(dir).filter((f) => /^\d{4}-\d{2}\.jsonl$/.test(f)).sort() : [];
  let pagar = 0, cesta = 0; const errores = {}; const dias = {};
  for (const f of ficheros) {
    for (const l of readFileSync(path.join(dir, f), 'utf8').split('\n')) {
      if (!l) continue; let e; try { e = JSON.parse(l); } catch { continue; }
      if (new Date(e.at).getTime() < DESDE) continue;
      if (e.t === 'pagar') { pagar++; const d = e.at.slice(0, 10); dias[d] = (dias[d] || 0) + 1; }
      if (e.t === 'cesta') cesta++;
      if (e.t === 'error') { const m = limpiar(e.msg || 'sin mensaje'); errores[m] = (errores[m] || 0) + 1; }
    }
  }
  if (!ficheros.length) console.log(G('Aún no hay estadísticas guardadas.'));
  else {
    console.log(`Añadidos a la cesta: ${cesta} · pulsaron «Pagar»: ${pagar} · llegaron a Stripe (pedido online creado): ${online.length}`);
    if (pagar > online.length + 2) aviso('medio', `Pulsaron «Pagar» ${pagar} veces pero solo ${online.length} llegaron a Stripe: a algunas les salió un error ANTES de llegar a la página de pago (mira la lista de errores).`);
    const er = Object.entries(errores).sort((a, b) => b[1] - a[1]);
    if (er.length) { console.log(R('Errores que vieron las clientas al pagar:')); for (const [m, n] of er.slice(0, 15)) console.log(`  ${n}× ${m}`); }
    else console.log(V('✓ Ninguna clienta vio un error al pulsar «Pagar».'));
    if (er.some(([m]) => /descuento/i.test(m))) aviso('medio', 'Hay clientas a las que el código de descuento les dio error (¿BIENVENIDA20 inactivo o agotado en Stripe?).');
    if (er.some(([m]) => /stock|agotad|disponible/i.test(m))) aviso('medio', 'Hay clientas que no pudieron pagar por falta de stock de una talla.');
    if (er.some(([m]) => /No se pudo iniciar el pago/i.test(m))) aviso('grave', 'A algunas clientas Stripe no les abrió la página de pago («No se pudo iniciar el pago»): mira los logs de la sección 5.');
  }
} catch (e) { console.log(A('No he podido leer las estadísticas: ' + e.message)); }

// ---------------------------------------------------------------- 5) logs
tit('5) Logs del servidor');
const cola = (f, bytes = 3_000_000) => {
  try { const st = statSync(f); const n = Math.min(bytes, st.size); const buf = Buffer.alloc(n); const fd = openSync(f, 'r'); readSync(fd, buf, 0, n, st.size - n); closeSync(fd); return buf.toString('utf8'); } catch { return ''; }
};
// PM2
try {
  let app = null;
  try { const l = JSON.parse(execSync('pm2 jlist', { stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).toString()); app = l.find((x) => path.resolve(x.pm2_env?.pm_cwd || '') === process.cwd()) || null; } catch {}
  if (!app) console.log(G('No encuentro la web en PM2 (¿se ejecuta con otro usuario?). Me salto sus logs.'));
  else {
    const reinicios = app.pm2_env?.restart_time ?? 0;
    console.log(`PM2: «${app.name}» ${app.pm2_env?.status === 'online' ? V('online') : R(app.pm2_env?.status)} · reinicios: ${reinicios}${app.pm2_env?.pm_uptime ? ` · arrancada ${hora(app.pm2_env.pm_uptime)}` : ''}`);
    const txt = cola(app.pm2_env?.pm_err_log_path || '') + '\n' + cola(app.pm2_env?.pm_out_log_path || '', 1_000_000);
    const lineas = txt.split('\n').filter((l) => /\[stripe\]|checkout|webhook|pago|payment|ECONNRESET|ETIMEDOUT|EADDRINUSE|out of memory|heap/i.test(l));
    if (!lineas.length) console.log(V('✓ Sin errores de pago en los logs de la web.'));
    else {
      const resumen = {};
      for (const l of lineas) { const k = limpiar(l.replace(/^\S+\s+\S+\s*[:|-]?\s*/, '').replace(/\b(cs|pi|ch|evt)_[A-Za-z0-9_]+/g, '$1_…').slice(0, 180)); resumen[k] = (resumen[k] || 0) + 1; }
      console.log(A(`Mensajes relacionados con pagos (${lineas.length}):`));
      for (const [m, n] of Object.entries(resumen).sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`  ${n}× ${m}`);
      if (lineas.some((l) => /firma no válida|No signatures found/i.test(l))) aviso('grave', 'Stripe manda avisos con una firma que la web no acepta: el STRIPE_WEBHOOK_SECRET del .env no es el del webhook de eurekamoda.com (cópialo otra vez de Stripe → Webhooks → «Clave secreta de firma»).');
      if (lineas.some((l) => /checkout\.sessions\.create falló/i.test(l))) aviso('grave', 'Stripe se negó a crear páginas de pago (mira el mensaje en los logs).');
    }
  }
} catch (e) { console.log(A('PM2: ' + e.message)); }
// Nginx
try {
  const fs = ['/var/log/nginx/access.log', '/var/log/nginx/access.log.1'].filter(existsSync);
  if (!fs.length) console.log(G('No encuentro los logs de Nginx (/var/log/nginx/access.log).'));
  else {
    const hook = {}, gracias = { n: 0 };
    for (const f of fs) for (const l of cola(f, 20_000_000).split('\n')) {
      if (l.includes('POST /api/stripe/webhook')) { const c = l.match(/" (\d{3}) /)?.[1] || '?'; hook[c] = (hook[c] || 0) + 1; }
      else if (l.includes('GET /cesta/gracias')) gracias.n++;
    }
    const tot = Object.values(hook).reduce((a, b) => a + b, 0);
    console.log(`Nginx: avisos de Stripe recibidos: ${tot}${tot ? ' → ' + Object.entries(hook).map(([c, n]) => `${c === '200' ? V(c) : R(c)}: ${n}`).join(' · ') : ''} · visitas a «gracias por tu compra»: ${gracias.n}`);
    const malos = Object.entries(hook).filter(([c]) => c !== '200').reduce((a, [, n]) => a + n, 0);
    if (malos) aviso(hook['400'] ? 'grave' : 'medio', `Nginx ha respondido con error a ${malos} avisos de Stripe (${Object.keys(hook).filter((c) => c !== '200').join(', ')}). 400 = whsec_ incorrecto · 503 = falta configurarlo · 502/504 = la web estaba caída o reiniciándose.`);
    if (!tot && online.length) aviso('medio', 'Nginx no ha registrado ningún aviso de Stripe (puede que los logs ya se hayan rotado, o que el webhook no esté llegando).');
  }
} catch (e) { console.log(A('Nginx: ' + e.message)); }

// ---------------------------------------------------------------- resumen
tit('RESUMEN');
if (Object.keys(categorias).length) {
  console.log(B('Por qué no se completaron los pagos:'));
  for (const [k, n] of Object.entries(categorias).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(3)} × ${k}`);
}
const graves = avisos.filter((a) => a.nivel === 'grave'), medios = avisos.filter((a) => a.nivel !== 'grave');
if (graves.length) { console.log('\n' + R(B('Problemas a arreglar:'))); for (const a of graves) console.log(R('  ✗ ') + a.txt); }
if (medios.length) { console.log('\n' + A(B('A revisar:'))); for (const a of medios) console.log(A('  • ') + a.txt); }
if (!graves.length && !medios.length) console.log(V('\n✓ La configuración de pagos está bien: los cancelados son clientas que no terminaron de pagar (ver motivos arriba).'));
const abandono = Object.entries(categorias).filter(([k]) => k.startsWith('abandonó')).reduce((a, [, n]) => a + n, 0);
if (abandono && abandono >= (cancelados.length * 0.6)) console.log(G('\nNota: la mayoría cerró la página de pago sin meter tarjeta. Suele ser por el coste del envío o por no ver Bizum/PayPal; el recordatorio por email ayuda a recuperar parte.'));
console.log(G('\nEste script solo lee: no ha cambiado nada. Puedes pegarme la salida tal cual (no lleva claves y los emails van tapados).\n'));
