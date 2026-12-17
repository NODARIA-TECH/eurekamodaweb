// Para Connect IA (Pulso, informe mensual, MCP): cómo va la tienda online. Sin datos personales.
import { NextResponse } from 'next/server';
import { connectAutorizado, avisosTienda, pagosAMedias } from '@/lib/connect';
import { resumen } from '@/lib/stats';
import { listOrders } from '@/lib/store';

export const dynamic = 'force-dynamic';
const PAGADO = new Set(['pagado', 'preparando', 'enviado', 'entregado']);

export async function GET(req: Request) {
  if (!connectAutorizado(req)) return NextResponse.json({ ok: false, error: 'No autorizado' }, { status: 401 });
  const dias = Math.min(90, Math.max(1, Number(new URL(req.url).searchParams.get('dias')) || 30));
  const desde = Date.now() - dias * 864e5;
  const [r, pedidos, avisos] = await Promise.all([resumen(dias), listOrders(), avisosTienda()]);
  const pagados = pedidos.filter((o) => PAGADO.has(o.status) && new Date(o.createdAt).getTime() >= desde);
  const aMedias = pagosAMedias(pedidos, desde);
  return NextResponse.json({
    ok: true, tienda: 'EUREKA', dias,
    visitantes: r.visitantes, moviles: r.moviles, paginasVistas: r.vistas,
    embudo: { ...r.embudo, pagaron: pagados.length },
    conversion: r.visitantes ? Math.round((pagados.length / r.visitantes) * 1000) / 10 : null,
    pedidos: pagados.length, ventasEur: pagados.reduce((s, o) => s + (o.amountPaid ?? o.total), 0) / 100,
    pagosAMedias: aMedias.length, recordatoriosEnviados: aMedias.filter((x) => x.o.emails?.recuperacion).length, recuperados: aMedias.filter((x) => x.compro).length,
    fuentes: r.fuentes, erroresAlPagar: r.errores.length, avisos,
  });
}
