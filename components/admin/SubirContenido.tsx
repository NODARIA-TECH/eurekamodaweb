'use client';
// Subir contenido para redes (pensado para el móvil): vídeos y/o fotos, qué prendas salen y una nota.
// Los archivos suben por trozos (lib/upload-client.ts); al terminar se mete todo en la cola.
import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { uploadFile, UploadError } from '@/lib/upload-client';
import { crearContenido, reescribir, publicarYa } from '@/app/admin/(panel)/redes/contenido/actions';

type Prenda = { id: string; name: string; price: number; thumb: string };
type Archivo = { file: File; url: string; video: boolean; progreso: number; error?: string };
const eur = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
const esVideo = (f: File) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name);

export default function SubirContenido({ prendas, max = 10 }: { prendas: Prenda[]; max?: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [archivos, setArchivos] = useState<Archivo[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [buscar, setBuscar] = useState('');
  const [nota, setNota] = useState('');
  const [estado, setEstado] = useState<'' | 'subiendo' | 'guardando' | 'hecho'>('');
  const [error, setError] = useState('');

  const filtradas = useMemo(() => {
    const q = buscar.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const l = q ? prendas.filter((p) => p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q)) : prendas;
    return l.slice(0, 60);
  }, [buscar, prendas]);

  function añadir(files: FileList | null) {
    if (!files) return;
    const nuevos = Array.from(files).filter((f) => esVideo(f) || f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name))
      .map((file) => ({ file, url: URL.createObjectURL(file), video: esVideo(file), progreso: 0 }));
    setArchivos((a) => [...a, ...nuevos].slice(0, max));
    setEstado(''); setError('');
  }
  const quitar = (i: number) => setArchivos((a) => a.filter((_, j) => j !== i));
  const mover = (i: number, d: -1 | 1) => setArchivos((a) => { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return a; [b[i], b[j]] = [b[j], b[i]]; return b; });
  const alternar = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 6 ? s : [...s, id]));

  async function enviar() {
    if (!archivos.length) return setError('Elige al menos un vídeo o una foto.');
    setError(''); setEstado('subiendo');
    const piezas: ({ tipo: 'foto'; src: string } | { tipo: 'video'; subida: string })[] = [];
    for (let i = 0; i < archivos.length; i++) {
      const a = archivos[i];
      try {
        const r = await uploadFile(a.file, {
          endpoint: a.video ? '/admin/api/video' : undefined,
          onProgress: (f) => setArchivos((l) => l.map((x, j) => (j === i ? { ...x, progreso: f } : x))),
        });
        if (a.video && r.video) piezas.push({ tipo: 'video', subida: r.video });
        else if (!a.video && r.src) piezas.push({ tipo: 'foto', src: r.src });
        else throw new UploadError('El servidor no ha devuelto el archivo.');
      } catch (e: any) {
        setArchivos((l) => l.map((x, j) => (j === i ? { ...x, error: e?.message || 'Error al subir' } : x)));
        setEstado(''); setError(`No se ha podido subir «${a.file.name}»: ${e?.message || e}`);
        return;
      }
    }
    setEstado('guardando');
    const r = await crearContenido({ piezas, productos: sel, nota });
    if (!r.ok) { setEstado(''); setError(r.error || 'No se ha podido guardar.'); return; }
    archivos.forEach((a) => URL.revokeObjectURL(a.url));
    setArchivos([]); setSel([]); setNota(''); setBuscar(''); setEstado('hecho');
    router.refresh();
  }

  const ocupado = estado === 'subiendo' || estado === 'guardando';
  return (
    <div className="sc">
      <input ref={input} type="file" accept="video/*,image/*" multiple hidden onChange={(e) => { añadir(e.target.files); e.target.value = ''; }} />
      <button type="button" className="sc-elegir" onClick={() => input.current?.click()} disabled={ocupado || archivos.length >= max}>
        <span>🎬 📷</span><b>{archivos.length ? 'Añadir más' : 'Elegir vídeos o fotos'}</b><small>Hasta {max}. Si eliges varios, sale como carrusel (el orden es el de aquí).</small>
      </button>

      {archivos.length > 0 && (
        <ul className="sc-lista">
          {archivos.map((a, i) => (
            <li key={a.url} className={a.error ? 'mal' : ''}>
              {a.video ? <video src={a.url} muted playsInline preload="metadata" /> : <img src={a.url} alt="" />}
              <span className="sc-num">{i + 1}</span>
              {a.video && <span className="sc-tipo">vídeo</span>}
              {estado === 'subiendo' && <span className="sc-barra"><i style={{ width: `${Math.round(a.progreso * 100)}%` }} /></span>}
              {!ocupado && (
                <span className="sc-acc">
                  <button type="button" onClick={() => mover(i, -1)} aria-label="Antes">◀</button>
                  <button type="button" onClick={() => quitar(i)} aria-label="Quitar">✕</button>
                  <button type="button" onClick={() => mover(i, 1)} aria-label="Después">▶</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="sc-campo">
        <label htmlFor="sc-buscar">¿Qué prendas salen? <small>(opcional, hasta 6: la IA las nombra con su precio)</small></label>
        {sel.length > 0 && (
          <div className="sc-sel">
            {sel.map((id) => { const p = prendas.find((x) => x.id === id); return p && <button type="button" key={id} onClick={() => alternar(id)}>{p.name} ✕</button>; })}
          </div>
        )}
        <input id="sc-buscar" type="search" placeholder="Buscar prenda…" value={buscar} onChange={(e) => setBuscar(e.target.value)} disabled={ocupado} />
        <div className="sc-prendas">
          {filtradas.map((p) => (
            <label key={p.id} className={sel.includes(p.id) ? 'on' : ''}>
              <input type="checkbox" checked={sel.includes(p.id)} onChange={() => alternar(p.id)} disabled={ocupado} />
              <img src={p.thumb} alt="" loading="lazy" />
              <span>{p.name}<small>{eur(p.price)}</small></span>
            </label>
          ))}
          {!filtradas.length && <p className="adm-help">No encuentro esa prenda.</p>}
        </div>
      </div>

      <div className="sc-campo">
        <label htmlFor="sc-nota">¿Quieres contar algo? <small>(opcional)</small></label>
        <textarea id="sc-nota" rows={2} maxLength={500} placeholder="Ej.: Nueva colección de fiesta · Últimas tallas · Look para Nochevieja…" value={nota} onChange={(e) => setNota(e.target.value)} disabled={ocupado} />
      </div>

      {error && <p className="adm-err">{error}</p>}
      {estado === 'hecho' && <p className="adm-ok">✓ Añadido a la cola. Se está preparando (vídeo y texto): lo verás abajo en un momento.</p>}
      <button type="button" className="btn-sm gold sc-enviar" onClick={enviar} disabled={ocupado || !archivos.length}>
        {estado === 'subiendo' ? 'Subiendo…' : estado === 'guardando' ? 'Guardando…' : 'Añadir a la cola'}
      </button>
    </div>
  );
}

/** Botones de un elemento de la cola que esperan al servidor (reescribir con IA, publicar ya). */
export function AccionesItem({ id, ia, publicable }: { id: string; ia: boolean; publicable: boolean }) {
  const router = useRouter();
  const [pend, empezar] = useTransition();
  const [msg, setMsg] = useState('');
  return (
    <>
      {ia && (
        <button type="button" className="btn-sm ghost" disabled={pend} onClick={() => empezar(async () => { setMsg(''); const r = await reescribir(id); if (r.error) setMsg(r.error); router.refresh(); })}>
          {pend ? 'Escribiendo…' : '✨ Reescribir con IA'}
        </button>
      )}
      {publicable && (
        <button type="button" className="btn-sm gold" disabled={pend} onClick={() => {
          if (!confirm('¿Publicar esto ahora en las redes marcadas?')) return;
          empezar(async () => { setMsg(''); const r = await publicarYa(id); if (r.error) setMsg(r.error); router.refresh(); });
        }}>
          Publicar ahora
        </button>
      )}
      {msg && <p className="adm-err" style={{ width: '100%' }}>{msg}</p>}
    </>
  );
}
