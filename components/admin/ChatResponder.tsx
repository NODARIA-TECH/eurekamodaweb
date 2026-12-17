'use client';
// Caja para contestar a una clienta del chat desde el panel, y refresco suave de la bandeja cada 10 s.
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { responder, cerrar } from '@/app/admin/(panel)/mensajes/actions';

const RAPIDAS = [
  '¡Hola! Soy Mónica, de EUREKA. Cuéntame, ¿en qué te ayudo? 😊',
  'Te lo miro ahora mismo en tienda y te digo en un momento.',
  'Si te viene mejor, escríbenos por WhatsApp al 654 382 023 y lo vemos con fotos.',
  '¡Gracias a ti! Cualquier cosa, aquí estamos. Un abrazo.',
];

export function Refresco({ cada = 10_000 }: { cada?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, cada);
    return () => clearInterval(t);
  }, [router, cada]);
  return null;
}

/** Baja la lista de mensajes al último (solo la caja de mensajes, no la página), también cuando llegan nuevos. */
export function BajarAlFinal({ n }: { n: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => { const caja = ref.current?.parentElement; if (caja) caja.scrollTop = caja.scrollHeight; }, [n]);
  return <span ref={ref} />;
}

export default function ChatResponder({ id, cerrada }: { id: string; cerrada: boolean }) {
  const router = useRouter();
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [pendiente, empezar] = useTransition();
  const enviar = () => {
    if (!texto.trim()) return;
    setError('');
    empezar(async () => {
      const r = await responder(id, texto);
      if (r.error) setError(r.error);
      else { setTexto(''); router.refresh(); }
    });
  };
  return (
    <div className="mj-resp">
      {cerrada && <p className="mj-nota">Esta conversación está cerrada. Si contestas, se vuelve a abrir.</p>}
      <div className="mj-rapidas">
        {RAPIDAS.map((r) => <button key={r} type="button" onClick={() => setTexto(r)}>{r.length > 42 ? r.slice(0, 40) + '…' : r}</button>)}
      </div>
      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } }}
        placeholder="Escribe tu respuesta… (Intro envía, Mayús+Intro salto de línea)"
        maxLength={1000}
        rows={3}
        aria-label="Respuesta a la clienta"
      />
      {error && <p className="mj-err">{error}</p>}
      <div className="mj-acc">
        {!cerrada && (
          <button type="button" className="btn-sm ghost" disabled={pendiente} onClick={() => empezar(async () => { const r = await cerrar(id); if (r.error) setError(r.error); else router.refresh(); })}>
            ✓ Dar por atendida
          </button>
        )}
        <button type="button" className="btn-p" disabled={pendiente || !texto.trim()} onClick={enviar}>{pendiente ? 'Enviando…' : 'Enviar'}</button>
      </div>
    </div>
  );
}
