import Link from 'next/link';
import { listarCola, prendasDe, etiqueta, hayFfmpeg, type ItemCola } from '@/lib/contenido';
import { listProducts, shownInShop } from '@/lib/store';
import { productImg } from '@/lib/data';
import { iaConfigurada } from '@/lib/ia';
import { leerAuto, estadoRedes } from '@/lib/redes';
import { fotosDe, nombreDia } from '@/lib/auto-redes';
import SubirContenido, { AccionesItem } from '@/components/admin/SubirContenido';
import { Refresco } from '@/components/admin/ChatResponder';
import ConfirmSubmit from '@/components/admin/ConfirmSubmit';
import { guardarTexto, ponerPrimero, borrar } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Contenido para redes · Panel EUREKA' };

const fecha = (iso: string) => new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const ESTADO: Record<ItemCola['estado'], { t: string; c: string }> = {
  procesando: { t: 'Preparando…', c: 'ia' },
  listo: { t: 'En cola', c: 'tu' },
  publicando: { t: 'Publicando…', c: 'ia' },
  publicado: { t: 'Publicado', c: 'ok' },
  error: { t: 'Con error', c: 'esp' },
};

function Miniaturas({ it }: { it: ItemCola }) {
  return (
    <div className="cc-mini">
      {it.piezas.map((p, i) => p.tipo === 'foto'
        ? <img key={i} src={productImg(p.src, 160, 200)} alt="" />
        : p.archivo
          ? <video key={i} src={`/redes/video/${it.id}/${p.archivo}`} poster={p.frames[0] ? `/redes/video/${it.id}/${p.frames[0]}` : undefined} controls playsInline preload="none" />
          : <span key={i} className="cc-prep">🎬<small>preparando</small></span>)}
    </div>
  );
}

export default async function ContenidoPage() {
  const [cola, productos, auto, redes] = await Promise.all([listarCola(), listProducts(), leerAuto(), estadoRedes()]);
  const prendas = productos.filter(shownInShop).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .map((p) => ({ id: p.id, name: p.name, price: p.price, thumb: productImg(fotosDe(p)[0] || p.image, 80, 100) }));
  const pendientes = cola.filter((x) => x.estado !== 'publicado');
  const publicados = cola.filter((x) => x.estado === 'publicado').sort((a, b) => (b.publicado || '').localeCompare(a.publicado || '')).slice(0, 12);
  const nombres = new Map<string, string>();
  for (const it of cola) nombres.set(it.id, etiqueta(it, await prendasDe(it.productos)));
  const ocupado = cola.some((x) => x.estado === 'procesando' || x.estado === 'publicando');
  const sinRed = !redes.instagram && !redes.tiktok;
  const primero = pendientes.find((x) => x.estado === 'listo');

  return (
    <>
      {ocupado && <Refresco cada={8000} />}
      <div className="adm-h">
        <div>
          <h1>📲 Contenido para redes</h1>
          <p>Sube vídeos o fotos como los que publicas en Instagram. La IA escribe el texto con tu estilo y {auto.activo ? <>cada día ({auto.dias.map((d) => nombreDia(d).slice(0, 3)).join(', ')}, a las {auto.hora}:00) se publica lo primero de la cola</> : <>se publica cuando pulses «Publicar ahora» (o cada día si activas la <Link href="/admin/redes#auto">publicación automática</Link>)</>}.</p>
        </div>
      </div>
      {sinRed && <div className="adm-tag warn" style={{ display: 'block', padding: '10px 14px', marginBottom: 14 }}>Aún no hay ninguna red conectada: hazlo en <Link href="/admin/redes">Panel → Redes</Link>. Mientras, puedes ir llenando la cola.</div>}
      {!hayFfmpeg() && <div className="adm-tag warn" style={{ display: 'block', padding: '10px 14px', marginBottom: 14 }}>El servidor no tiene <b>ffmpeg</b>: los vídeos se publican tal cual (MP4/MOV) y la IA no puede verlos. Para instalarlo: <code>sudo apt install -y ffmpeg</code> y <code>npm run actualizar</code>.</div>}

      <section className="adm-card">
        <h2>Subir nuevo</h2>
        <SubirContenido prendas={prendas} />
      </section>

      <section className="adm-card">
        <h2>En cola ({pendientes.length})</h2>
        {!pendientes.length && <p className="adm-help">No hay nada en la cola. {auto.relleno === 'nada' ? 'Hasta que subas algo no se publicará nada.' : `Mientras esté vacía, la web publicará ${auto.relleno === 'prenda' ? 'una prenda' : 'un post con 3–4 prendas'} cada día.`}</p>}
        <ul className="cc-cola">
          {pendientes.map((it) => (
            <li key={it.id} className={it === primero ? 'prox' : ''}>
              <div className="cc-cab">
                <span className={`mj-est ${ESTADO[it.estado].c}`}>{it === primero ? 'Lo próximo que sale' : ESTADO[it.estado].t}</span>
                <b>{nombres.get(it.id)}</b>
                <small className="adm-help">subido {fecha(it.creado)}</small>
              </div>
              <Miniaturas it={it} />
              {it.aviso && <p className="adm-help">⚠️ {it.aviso}</p>}
              {it.error && <p className="adm-err">{it.error}</p>}
              {it.nota && <p className="adm-help">Nota: «{it.nota}»</p>}
              {it.estado === 'procesando' ? <p className="adm-help">Preparando el vídeo y escribiendo el texto… (se actualiza solo)</p> : (
                <form action={guardarTexto.bind(null, it.id)} className="cc-texto">
                  <label>Texto de la publicación {it.textoIA ? <small>(escrito por la IA{it.editado ? ', retocado por ti' : ''})</small> : <small>{it.editado ? '(escrito por ti)' : '(plantilla)'}</small>}
                    <textarea name="texto" rows={7} defaultValue={it.texto || ''} maxLength={2200} />
                  </label>
                  <button className="btn-sm ghost">Guardar texto</button>
                </form>
              )}
              <div className="redes-btns cc-acc">
                <AccionesItem id={it.id} ia={iaConfigurada() && it.estado !== 'procesando' && it.estado !== 'publicando'} publicable={it.estado === 'listo' || it.estado === 'error'} />
                {it !== primero && it.estado === 'listo' && <form action={ponerPrimero.bind(null, it.id)}><button className="btn-sm ghost">Que salga lo próximo</button></form>}
                {it.estado !== 'publicando' && <form action={borrar.bind(null, it.id)}><ConfirmSubmit className="btn-sm ghost" message="¿Quitar esto de la cola? Se borran el vídeo y las fotos subidas aquí.">Quitar</ConfirmSubmit></form>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {publicados.length > 0 && (
        <section className="adm-card">
          <h2>Publicado</h2>
          <ul className="cc-cola pub">
            {publicados.map((it) => (
              <li key={it.id}>
                <div className="cc-cab"><span className="mj-est ok">Publicado {fecha(it.publicado!)}</span><b>{nombres.get(it.id)}</b></div>
                <Miniaturas it={it} />
                <p className="adm-help">{(it.resultados || []).map((r) => <span key={r.red}>{r.red === 'instagram' ? 'Instagram' : r.red === 'tiktok' ? 'TikTok' : 'Facebook'}: {r.ok ? (r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer">✓ ver</a> : '✓ borrador en la app') : `✗ ${r.error}`} · </span>)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
