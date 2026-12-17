// Connect IA avisa aquí (firmado) cuando una clienta pide hablar con una persona en el chat, o sigue escribiendo
// en una conversación que ya atiende una persona. La web manda un email a la tienda con el enlace a «Mensajes».
import { NextResponse } from 'next/server';
import { avisoValido, olvidarEsperando } from '@/lib/bandeja';
import { sendChatAlertEmail } from '@/lib/order-emails';
import { siteUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';

// Para no llenar el correo: como mucho un email por conversación cada 15 min (el de «quiere una persona» siempre va).
const ultimo = new Map<string, number>();

export async function POST(req: Request) {
  const cuerpo = await req.text();
  if (cuerpo.length > 20_000 || !avisoValido(cuerpo, req.headers.get('x-connect-signature'))) return NextResponse.json({ error: 'firma no válida' }, { status: 401 });
  let a: { event?: string; conversationId?: string; motivo?: string; texto?: string; contacto?: string; at?: string };
  try { a = JSON.parse(cuerpo); } catch { return NextResponse.json({ error: 'json' }, { status: 400 }); }
  if ((a.event !== 'persona' && a.event !== 'mensaje') || !a.conversationId) return NextResponse.json({ ok: true, ignorado: true });
  if (a.at && Math.abs(Date.now() - Date.parse(a.at)) > 10 * 60_000) return NextResponse.json({ error: 'aviso antiguo' }, { status: 400 });
  olvidarEsperando();
  const ahora = Date.now();
  const previo = ultimo.get(a.conversationId) ?? 0;
  if (a.event === 'mensaje' && ahora - previo < 15 * 60_000) return NextResponse.json({ ok: true, email: false });
  ultimo.set(a.conversationId, ahora);
  if (ultimo.size > 500) ultimo.delete(ultimo.keys().next().value!);
  const email = await sendChatAlertEmail(siteUrl(), { event: a.event, conversationId: a.conversationId, texto: (a.event === 'persona' ? a.motivo : a.texto)?.slice(0, 500), contacto: a.contacto?.slice(0, 120) });
  return NextResponse.json({ ok: true, email });
}
