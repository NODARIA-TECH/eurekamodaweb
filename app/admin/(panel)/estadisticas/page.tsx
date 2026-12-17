import { resumen } from '@/lib/stats';
import { listOrders, listProducts } from '@/lib/store';
import { money } from '@/lib/money';
import { siteUrl } from '@/lib/seo';
import CopiarEnlace from '@/components/admin/CopiarEnlace';
import { avisosTienda, pagosAMedias } from '@/lib/connect';
import { revisarAhora } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Estadísticas · Panel EUREKA' };

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const fecha = (iso: string) => new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const PAGADO = new Set(['pagado', 'preparando', 'enviado', 'entregado']);

export default async function EstadisticasPage({ searchParams }: { searchParams: { d?: string } }) {
  const dias = [7, 30, 90].includes(Number(searchParams.d)) ? Number(searchParams.d) : 30;
  const desde = Date.now() - dias * 864e5;
  const [r, pedidos, prods, avisos] = await Promise.all([resumen(dias), listOrders(), listProducts(), avisosTienda()]);
  const enRango = pedidos.filter((o) => new Date(o.createdAt).getTime() >= desde);
  const pagados = enRango.filter((o) => PAGADO.has(o.status));
  const ventas = pagados.reduce((s, o) => s + (o.amountPaid ?? o.total), 0);
  const abandonados = pagosAMedias(pedidos, desde);
  const recuperados = abandonados.filter((x) => x.compro).length;
  const nombre = new Map(prods.map((p) => [p.id, p.name]));
  const max = Math.max(1, ...r.dias.map((d) => d.visitantes));
  const e = r.embudo;
  const pasos = [
    { t: 'Entraron en la web', n: e.visitas },
    { t: 'Miraron alguna prenda', n: e.producto },
    { t: 'Añadieron a la cesta', n: e.cesta },
    { t: 'Fueron a pagar', n: e.pagar },
    { t: 'Pagaron', n: pagados.length },
  ];
  // Dónde se pierde más gente
  let peor = { i: -1, caida: 0 };
  for (let i = 1; i < pasos.length; i++) { const c = pasos[i - 1].n ? 1 - pasos[i].n / pasos[i - 1].n : 0; if (pasos[i - 1].n >= 3 && c > peor.caida) peor = { i, caida: c }; }
  const base = siteUrl();
  const enlaces = [
    ['Biografía de Instagram', `${base}/?utm_source=instagram&utm_medium=bio`],
    ['Historias de Instagram (pegatina de enlace)', `${base}/?utm_source=instagram&utm_medium=historia`],
    ['Biografía de TikTok', `${base}/?utm_source=tiktok&utm_medium=bio`],
    ['Directos de TikTok', `${base}/?utm_source=tiktok&utm_medium=directo`],
    ['WhatsApp (mensajes y estados)', `${base}/?utm_source=whatsapp`],
    ['Facebook', `${base}/?utm_source=facebook`],
    ['QR de la tienda / bolsas / tickets', `${base}/?utm_source=qr-tienda`],
  ];
  return (
    <>
      <div className="adm-h">
        <div><h1>Estadísticas</h1><p>Quién entra en la web, de dónde viene, qué mira y en qué paso se va. Sin cookies: no hace falta aviso. Tus propias visitas desde el panel no cuentan.</p></div>
        <div className="st-rango">{[7, 30, 90].map((d) => <a key={d} href={`?d=${d}`} className={d === dias ? 'on' : ''}>{d} días</a>)}</div>
      </div>
      {avisos.length > 0 && (
        <section className="adm-card st-avisos">
          <h2>Avisos de la tienda</h2>
          <ul>{avisos.map((a, i) => <li key={i} className={'n-' + a.nivel}><b>{a.nivel === 'critico' ? 'Urgente' : a.nivel === 'alto' ? 'Importante' : 'Mejora'}</b> {a.texto} <span>→ {a.arreglo}</span></li>)}</ul>
        </section>
      )}
      {!r.hayDatos && <div className="adm-tag warn" style={{ display: 'block', padding: '10px 14px', marginBottom: 14 }}>Todavía no hay datos: la web empieza a contar desde esta versión. Vuelve en un par de días.</div>}

      <div className="st-kpis">
        <div><b>{r.visitantes}</b><span>personas</span><small>{r.visitantes ? `${pct(r.moviles, r.visitantes)} % desde el móvil` : '—'}</small></div>
        <div><b>{r.vistas}</b><span>páginas vistas</span><small>{r.visitantes ? `${(r.vistas / r.visitantes).toFixed(1)} por persona` : '—'}</small></div>
        <div><b>{pagados.length}</b><span>pedidos pagados</span><small>{money(ventas)}</small></div>
        <div><b>{e.visitas ? `${(pagados.length / e.visitas * 100).toFixed(1)} %` : '—'}</b><span>conversión</span><small>pedidos / personas</small></div>
      </div>

      <section className="adm-card">
        <h2>El camino hasta comprar</h2>
        <div className="st-embudo">
          {pasos.map((p, i) => (
            <div key={i} className={i === peor.i ? 'peor' : ''}>
              <span className="st-et">{p.t}</span>
              <span className="st-bar"><i style={{ width: `${pct(p.n, Math.max(1, pasos[0].n))}%` }} /></span>
              <b>{p.n}</b>
              <small>{i ? `${pct(p.n, pasos[i - 1].n)} % del paso anterior` : ''}</small>
            </div>
          ))}
        </div>
        {peor.i > 0 && <p className="st-aviso">⚠ Donde más gente se pierde: entre «{pasos[peor.i - 1].t.toLowerCase()}» y «{pasos[peor.i].t.toLowerCase()}» (se va el {Math.round(peor.caida * 100)} %).</p>}
      </section>

      <div className="st-dos">
        <section className="adm-card">
          <h2>De dónde vienen</h2>
          {r.fuentes.length ? (
            <table className="adm-table"><tbody>{r.fuentes.map((f) => <tr key={f.nombre}><td>{f.nombre}</td><td><b>{f.n}</b></td><td>{pct(f.n, r.visitantes)} %</td></tr>)}</tbody></table>
          ) : <p className="adm-help">Sin datos todavía.</p>}
        </section>
        <section className="adm-card">
          <h2>Prendas más vistas</h2>
          {r.productos.length ? (
            <table className="adm-table"><tbody>{r.productos.map((p) => <tr key={p.id}><td><a href={`/admin/productos/${p.id}`}>{nombre.get(p.id) || p.id}</a></td><td><b>{p.n}</b> personas</td></tr>)}</tbody></table>
          ) : <p className="adm-help">Sin datos todavía.</p>}
        </section>
      </div>

      <section className="adm-card">
        <h2>Personas por día</h2>
        <div className="st-dias">
          {r.dias.map((d) => (
            <div key={d.dia} title={`${d.dia}: ${d.visitantes} personas, ${d.vistas} páginas`}>
              <i style={{ height: `${Math.max(2, (d.visitantes / max) * 100)}%` }} />
              {dias <= 30 && <small>{Number(d.dia.slice(8))}</small>}
            </div>
          ))}
        </div>
      </section>

      <section className="adm-card">
        <h2>Fueron a pagar y no terminaron ({abandonados.length}{recuperados ? ` · ${recuperados} acabaron comprando` : ''})</h2>
        <p className="adm-help">Llegaron a la página de pago con tarjeta y no pagaron. La web les manda <b>un único email</b> amable con un botón que reabre el pago con las mismas prendas (pasada 1 hora, lo lanza el n8n cada 20 minutos).</p>
        <form action={revisarAhora}><button className="btn-sm ghost">Revisar y enviar recordatorios ahora</button></form>
        {abandonados.length ? (
          <table className="adm-table"><tbody>
            {abandonados.slice(0, 40).map(({ o, compro }) => (
              <tr key={o.id}><td>{fecha(o.createdAt)}</td><td>{o.customerName || '—'}</td><td>{o.customerEmail ? <a href={`mailto:${o.customerEmail}`}>{o.customerEmail}</a> : '—'}</td><td>{money(o.total)}</td>
                <td>{compro ? '✓ compró después' : o.emails?.recuperacion ? `✉ recordatorio ${fecha(o.emails.recuperacion)}` : o.customerEmail ? 'pendiente de recordatorio' : 'sin email'}</td></tr>
            ))}
          </tbody></table>
        ) : <p className="adm-help">Ninguno en este periodo.</p>}
      </section>

      <section className="adm-card">
        <h2>Errores al intentar pagar</h2>
        {r.errores.length ? (
          <table className="adm-table"><tbody>{r.errores.map((x, i) => <tr key={i}><td>{fecha(x.at)}</td><td>{x.msg}</td></tr>)}</tbody></table>
        ) : <p className="adm-help">Ninguno. 👍</p>}
      </section>

      <section className="adm-card">
        <h2>Enlaces para las redes</h2>
        <p className="adm-help">Usa estos enlaces en cada sitio: así aquí arriba se ve de dónde viene cada visita (Instagram y WhatsApp a veces no lo dicen solos).</p>
        <table className="adm-table"><tbody>{enlaces.map(([t, u]) => <tr key={t}><td>{t}</td><td><code className="st-url">{u}</code></td><td><CopiarEnlace texto={u} /></td></tr>)}</tbody></table>
      </section>
    </>
  );
}
