import { estadoRedes, renovarInstagram, leerAuto } from '@/lib/redes';
import { siguientePrenda, candidatas, fotosDe, nombreDia, ahoraMadrid, prendasLook } from '@/lib/auto-redes';
import { siguienteDeCola, listarCola, prendasDe, etiqueta } from '@/lib/contenido';
import { iaConfigurada } from '@/lib/ia';
import { productImg } from '@/lib/data';
import { siteUrl } from '@/lib/seo';
import { desconectarRed, guardarAutomatico, elegirSiguiente, saltarPrenda, restablecerExcluidas, publicarAhora } from './actions';
import BotonEnviar from '@/components/admin/BotonEnviar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Redes sociales · Panel EUREKA' };

const fecha = (iso: string) => new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const NOMBRE = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' } as const;

export default async function RedesPage({ searchParams }: { searchParams: { ok?: string; err?: string; aviso?: string; hecho?: string; fallo?: string } }) {
  await renovarInstagram();
  const e = await estadoRedes();
  const auto = await leerAuto();
  const [prox, lista, look, deCola, cola] = await Promise.all([siguientePrenda(auto), candidatas(auto), prendasLook(auto), siguienteDeCola(), listarCola()]);
  const enCola = cola.filter((x) => x.estado === 'listo' || x.estado === 'procesando').length;
  const relleno = auto.relleno || 'look';
  const nombreCola = deCola ? etiqueta(deCola, await prendasDe(deCola.productos)) : '';
  const hoy = ahoraMadrid();
  const conectadas = { instagram: !!e.instagram && !e.instagram.caducada, tiktok: !!e.tiktok && !e.tiktok.caducada };
  const proxDia = (() => {
    if (!auto.activo || !auto.dias.length) return null;
    for (let i = 0; i < 8; i++) {
      const d = ((hoy.dia - 1 + i) % 7) + 1;
      if (!auto.dias.includes(d)) continue;
      if (i === 0 && (auto.ultimoDia === hoy.fecha || hoy.hora > 22)) continue;
      return i === 0 ? (hoy.hora >= auto.hora ? 'hoy, en unos minutos' : `hoy a las ${auto.hora}:00`) : i === 1 ? `mañana a las ${auto.hora}:00` : `el ${nombreDia(d)} a las ${auto.hora}:00`;
    }
    return null;
  })();
  const base = siteUrl();
  return (
    <>
      <div className="adm-h"><div><h1>Redes sociales</h1><p>Conecta las cuentas una vez. Cada día la web publica sola una prenda (apartado «Publicación automática»); también puedes publicar una concreta desde su ficha, en «Publicar en redes».</p></div></div>
      {searchParams.ok && <div className="adm-ok">✓ {searchParams.ok === 'meta' ? 'Facebook conectado.' : searchParams.ok === 'instagram' ? 'Instagram conectado.' : searchParams.ok === 'auto' ? 'Publicación automática guardada.' : 'TikTok conectado.'}</div>}
      {searchParams.hecho && <div className="adm-ok">✓ {searchParams.hecho}</div>}
      {searchParams.fallo && <div className="adm-tag warn" style={{ display: 'block', padding: '10px 14px', marginBottom: 14 }}>{searchParams.fallo}</div>}
      {searchParams.aviso && <div className="adm-tag warn" style={{ display: 'block', padding: '10px 14px', marginBottom: 14 }}>{searchParams.aviso}</div>}
      {searchParams.err && <div className="adm-tag warn" style={{ display: 'block', padding: '10px 14px', marginBottom: 14 }}>No se ha podido conectar: {searchParams.err}</div>}

      <section className="adm-card auto-redes" id="auto">
        <h2>🤖 Publicación automática</h2>
        <p className="adm-help">
          {auto.activo
            ? <>Activada. {proxDia ? <>Próxima publicación: <b>{proxDia}</b>.</> : 'No hay ningún día marcado.'} Sale lo primero de tu <a href="/admin/redes/contenido">📲 contenido para redes</a> ({enCola} en cola); si no hay nada, {relleno === 'look' ? 'un post con 3–4 prendas' : relleno === 'prenda' ? 'una prenda' : 'no se publica'}. {iaConfigurada() ? 'La IA escribe el texto con el estilo de tu Instagram' : <>El texto sale de una plantilla (con <code>ANTHROPIC_API_KEY</code> lo escribiría la IA con tu estilo)</>}. Te llega un email con el enlace.</>
            : <>Desactivada. Actívala y cada día se publicará lo que subas en <a href="/admin/redes/contenido">📲 Contenido redes</a> (vídeos y fotos) o, si no hay nada, un post con varias prendas.</>}
        </p>
        <form action={guardarAutomatico} className="auto-form">
          <label className="auto-on"><input type="checkbox" name="activo" defaultChecked={auto.activo} /> <b>Publicar sola cada día</b></label>
          <label>A las
            <select name="hora" defaultValue={auto.hora}>{Array.from({ length: 14 }, (_, i) => i + 8).map((h) => <option key={h} value={h}>{h}:00</option>)}</select>
          </label>
          <fieldset><legend>Días</legend>
            {[1, 2, 3, 4, 5, 6, 7].map((d) => <label key={d}><input type="checkbox" name="dias" value={d} defaultChecked={auto.dias.includes(d)} /> {nombreDia(d).slice(0, 3)}</label>)}
          </fieldset>
          <label>Si no hay nada en la cola
            <select name="relleno" defaultValue={relleno}>
              <option value="look">Post con 3–4 prendas</option>
              <option value="prenda">Una prenda</option>
              <option value="nada">No publicar</option>
            </select>
          </label>
          <fieldset><legend>Dónde</legend>
            <label><input type="checkbox" name="redes" value="instagram" defaultChecked={auto.redes.includes('instagram')} /> Instagram{!conectadas.instagram && <small> (sin conectar)</small>}</label>
            <label><input type="checkbox" name="redes" value="tiktok" defaultChecked={auto.redes.includes('tiktok')} /> TikTok <small>{conectadas.tiktok ? '(borrador: se confirma en la app)' : '(sin conectar)'}</small></label>
          </fieldset>
          <button className="btn-sm gold">Guardar</button>
        </form>

        <div className="auto-prox">
          <h3>Lo próximo que sale</h3>
          {deCola ? (
            <div className="auto-prenda">
              {deCola.piezas[0]?.tipo === 'foto' ? <img src={productImg(deCola.piezas[0].src, 160, 200)} alt="" /> : deCola.piezas[0]?.tipo === 'video' && deCola.piezas[0].frames[0] ? <img src={`/redes/video/${deCola.id}/${deCola.piezas[0].frames[0]}`} alt="" /> : <span className="cc-prep">🎬</span>}
              <div>
                <b>📲 {nombreCola}</b>
                <p className="adm-help">De tu contenido para redes. <a href="/admin/redes/contenido">Ver o cambiar el texto</a></p>
                <div className="redes-btns"><form action={publicarAhora}><BotonEnviar className="btn-sm gold" pendiente="Empezando…">Publicar ahora</BotonEnviar></form></div>
              </div>
            </div>
          ) : relleno === 'look' && look.length >= 2 ? (
            <div className="auto-prenda">
              <div className="auto-look">{look.map((p) => <img key={p.id} src={productImg(fotosDe(p)[0], 120, 150)} alt={p.name} title={p.name} />)}</div>
              <div>
                <b>Post de {look.length} prendas</b>
                <p className="adm-help">{look.map((p) => p.name).join(' · ')}. No hay nada en tu <a href="/admin/redes/contenido">contenido para redes</a>, así que sale esto.</p>
                <div className="redes-btns"><form action={publicarAhora}><BotonEnviar className="btn-sm gold" pendiente="Empezando…">Publicar ahora</BotonEnviar></form>{prox && <form action={saltarPrenda.bind(null, prox.id)}><button className="btn-sm ghost" title="No publicar la primera en automático">Saltar «{prox.name}»</button></form>}</div>
              </div>
            </div>
          ) : relleno === 'nada' ? <p className="adm-help">No hay nada en tu <a href="/admin/redes/contenido">contenido para redes</a>: hasta que subas algo, no se publica.</p> : prox ? (
            <div className="auto-prenda">
              <img src={productImg(fotosDe(prox)[0], 160, 200)} alt="" />
              <div>
                <b>{prox.name}</b> · {(prox.price / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })}
                <p className="adm-help">{fotosDe(prox).length} foto(s){auto.siguiente === prox.id ? ' · elegida por ti' : ''}. <a href={`/admin/productos/${prox.id}`}>Ver ficha</a></p>
                <div className="redes-btns">
                  <form action={publicarAhora}><BotonEnviar className="btn-sm gold" pendiente="Publicando… (hasta 1 min)">Publicar ahora</BotonEnviar></form>
                  <form action={saltarPrenda.bind(null, prox.id)}><button className="btn-sm ghost" title="No publicar esta prenda en automático">Saltar esta prenda</button></form>
                </div>
              </div>
            </div>
          ) : <p className="adm-help">No hay prendas para publicar: necesitan foto subida, precio y stock.</p>}
          {!deCola && relleno !== 'nada' && lista.length > 1 && (
            <form action={elegirSiguiente} className="auto-elegir">
              <label>{relleno === 'look' ? 'Que salga sí o sí en el próximo' : 'Elegir otra para la próxima'}
                <select name="id" defaultValue={auto.siguiente || ''}>
                  <option value="">— que la elija la web —</option>
                  {lista.slice().sort((a, b) => a.name.localeCompare(b.name, 'es')).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <button className="btn-sm ghost">Elegir</button>
            </form>
          )}
          {(auto.excluidos?.length || 0) > 0 && (
            <form action={restablecerExcluidas}><p className="adm-help">{auto.excluidos!.length} prenda(s) saltadas no salen en automático. <button className="linklike">Volver a incluirlas</button></p></form>
          )}
        </div>
      </section>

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
                <td><a href={x.productId.startsWith('cola:') ? '/admin/redes/contenido' : x.productId.startsWith('look:') ? (x.prendas?.[0] ? `/admin/productos/${x.prendas[0]}` : '/admin/redes') : `/admin/productos/${x.productId}`}>{x.producto}</a>{x.auto && <small className="adm-help" title="Publicación automática"> 🤖</small>}</td>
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
