'use client';
import { useState } from 'react';
export default function CopiarEnlace({ texto }: { texto: string }) {
  const [ok, setOk] = useState(false);
  return <button type="button" className="btn-sm ghost" onClick={async () => { try { await navigator.clipboard.writeText(texto); setOk(true); setTimeout(() => setOk(false), 1800); } catch {} }}>{ok ? '✓ Copiado' : 'Copiar'}</button>;
}
