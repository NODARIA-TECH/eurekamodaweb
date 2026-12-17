'use client';
// Cuenta las visitas de la tienda (sin cookies): cada página vista, añadir a la cesta, ir a pagar y errores al pagar.
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

function enviar(d: Record<string, unknown>) {
  try {
    const body = JSON.stringify(d);
    if (!navigator.sendBeacon?.('/api/m', new Blob([body], { type: 'text/plain' }))) fetch('/api/m', { method: 'POST', body, keepalive: true }).catch(() => {});
  } catch {}
}

// Para el resto de la web: medir('cesta', {id}) · medir('pagar') · medir('error', {msg})
export const medir = (t: string, extra: Record<string, unknown> = {}) => { try { window.dispatchEvent(new CustomEvent('eureka:m', { detail: { t, ...extra } })); } catch {} };

export default function Medidor() {
  const ruta = usePathname();
  const ultima = useRef('');
  useEffect(() => {
    if (ultima.current === ruta) return;   // una vista por página (evita dobles)
    ultima.current = ruta;
    let first = false;
    try { first = !sessionStorage.getItem('eu_m'); sessionStorage.setItem('eu_m', '1'); } catch {}
    const utm = new URLSearchParams(location.search).get('utm_source') || '';
    enviar({ t: 'vista', p: ruta, first, ref: first ? document.referrer : '', utm: first ? utm : '' });
  }, [ruta]);
  useEffect(() => {
    const on = (e: Event) => enviar({ ...(e as CustomEvent).detail, p: location.pathname });
    window.addEventListener('eureka:m', on);
    return () => window.removeEventListener('eureka:m', on);
  }, []);
  return null;
}
