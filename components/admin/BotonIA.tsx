'use client';
// ✨ Escribir con IA: mira las fotos de la prenda y escribe la descripción (y el texto para redes).
import { useRef, useState } from 'react';
import type { ResultadoIA } from '@/lib/ia';

type Props = {
  configurada: boolean;
  generar: () => Promise<ResultadoIA>;
  // Ficha: rellena el cuadro del formulario (se guarda al pulsar Guardar). Móvil: ya viene guardada.
  rellenarCampo?: string;
  guardada?: boolean;
  onHecho?: (r: Extract<ResultadoIA, { ok: true }>) => void;
};

export default function BotonIA({ configurada, generar, rellenarCampo, guardada, onHecho }: Props) {
  const [estado, setEstado] = useState<'' | 'pensando' | 'ok' | 'error'>('');
  const [r, setR] = useState<ResultadoIA | null>(null);
  const [copiado, setCopiado] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  async function pulsar() {
    setEstado('pensando'); setCopiado(false);
    const res = await generar().catch((e) => ({ ok: false as const, error: String(e?.message || e) }));
    setR(res);
    if (!res.ok) return setEstado('error');
    setEstado('ok');
    if (rellenarCampo) {
      const ta = raiz.current?.closest('form')?.querySelector<HTMLTextAreaElement>(`textarea[name="${rellenarCampo}"]`);
      if (ta) { ta.value = res.descripcion; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.classList.add('ia-nuevo'); setTimeout(() => ta.classList.remove('ia-nuevo'), 1600); }
    }
    onHecho?.(res);
  }

  async function copiar(t: string) {
    try { await navigator.clipboard.writeText(t); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch {}
  }

  if (!configurada) return <p className="adm-help ia-off">✨ La descripción automática con IA está lista, pero falta activar la clave <code>ANTHROPIC_API_KEY</code> en el servidor.</p>;

  return (
    <div className="ia" ref={raiz}>
      <button type="button" className="btn-sm gold ia-btn" onClick={pulsar} disabled={estado === 'pensando'}>
        {estado === 'pensando' ? <><span className="ia-spin" /> Mirando las fotos…</> : <>✨ {estado === 'ok' ? 'Escribir otra versión' : 'Escribir descripción con IA'}</>}
      </button>
      {estado === 'error' && r && !r.ok && <p className="adm-err">{r.error}</p>}
      {estado === 'ok' && r?.ok && (
        <div className="ia-res">
          <p className="ia-ok">{guardada ? '✓ Descripción escrita y guardada.' : '✓ Descripción escrita en el cuadro. Revísala y pulsa «Guardar».'}</p>
          {r.colores.length > 0 && <p className="adm-help">Colores que veo en las fotos: {r.colores.join(', ')}</p>}
          {r.caption && (
            <div className="ia-caption">
              <span>Texto para Instagram, Facebook y TikTok</span>
              <p>{r.caption}</p>
              <button type="button" className="btn-sm ghost" onClick={() => copiar(r.caption)}>{copiado ? '✓ Copiado' : 'Copiar texto'}</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
