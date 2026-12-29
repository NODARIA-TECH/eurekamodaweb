import { mantenimientoConfigurado, verMantenimiento, type EstadoCuota, type Mantenimiento, type Pago } from '@/lib/mantenimiento';
import BotonEnviar from '@/components/admin/BotonEnviar';
import { irAStripe } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mantenimiento · Panel EUREKA' };

const dia = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' });
const euros = (n: number, currency: string) => n.toLocaleString('es-ES', { style: 'currency', currency });
const ESTADO: Record<EstadoCuota, string> = { pending: 'Sin activar', trial: 'Meses gratis', active: 'Al día', past_due: 'Pago pendiente', paused: 'En pausa', canceled: 'Cancelado' };
const PAGO: Record<Pago['status'], string> = { paid: 'Pagado', failed: 'No se pudo cobrar', pending: 'En curso', void: 'Anulado' };

function explicacion(m: Mantenimiento): string {
  if (m.ends_at) return m.status === 'canceled' ? `El mantenimiento terminó el ${dia(m.ends_at)}.` : `El mantenimiento termina el ${dia(m.ends_at)} y no se cobrará más.`;
  switch (m.status) {
    case 'pending': {
      const gratis = m.starts_on && new Date(m.starts_on) > new Date();
      return `Actívalo una vez con tu tarjeta o tu cuenta del banco y se paga solo cada mes. ${gratis ? `Hoy no se cobra nada: el primer cobro es el ${dia(m.starts_on!)}.` : 'El primer mes se cobra al activarlo.'}`;
    }
    case 'trial': return `Está activado. Aún no se ha cobrado nada${m.next_charge_at ? `: el primer cobro es el ${dia(m.next_charge_at)}` : ''}.`;
    case 'active': return m.next_charge_at ? `El próximo cobro es el ${dia(m.next_charge_at)}.` : 'Está activado.';
    case 'past_due': return 'El último cobro no ha salido bien. Revisa tu tarjeta o tu cuenta; se volverá a intentar solo. Tu tienda sigue funcionando con normalidad.';
    case 'paused': return 'Los cobros están en pausa.';
    case 'canceled': return 'El mantenimiento está cancelado.';
  }
}

export default async function MantenimientoPage({ searchParams }: { searchParams: { mantenimiento?: string; fallo?: string } }) {
  const r = mantenimientoConfigurado() ? await verMantenimiento() : null;
  const m = r?.ok ? r.data : null;
  const activa = m && m.status !== 'pending' && m.status !== 'canceled';
  const vuelve = searchParams.mantenimiento;
  return (
    <>
      <div className="adm-h"><div><h1>Mantenimiento</h1><p>La cuota mensual de Nodaria por el cuidado de tu web.</p></div></div>
      {searchParams.fallo && <div className="adm-err" role="alert" style={{ marginBottom: 14 }}>{searchParams.fallo.slice(0, 200)}</div>}
      {vuelve === 'activado' && activa && <div className="adm-ok" role="status">✓ Mantenimiento activado. Gracias.</div>}
      {vuelve === 'activado' && m && !activa && <div className="adm-tag warn" role="status" style={{ display: 'block', padding: '10px 14px', marginBottom: 14 }}>Stripe está confirmando la activación. Tarda unos segundos: <a href="/admin/mantenimiento?mantenimiento=activado">comprobar ahora</a>. No hace falta que lo actives otra vez.</div>}
      {vuelve === 'cancelado' && m && !activa && <div className="adm-tag warn" role="status" style={{ display: 'block', padding: '10px 14px', marginBottom: 14 }}>No se ha activado ni se ha cobrado nada. Puedes hacerlo cuando quieras.</div>}

      {!r && <section className="adm-card"><p>El pago del mantenimiento aún no está activado en esta web. Nodaria te avisará cuando lo esté.</p></section>}
      {r && !r.ok && <section className="adm-card"><p>{r.error}</p><p className="adm-help">Tu tienda sigue funcionando con normalidad.</p></section>}

      {m && (
        <section className="adm-card" style={{ maxWidth: 640 }}>
          {m.test_mode && <p className="adm-help"><b>Modo de pruebas:</b> no se cobra dinero real.</p>}
          <div className="mnt-top">
            <div>
              <h2>{m.plan}</h2>
              <p className="mnt-cuota"><b>{euros(m.amount, m.currency)}</b> al mes, IVA incluido</p>
            </div>
            <span className={`adm-tag ${m.status === 'past_due' ? 'warn' : m.status === 'active' || m.status === 'trial' ? 'ok' : 'off'}`}>{ESTADO[m.status]}</span>
          </div>
          <p>{explicacion(m)}</p>
          {m.payment_method && activa && <p className="adm-help">Se paga con {m.payment_method}</p>}
          <div className="redes-btns">
            {activa ? (
              <form action={irAStripe.bind(null, 'portal')}><BotonEnviar confirmar="" className={`btn-sm ${m.status === 'past_due' ? 'gold' : 'ghost'}`} pendiente="Abriendo…">Cambiar tarjeta o cuenta y ver recibos</BotonEnviar></form>
            ) : m.can_activate && vuelve !== 'activado' ? (
              <form action={irAStripe.bind(null, 'activar')}><BotonEnviar confirmar="" className="btn-sm gold" pendiente="Abriendo la página de pago…">Activar mantenimiento</BotonEnviar></form>
            ) : null}
          </div>
          {!activa && m.can_activate && <p className="adm-help">Se abre una página segura de Stripe. Ni esta web ni Nodaria ven los datos completos de tu tarjeta o cuenta.</p>}
        </section>
      )}

      {m && m.payments.length > 0 && (
        <section className="adm-card" style={{ marginTop: 18, maxWidth: 640 }}>
          <h2>Últimos cobros</h2>
          <table className="adm-table"><tbody>
            {m.payments.map((p, i) => (
              <tr key={i}><td>{dia(p.at)}</td><td>{euros(p.amount, p.currency)}</td><td>{PAGO[p.status]}</td></tr>
            ))}
          </tbody></table>
        </section>
      )}
    </>
  );
}
