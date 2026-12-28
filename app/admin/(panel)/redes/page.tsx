import { estadoRedes, renovarInstagram } from '@/lib/redes';
import { siteUrl } from '@/lib/seo';
import { desconectarRed } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Redes sociales · Panel EUREKA' };

const fecha = (iso: string) => new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const NOMBRE = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' } as const;

export default async function RedesPage({ searchParams }: { searchParams: { ok?: string; err?: string; aviso?: string } }) {
  await renovarInstagram();
  const e = await estadoRedes();
  const base = siteUrl();
  return (
    <>
      <div className="adm-h"><div><h1>Redes sociales</h1><p>Conecta las cuentas una vez y publica cada prenda en Instagram y TikTok desde su ficha («Publicar en redes»).</p></div></div>
      {searchParams.ok && <div className="adm-ok">✓ {searchParams.ok === 'meta' ? 'Facebook conectado.' : searchParams.ok === 'instagram' ? 'Instagram conectado.' : 'TikTok conectado.'}</div>}
      {searchParams.aviso && <div className="adm-tag warn" style={{ display: 'block', padding: '10px 14px', marginBottom: 14 }}>{searchParams.aviso}</div>}
      {searchParams.err && <div className="adm-tag warn" style={{ display: 'block', padding: '10px 14px', marginBottom: 14 }}>No se ha podido conectar: {searchParams.err}</div>}

      <div className="redes-grid">
        <section className="adm-card">
          <h2>Instagram</h2>
          {e.instagram ? (
            <>
              <p>✓ Cuenta: <b>@{e.instagram.usuario}</b>{e.instagram.caducada ? ' — la conexión ha caducado, vuelve a conectar' : ''}</p>
              <p className="adm-help">Conectado el {fecha(e.instagram.conectado)}{e.instagram.via === 'facebook' ? ' (a través de la página de Facebook)' : e.instagram.via === 'unificado' ? ' (inicio de sesión de Meta)' : ''}. Se publica directamente en el perfil.</p>
              <div className="redes-btns">
                <a className="btn-sm ghost" href={e.instagram.via === 'facebook' ? '/admin/redes/meta/conectar' : '/admin/redes/instagram/conectar'}>Volver a conectar</a>
                {e.instagram.via !== 'facebook' && <form action={desconectarRed.bind(null, 'instagram')}><button className="btn-sm ghost">Desconectar</button></form>}
              </div>
            </>
          ) : e.instagramApp ? (
            <>
              <p>Pulsa el botón y entra con la cuenta de Instagram de EUREKA (tiene que ser cuenta profesional). Acepta los permisos.</p>
              <a className="btn-sm gold" href="/admin/redes/instagram/conectar">Conectar con Instagram</a>
            </>
          ) : (
            <p className="adm-help">Falta poner en el .env del servidor <code>META_APP_ID</code>, <code>META_APP_SECRET</code> y <code>META_IG_CONFIG_ID</code> (app de Meta con «Unified login»). Dirección de vuelta que hay que darle a Meta: <code>{base}/admin/redes/instagram/callback</code></p>
          )}
        </section>

        <section className="adm-card">
          <h2>TikTok</h2>
          {e.tiktok ? (
            <>
              <p>✓ Cuenta: <b>{e.tiktok.nombre}</b>{e.tiktok.caducada ? ' — la conexión ha caducado, vuelve a conectar' : ''}</p>
              <p className="adm-help">Las publicaciones llegan como <b>borrador</b> a la app de TikTok: ábrela, revisa y confirma (puedes añadir música).</p>
              <div className="redes-btns">
                <a className="btn-sm ghost" href="/admin/redes/tiktok/conectar">Volver a conectar</a>
                <form action={desconectarRed.bind(null, 'tiktok')}><button className="btn-sm ghost">Desconectar</button></form>
              </div>
            </>
          ) : e.tiktokApp ? (
            <>
              <p>Pulsa el botón y entra con la cuenta de TikTok de EUREKA.</p>
              <a className="btn-sm gold" href="/admin/redes/tiktok/conectar">Conectar con TikTok</a>
            </>
          ) : (
            <p className="adm-help">Falta crear la app de TikTok y poner <code>TIKTOK_CLIENT_KEY</code> y <code>TIKTOK_CLIENT_SECRET</code> en el .env. Dirección de vuelta: <code>{base}/admin/redes/tiktok/callback</code></p>
          )}
        </section>
        {(e.facebook || e.metaApp) && (
        <section className="adm-card">
          <h2>Facebook <small className="adm-help">(opcional)</small></h2>
          {e.facebook ? (
            <>
              <p>✓ Página de Facebook: <b>{e.facebook.pagina}</b></p>
              <p className="adm-help">Conectado el {fecha(e.facebook.conectado)}.</p>
              <div className="redes-btns">
                <a className="btn-sm ghost" href="/admin/redes/meta/conectar">Volver a conectar</a>
                <form action={desconectarRed.bind(null, 'meta')}><button className="btn-sm ghost">Desconectar</button></form>
              </div>
            </>
          ) : e.metaApp ? (
            <>
              <p>Pulsa el botón y entra con la cuenta de Facebook que administra la página de EUREKA. Acepta todos los permisos.</p>
              <a className="btn-sm gold" href="/admin/redes/meta/conectar">Conectar con Facebook</a>
            </>
          ) : (
            <p className="adm-help">Falta crear la app de Meta y poner <code>META_APP_ID</code> y <code>META_APP_SECRET</code> en el .env del servidor. Dirección de vuelta que hay que darle a Meta: <code>{base}/admin/redes/meta/callback</code></p>
          )}
        </section>
        )}

      </div>

      <section className="adm-card" style={{ marginTop: 18 }}>
        <h2>Últimas publicaciones</h2>
        {e.publicaciones.length ? (
          <table className="adm-table"><tbody>
            {e.publicaciones.map((x, i) => (
              <tr key={i}>
                <td>{fecha(x.at)}</td>
                <td><a href={`/admin/productos/${x.productId}`}>{x.producto}</a></td>
                <td>{NOMBRE[x.red]}</td>
                <td>{x.ok ? (x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer">✓ Ver</a> : '✓') : <span className="adm-err">✗ {x.error}</span>}</td>
              </tr>
            ))}
          </tbody></table>
        ) : <p className="adm-help">Todavía no se ha publicado nada desde la web.</p>}
      </section>
    </>
  );
}
