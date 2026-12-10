'use client';
// Decoración de Navidad: se enciende sola del 1 de diciembre al 6 de enero (Reyes), hora de Madrid.
import { useEffect, useRef, useState } from 'react';

export function useEsNavidad() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const [m, d] = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }).split('-').slice(1).map(Number);
    setOn(m === 12 || (m === 1 && d <= 6));
  }, []);
  return on;
}

/* ---------- Guirnalda bajo la cabecera: cordón dorado, ramitas de abeto, bolas que se mecen y lucecitas ---------- */
const BOLAS = [
  { x: 45, y: 11, largo: 9, r: 5.2, c: 'oro' },
  { x: 90, y: 14, largo: 15, r: 6.6, c: 'burdeos' },
  { x: 135, y: 11, largo: 7, r: 4.8, c: 'crema' },
];
const LUCES = [[22.5, 7.3], [67.5, 13.3], [112.5, 13.3], [157.5, 7.3]];
const RAMITA = [-160, -135, -110, -80, -55, -25, 0, 25, 55, 80, 110, 135, 160, 180];

function Tramo({ i }: { i: number }) {
  return (
    <g transform={`translate(${i * 180} 0)`}>
      <path d="M0 2 Q90 26 180 2" className="xg-cordon" />
      {LUCES.map(([x, y], k) => <circle key={k} cx={x} cy={y} r={1.9} className="xg-luz" style={{ animationDelay: `${((i * 4 + k) % 7) * 0.45}s` }} />)}
      {BOLAS.map((b, k) => (
        <g key={k} className="xg-bola" style={{ animationDelay: `${((i + k) % 5) * -0.8}s` }}>
          <line x1={b.x} y1={b.y} x2={b.x} y2={b.y + b.largo} className="xg-hilo" />
          <rect x={b.x - 1.6} y={b.y + b.largo - 1} width={3.2} height={2.4} rx={0.6} className="xg-tapa" />
          <circle cx={b.x} cy={b.y + b.largo + b.r + 1} r={b.r} className={`xg-${b.c}`} />
          <circle cx={b.x - b.r * 0.35} cy={b.y + b.largo + b.r * 0.6 + 1} r={b.r * 0.28} className="xg-brillo" />
        </g>
      ))}
      <g transform="translate(0 3)">
        {RAMITA.map((a, k) => {
          const rad = (a * Math.PI) / 180, l = k % 2 ? 9 : 12;
          return <line key={k} x1={0} y1={0} x2={Math.sin(rad) * l} y2={Math.cos(rad) * l * 0.55} className={k % 3 ? 'xg-aguja' : 'xg-aguja2'} />;
        })}
        <path d="M0 -3.4 L1 -1 L3.4 -1 L1.5 .5 L2.2 3 L0 1.6 L-2.2 3 L-1.5 .5 L-3.4 -1 L-1 -1Z" className="xg-estrella" />
      </g>
    </g>
  );
}

export function Guirnalda() {
  const on = useEsNavidad();
  if (!on) return null;
  return (
    <div className="xmas-garland" aria-hidden="true">
      <svg viewBox="0 0 2880 46" preserveAspectRatio="xMinYMin slice">
        {Array.from({ length: 17 }, (_, i) => <Tramo key={i} i={i} />)}
      </svg>
    </div>
  );
}

/* ---------- Acebo en el logo ---------- */
export function Acebo() {
  const on = useEsNavidad();
  if (!on) return null;
  return (
    <svg className="xmas-acebo" viewBox="0 0 40 30" aria-hidden="true">
      <path d="M19 16 C14 12 7 13 3 9 C6 10 6 7 9 8 C9 5 12 6 13 4 C14 8 18 10 19 16Z" className="xa-hoja" />
      <path d="M21 16 C25 11 32 11 36 6 C33 8 33 5 30 6 C30 3 27 4 26 2 C25 6 21 9 21 16Z" className="xa-hoja2" />
      <circle cx="17.5" cy="18" r="3" className="xa-baya" /><circle cx="22.5" cy="18.4" r="3" className="xa-baya" /><circle cx="20" cy="14.6" r="3" className="xa-baya" />
      <circle cx="16.6" cy="17" r=".9" className="xa-luz" /><circle cx="21.6" cy="17.4" r=".9" className="xa-luz" /><circle cx="19.1" cy="13.6" r=".9" className="xa-luz" />
    </svg>
  );
}

/* ---------- Nieve suave (poca, lenta; nada si la persona pide menos movimiento) ---------- */
export function Nieve() {
  const on = useEsNavidad();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!on) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const cv = ref.current!, ctx = cv.getContext('2d')!;
    let w = 0, h = 0, raf = 0, last = performance.now();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = () => { w = window.innerWidth; h = window.innerHeight; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();
    const n = w < 700 ? 22 : 42;
    const copos = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 2.4, v: 12 + Math.random() * 22, f: Math.random() * 6.28, o: 0.45 + Math.random() * 0.45 }));
    const paso = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      ctx.clearRect(0, 0, w, h);
      for (const c of copos) {
        c.y += c.v * dt; c.f += dt * 0.8; c.x += Math.sin(c.f) * 10 * dt;
        if (c.y > h + 5) { c.y = -5; c.x = Math.random() * w; }
        ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, 6.283);
        ctx.fillStyle = `rgba(255,255,255,${c.o})`; ctx.shadowColor = 'rgba(150,120,70,.35)'; ctx.shadowBlur = 3;
        ctx.fill();
      }
      raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    const vis = () => { if (document.hidden) cancelAnimationFrame(raf); else { last = performance.now(); raf = requestAnimationFrame(paso); } };
    window.addEventListener('resize', size); document.addEventListener('visibilitychange', vis);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); document.removeEventListener('visibilitychange', vis); };
  }, [on]);
  if (!on) return null;
  return <canvas ref={ref} className="xmas-nieve" aria-hidden="true" />;
}

/* ---------- Abetos nevados encima del pie de página ---------- */
const arbol = (x: number, alto: number, ancho: number, c: string) => {
  const t = 3, base = 60, paso = alto / (t + 0.4);
  let s = `<rect x="${x - 1.6}" y="${base - 5}" width="3.2" height="5" fill="#8A6E4E"/>`;
  for (let k = 0; k < t; k++) {
    const yb = base - 4 - k * paso * 0.82, an = ancho * (1 - k * 0.24), yt = yb - paso * 1.25;
    s += `<path d="M${x - an / 2} ${yb} L${x} ${yt} L${x + an / 2} ${yb} Z" fill="${c}"/>`;
    s += `<path d="M${x - an * 0.3} ${yb - paso * 0.42} Q${x} ${yb - paso * 0.6} ${x + an * 0.3} ${yb - paso * 0.42} L${x + an * 0.16} ${yb - paso * 0.7} L${x} ${yt + 1} L${x - an * 0.16} ${yb - paso * 0.7}Z" fill="#fff" opacity=".85"/>`;
  }
  return s + `<path d="M${x} ${base - 4 - (t - 1) * paso * 0.82 - paso * 1.25 - 6} l1.3 2.6 2.9.4-2.1 2 .5 2.9-2.6-1.4-2.6 1.4.5-2.9-2.1-2 2.9-.4z" fill="#C2A053"/>`;
};
const TIRA = (() => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="64" viewBox="0 0 260 64">`
    + `<path d="M0 60 Q65 52 130 58 T260 60 V64 H0Z" fill="#fff"/>`
    + arbol(30, 34, 26, '#7E8F6E') + arbol(78, 50, 36, '#5F7556') + arbol(118, 26, 20, '#93A383')
    + arbol(170, 44, 32, '#6B8160') + arbol(222, 30, 24, '#86977A')
    + `<circle cx="55" cy="16" r="1.4" fill="#C2A053"/><circle cx="148" cy="10" r="1.1" fill="#C2A053"/><circle cx="200" cy="20" r="1.3" fill="#C2A053"/><circle cx="246" cy="8" r="1" fill="#C2A053"/>`
    + `</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
})();

export function AbetosPie() {
  const on = useEsNavidad();
  if (!on) return null;
  return (
    <div className="xmas-abetos" aria-hidden="true" style={{ backgroundImage: TIRA }}>
      <span className="xmas-felices">¡Felices fiestas!</span>
    </div>
  );
}
