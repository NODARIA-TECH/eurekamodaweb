'use client';
// «Publicar en redes» en la ficha: misma publicación (fotos + texto) en Instagram, Facebook y TikTok.
import { useState } from 'react';
import type { ResultadoIA } from '@/lib/ia';
import type { ResultadoRed } from '@/lib/redes';
import { productImg } from '@/lib/data';

type Red = 'instagram' | 'facebook' | 'tiktok';
const NOMBRE: Record<Red, string> = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' };

type Props = {
  fotos: string[];
  disponibles: Record<Red, boolean>;
  iaActiva: boolean;
  generar: () => Promise<ResultadoIA>;
  publicar: (fotos: string[], texto: string, redes: Red[]) => Promise<{ ok: boolean; error?: string; resultados?: ResultadoRed[] }>;
  historial: { at: string; red: Red; ok: boolean; url?: string; error?: string }[];
};

export default function PublicarRedes({ fotos, disponibles, iaActiva, generar, publicar, historial }: Props) {
  const [sel, setSel] = useState<string[]>(fotos.slice(0, 10));
  const [redes, setRedes] = useState<Red[]>((Object.keys(disponibles) as Red[]).filter((r) => disponibles[r]));
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState<'' | 'ia' | 'publicando'>('');
  const [error, setError] = useState('');
  const [res, setRes] = useState<ResultadoRed[] | null>(null);
  const ninguna = !Object.values(disponibles).some(Boolean);

  const alternar = <T,>(lista: T[], x: T) => (lista.includes(x) ? lista.filter((y) => y !== x) : [...lista, x]);

  async function conIA() {
    setEstado('ia'); setError('');
    const r = await generar().catch((e) => ({ ok: false as const, error: String(e?.message || e) }));
    setEstado('');
    if (r.ok) setTexto(r.caption || r.descripcion); else setError(r.error);
  }

  async function enviar() {
    if (!confirm(`¿Publicar ahora en ${redes.map((r) => NOMBRE[r]).join(', ')}?`)) return;
    setEstado('publicando'); setError(''); setRes(null);
    const r = await publicar(sel, texto, redes).catch((e) => ({ ok: false, error: String(e?.message || e) } as { ok: boolean; error?: string; resultados?: ResultadoRed[] }));
    setEstado('');
    if (!r.ok) setError(r.error || 'No se ha podido publicar.'); else setRes(r.resultados || []);
  }

  if (!fotos.length) return <p className="adm-help">Sube fotos a la prenda para poder publicarla en redes.</p>;

  return (
    <div className="pr">
      {ninguna && <p className="adm-help">Todavía no hay ninguna red conectada: hazlo en <a href="/admin/redes">Panel → Redes</a>.</p>}
      <div className="pr-fotos">
        {fotos.map((f, i) => (
          <button type="button" key={f} className={sel.includes(f) ? 'on' : ''} onClick={() => setSel(alternar(sel, f))} aria-pressed={sel.includes(f)}>
            <img src={productImg(f, 160, 200)} alt="" />
            {sel.includes(f) && <i>{sel.indexOf(f) + 1}</i>}
            {i === 0 && <small>principal</small>}
          </button>
        ))}
      </div>
      <p className="adm-help">Toca las fotos para elegirlas (el número es el orden; máximo 10). Se recortan a formato 4:5.</p>
      <label className="pr-texto">Texto de la publicación
        <textarea rows={6} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe el texto o pulsa «Escribir con IA»" />
      </label>
      {iaActiva && <button type="button" className="btn-sm ghost" onClick={conIA} disabled={!!estado}>{estado === 'ia' ? 'Mirando las fotos…' : '✨ Escribir texto con IA'}</button>}
      <div className="pr-redes">
        {(Object.keys(NOMBRE) as Red[]).filter((r) => r !== 'facebook' || disponibles.facebook).map((r) => (
          <label key={r} className={disponibles[r] ? '' : 'off'}>
            <input type="checkbox" disabled={!disponibles[r]} checked={redes.includes(r)} onChange={() => setRedes(alternar(redes, r))} /> {NOMBRE[r]}
            {!disponibles[r] && <small> (sin conectar)</small>}
            {r === 'tiktok' && disponibles[r] && <small> (llega como borrador)</small>}
          </label>
        ))}
      </div>
      <button type="button" className="btn-sm gold" onClick={enviar} disabled={!!estado || !sel.length || !texto.trim() || !redes.length}>
        {estado === 'publicando' ? 'Publicando… (puede tardar un minuto)' : 'Publicar en redes'}
      </button>
      {error && <p className="adm-err">{error}</p>}
      {res && (
        <ul className="pr-res">
          {res.map((x) => (
            <li key={x.red} className={x.ok ? 'ok' : 'mal'}>
              <b>{NOMBRE[x.red]}:</b> {x.ok ? <>✓ publicado{x.url && <> · <a href={x.url} target="_blank" rel="noopener noreferrer">ver</a></>}{x.nota && <> · {x.nota}</>}</> : <>✗ {x.error}</>}
            </li>
          ))}
        </ul>
      )}
      {historial.length > 0 && (
        <details className="stk-hist">
          <summary>Publicaciones de esta prenda ({historial.length})</summary>
          <ul className="pr-res">
            {historial.map((h, i) => (
              <li key={i} className={h.ok ? 'ok' : 'mal'}>
                {new Date(h.at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })} · <b>{NOMBRE[h.red]}</b> {h.ok ? (h.url ? <a href={h.url} target="_blank" rel="noopener noreferrer">✓ ver</a> : '✓') : `✗ ${h.error}`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
