// La lanza el n8n de EUREKA cada 20 min (Connect IA ve sus ejecuciones): recordatorios a pagos a medias,
// y una vez al día, visitas de ayer y avisos de salud como señales para Connect IA.
import { NextResponse } from 'next/server';
import { connectAutorizado, tarea, enlaceRecuperar } from '@/lib/connect';
import { sendRecoveryEmail } from '@/lib/order-emails';
import { siteUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  if (!connectAutorizado(req)) return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  const base = siteUrl();
  const r = await tarea(base, (b, o) => sendRecoveryEmail(b, o, enlaceRecuperar(b, o.id)));
  return NextResponse.json({ ok: true, ...r });
}
