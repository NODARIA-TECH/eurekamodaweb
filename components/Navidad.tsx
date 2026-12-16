'use client';
// Decoración de Navidad «escaparate de lujo»: se enciende sola del 1 de diciembre al 6 de enero (hora de Madrid).
// Mientras dura, <html> lleva la clase "xmas" (lazos en las prendas, franja dorada con brillo…).
import { useEffect, useRef, useState } from 'react';

export function useEsNavidad() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const [m, d] = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' }).split('-').slice(1).map(Number);
    setOn(m === 12 || (m === 1 && d <= 6));
  }, []);
  return on;
}

// Números pseudoaleatorios fijos (el dibujo es siempre el mismo)
function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* =================== Gradientes comunes (oro, champán, burdeos terciopelo…) =================== */
function Defs() {
  return (
    <defs>
      <radialGradient id="xg-oro" cx=".34" cy=".3" r=".75"><stop offset="0" stopColor="#FFF8DC" /><stop offset=".22" stopColor="#F4DA8C" /><stop offset=".6" stopColor="#C9A13E" /><stop offset="1" stopColor="#6E5016" /></radialGradient>
      <radialGradient id="xg-champan" cx=".34" cy=".3" r=".75"><stop offset="0" stopColor="#FFFEF8" /><stop offset=".3" stopColor="#F1E6CF" /><stop offset=".7" stopColor="#CDB590" /><stop offset="1" stopColor="#80694A" /></radialGradient>
      <radialGradient id="xg-burdeos" cx=".34" cy=".3" r=".78"><stop offset="0" stopColor="#F4A9B5" /><stop offset=".25" stopColor="#B4384D" /><stop offset=".68" stopColor="#7A1626" /><stop offset="1" stopColor="#3A0911" /></radialGradient>
      <radialGradient id="xg-esmeralda" cx=".34" cy=".3" r=".78"><stop offset="0" stopColor="#B9E3C9" /><stop offset=".28" stopColor="#3E8A63" /><stop offset=".7" stopColor="#1C4B35" /><stop offset="1" stopColor="#0B2418" /></radialGradient>
      <linearGradient id="xg-foil" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8A6A1F" /><stop offset=".3" stopColor="#F7E7B0" /><stop offset=".5" stopColor="#C9A13E" /><stop offset=".72" stopColor="#F3DA94" /><stop offset="1" stopColor="#7E5F1C" /></linearGradient>
      <linearGradient id="xg-terciopelo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#A82A40" /><stop offset="1" stopColor="#560C19" /></linearGradient>
      <radialGradient id="xg-halo"><stop offset="0" stopColor="#FFE7AE" stopOpacity=".95" /><stop offset=".35" stopColor="#FFD27A" stopOpacity=".45" /><stop offset="1" stopColor="#FFC85A" stopOpacity="0" /></radialGradient>
    </defs>
  );
}

/* =================== Guirnalda bajo la cabecera =================== */
const W = 300, H = 125;
const curva = (t: number) => ({ x: t * W, y: (1 - t) ** 2 * 13 + 2 * t * (1 - t) * 80 + t ** 2 * 13 });

function Lazo({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-1 3 L-8 24 L-4.5 21.5 L-2 26 L2 4Z" fill="url(#xg-terciopelo)" stroke="#D4AF37" strokeWidth=".7" />
      <path d="M1 3 L7 23 L3.8 21 L1.5 25.5 L-1.5 4Z" fill="url(#xg-terciopelo)" stroke="#D4AF37" strokeWidth=".7" />
      <path d="M0 0 C-5 -11 -21 -12 -19 0 C-21 11 -5 11 0 0Z" fill="url(#xg-terciopelo)" stroke="#D4AF37" strokeWidth=".8" />
      <path d="M0 0 C5 -11 21 -12 19 0 C21 11 5 11 0 0Z" fill="url(#xg-terciopelo)" stroke="#D4AF37" strokeWidth=".8" />
      <path d="M-15 -2 C-12 -6 -6 -5 -3 -1" fill="none" stroke="#E79AA8" strokeWidth="1" opacity=".55" />
      <path d="M15 -2 C12 -6 6 -5 3 -1" fill="none" stroke="#E79AA8" strokeWidth="1" opacity=".55" />
      <ellipse cx="0" cy="0" rx="4.2" ry="5" fill="url(#xg-terciopelo)" stroke="#D4AF37" strokeWidth=".9" />
    </g>
  );
}

function Rama() {
  // Guirnalda frondosa (se dibuja una vez y se repite): cuerpo, agujas, cinta dorada, espumillón y perlas
  const r = rng(7);
  const verdes = ['#173024', '#21402F', '#2C503B', '#3B6249', '#4E7659'];
  const agujas: JSX.Element[] = [];
  for (let k = 0; k <= 64; k++) {
    const t = k / 64, p = curva(t);
    for (let n = 0; n < 17; n++) {
      const a = r() * Math.PI * 2, l = 8 + r() * 12, jx = (r() - 0.5) * 5, jy = (r() - 0.5) * 5;
      const c = n < 5 ? verdes[Math.floor(r() * 2)] : verdes[Math.floor(r() * verdes.length)];   // primero las oscuras (fondo)
      agujas.push(<line key={k + '-' + n} x1={p.x + jx} y1={p.y + jy} x2={p.x + jx + Math.cos(a) * l} y2={p.y + jy + Math.sin(a) * l * 0.85} stroke={c} strokeWidth={1.5 + r() * 1.1} strokeLinecap="round" />);
    }
  }
  const brillos: JSX.Element[] = [];
  for (let k = 0; k < 70; k++) {
    const p = curva(r()), a = r() * Math.PI * 2, l = 3 + r() * 5;
    brillos.push(<line key={'b' + k} x1={p.x} y1={p.y + (r() - 0.5) * 18} x2={p.x + Math.cos(a) * l} y2={p.y + (r() - 0.5) * 18 + Math.sin(a) * l} stroke={r() > 0.5 ? '#E8C86A' : '#F7E7B0'} strokeWidth=".9" strokeLinecap="round" opacity=".9" />);
  }
  const perlas: JSX.Element[] = [];
  for (let k = 0; k < 26; k++) { const p = curva(r()); perlas.push(<circle key={'p' + k} cx={p.x + (r() - 0.5) * 18} cy={p.y + (r() - 0.5) * 16} r={1.1 + r() * 1} fill={r() > 0.4 ? '#F3DA94' : '#FFFDF5'} />); }
  let cinta = '', luz = '';
  for (let k = 0; k <= 60; k++) { const t = k / 60, p = curva(t), y = p.y + 7 * Math.sin(t * Math.PI * 4 + 0.6); cinta += `${k ? 'L' : 'M'}${p.x.toFixed(1)} ${y.toFixed(1)}`; luz += `${k ? 'L' : 'M'}${p.x.toFixed(1)} ${(y - 0.9).toFixed(1)}`; }
  return (
    <symbol id="xg-rama" viewBox={`0 0 ${W} ${H}`} width={W} height={H} overflow="visible">
      <path d={`M0 13 Q150 80 300 13`} fill="none" stroke="#10241A" strokeWidth="20" strokeLinecap="round" />
      {agujas}
      <path d={cinta} fill="none" stroke="url(#xg-foil)" strokeWidth="4.2" strokeLinecap="round" />
      <path d={luz} fill="none" stroke="#FFF6D6" strokeWidth=".8" opacity=".75" />
      {brillos}{perlas}
      <Lazo x={0} y={12} s={1.25} /><Lazo x={W} y={12} s={1.25} />
    </symbol>
  );
}

const TIPOS = ['oro', 'burdeos', 'champan', 'estrella', 'esmeralda', 'oro', 'champan', 'burdeos'] as const;

function Adorno({ x, y, largo, tipo, retraso }: { x: number; y: number; largo: number; tipo: (typeof TIPOS)[number]; retraso: number }) {
  const r = tipo === 'burdeos' ? 11 : tipo === 'oro' ? 9.5 : tipo === 'esmeralda' ? 8 : 7.5;
  const cy = y + largo + r + 2;
  return (
    <g className="xg-bola" style={{ animationDelay: `${retraso}s` }}>
      <line x1={x} y1={y} x2={x} y2={y + largo} stroke="#D4AF37" strokeWidth=".8" />
      {tipo === 'estrella' ? (
        <g transform={`translate(${x} ${y + largo + 9})`}>
          <path d="M0 -9 L2.6 -2.8 L9.2 -2.8 L3.9 1.2 L5.8 7.8 L0 3.9 L-5.8 7.8 L-3.9 1.2 L-9.2 -2.8 L-2.6 -2.8Z" fill="url(#xg-foil)" stroke="#8A6A1F" strokeWidth=".5" />
          <path d="M0 -6 L1.4 -2 L0 1 L-1.4 -2Z" fill="#FFF8DC" opacity=".8" />
        </g>
      ) : (
        <>
          <rect x={x - 2.2} y={y + largo - 0.5} width="4.4" height="3.4" rx=".8" fill="url(#xg-foil)" />
          <circle cx={x} cy={cy} r={r} fill={`url(#xg-${tipo})`} />
          {tipo === 'burdeos' && <ellipse cx={x} cy={cy} rx={r} ry={r * 0.28} fill="none" stroke="#E3C26A" strokeWidth="1.3" opacity=".95" />}
          {tipo === 'champan' && <circle cx={x} cy={cy} r={r - 1.6} fill="none" stroke="#FFFFFF" strokeWidth=".5" strokeDasharray="1 2.2" opacity=".8" />}
          <ellipse cx={x - r * 0.36} cy={cy - r * 0.38} rx={r * 0.3} ry={r * 0.18} fill="#fff" opacity=".75" transform={`rotate(-35 ${x - r * 0.36} ${cy - r * 0.38})`} />
        </>
      )}
    </g>
  );
}

export function Guirnalda() {
  const on = useEsNavidad();
  if (!on) return null;
  const N = 14;
  return (
    <div className="xmas-garland" aria-hidden="true">
      <svg viewBox={`0 0 ${N * W} ${H}`} preserveAspectRatio="xMinYMin meet">
        <Defs />
        <Rama />
        {Array.from({ length: N }, (_, i) => (
          <g key={i} transform={`translate(${i * W} 0)`}>
            {[0.24, 0.42, 0.6, 0.78].map((t, k) => { const p = curva(t); return <Adorno key={k} x={p.x} y={p.y + 10} largo={[14, 30, 10, 22, 18, 26][(i + k * 2) % 6]} tipo={TIPOS[(i * 3 + k) % TIPOS.length]} retraso={-((i * 4 + k) % 7) * 0.7} />; })}
            <use href="#xg-rama" x="0" y="0" />
            {Array.from({ length: 9 }, (_, k) => { const p = curva((k + 0.5) / 9); return (
              <g key={'l' + k} className="xg-luz" style={{ animationDelay: `${((i * 9 + k) % 11) * 0.37}s` }}>
                <circle cx={p.x} cy={p.y + (k % 2 ? 6 : -5)} r="8" fill="url(#xg-halo)" />
                <circle cx={p.x} cy={p.y + (k % 2 ? 6 : -5)} r="2.1" fill="#FFF3CF" />
              </g>
            ); })}
          </g>
        ))}
      </svg>
    </div>
  );
}

/* =================== Lazo de terciopelo en el logo =================== */
export function Acebo() {
  const on = useEsNavidad();
  if (!on) return null;
  return (
    <svg className="xmas-acebo" viewBox="-24 -14 48 44" aria-hidden="true">
      <Defs />
      <Lazo x={0} y={0} />
    </svg>
  );
}

/* =================== Purpurina dorada, copos y destellos =================== */
export function Nieve() {
  const on = useEsNavidad();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!on) return;
    document.documentElement.classList.add('xmas');
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const cv = ref.current!, ctx = cv.getContext('2d')!;
    let w = 0, h = 0, raf = 0, last = performance.now(), sig = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = () => { w = window.innerWidth; h = window.innerHeight; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();
    const movil = w < 700;
    const nuevo = (y?: number) => {
      const oro = Math.random() < 0.62;
      return { x: Math.random() * w, y: y ?? Math.random() * h, oro, r: oro ? 0.7 + Math.random() * 1.5 : 1.2 + Math.random() * 1.9, v: oro ? 9 + Math.random() * 14 : 14 + Math.random() * 18, f: Math.random() * 6.28, tw: 1.5 + Math.random() * 3, l: 52 + Math.random() * 26 };
    };
    const ps = Array.from({ length: movil ? 30 : 60 }, () => nuevo());
    const destellos: { x: number; y: number; t: number; s: number }[] = [];
    const brillo = (x: number, y: number, s: number, a: number) => {
      ctx.save(); ctx.translate(x, y); ctx.globalAlpha = a;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 1.4); g.addColorStop(0, 'rgba(255,246,214,.9)'); g.addColorStop(1, 'rgba(255,220,140,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, s * 1.4, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#FFF4CF'; ctx.beginPath();
      ctx.moveTo(0, -s); ctx.quadraticCurveTo(0, 0, s, 0); ctx.quadraticCurveTo(0, 0, 0, s); ctx.quadraticCurveTo(0, 0, -s, 0); ctx.quadraticCurveTo(0, 0, 0, -s); ctx.fill();
      ctx.restore();
    };
    const paso = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      ctx.clearRect(0, 0, w, h);
      for (const p of ps) {
        p.y += p.v * dt; p.f += dt * 0.7; p.x += Math.sin(p.f) * 9 * dt;
        if (p.y > h + 6) Object.assign(p, nuevo(-6));
        const a = p.oro ? 0.45 + 0.45 * Math.abs(Math.sin(t / 1000 * p.tw + p.f)) : 0.75;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283);
        if (p.oro) { ctx.shadowBlur = 0; ctx.fillStyle = `hsla(43,78%,${p.l}%,${a})`; }
        else { ctx.shadowColor = 'rgba(160,125,60,.45)'; ctx.shadowBlur = 3; ctx.fillStyle = `rgba(255,255,255,${a})`; }
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      sig -= dt;
      if (sig <= 0) { destellos.push({ x: Math.random() * w, y: Math.random() * h * 0.85, t: 0, s: 5 + Math.random() * 7 }); sig = movil ? 1.1 : 0.55; }
      for (let i = destellos.length - 1; i >= 0; i--) {
        const d = destellos[i]; d.t += dt / 1.3;
        if (d.t >= 1) { destellos.splice(i, 1); continue; }
        brillo(d.x, d.y, d.s * Math.sin(d.t * Math.PI), Math.sin(d.t * Math.PI));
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

/* =================== Sello dorado «Feliz Navidad» en la portada =================== */
export function SelloNavidad() {
  const on = useEsNavidad();
  if (!on) return null;
  const hoy = new Date(); const anio = hoy.getMonth() === 0 ? hoy.getFullYear() - 1 : hoy.getFullYear();
  return (
    <div className="xmas-sello" aria-hidden="true">
      <svg viewBox="0 0 160 160">
        <Defs />
        <defs><path id="xs-circ" d="M80 80 m-58 0 a58 58 0 1 1 116 0 a58 58 0 1 1 -116 0" /></defs>
        <circle cx="80" cy="80" r="76" fill="url(#xg-foil)" />
        <circle cx="80" cy="80" r="70" fill="none" stroke="#7E5F1C" strokeWidth=".8" opacity=".6" />
        <g className="xs-gira">
          <text fontFamily="Jost, sans-serif" fontSize="11" fontWeight="600" letterSpacing="3.1" fill="#3B2A0E">
            <textPath href="#xs-circ">FELIZ NAVIDAD ✦ EUREKA ✦ FELIZ NAVIDAD ✦ EUREKA ✦</textPath>
          </text>
        </g>
        <circle cx="80" cy="80" r="45" fill="url(#xg-terciopelo)" stroke="#E9CF86" strokeWidth="1.4" />
        <path d="M80 50 L83.2 58.8 L92.4 58.8 L85 64.2 L87.8 73 L80 67.6 L72.2 73 L75 64.2 L67.6 58.8 L76.8 58.8Z" fill="url(#xg-foil)" />
        <text x="80" y="94" textAnchor="middle" fontFamily="'Cormorant Garamond', Georgia, serif" fontStyle="italic" fontSize="21" fill="#F6E3A9">Navidad</text>
        <text x="80" y="110" textAnchor="middle" fontFamily="Jost, sans-serif" fontSize="9.5" letterSpacing="3" fill="#E9CF86">{anio}</text>
      </svg>
    </div>
  );
}

/* =================== Pie de escaparate: estrellas y bolas colgantes + Felices fiestas =================== */
export function AbetosPie() {
  const on = useEsNavidad();
  if (!on) return null;
  const cuelgan = [
    [4, 46, 'estrella'], [11, 78, 'oro'], [18, 30, 'burdeos'], [26, 62, 'champan'], [33, 40, 'estrella'], [41, 86, 'oro'],
    [59, 82, 'champan'], [67, 36, 'estrella'], [74, 66, 'burdeos'], [82, 28, 'oro'], [89, 72, 'estrella'], [96, 44, 'champan'],
  ] as const;
  return (
    <div className="xmas-pie" aria-hidden="true">
      {cuelgan.map(([x, largo, tipo], i) => (
        <svg key={i} className="xp-adorno" style={{ left: `${x}%` }} viewBox="-14 0 28 130" width="28" height="130">
          <Adorno x={0} y={0} largo={largo} tipo={tipo} retraso={-i * 0.6} />
        </svg>
      ))}
      <div className="xp-txt">
        <span className="xp-felices">Felices fiestas</span>
        <span className="xp-sub">Gracias por llenar nuestro año de buena vibra ✦ EUREKA</span>
      </div>
    </div>
  );
}
