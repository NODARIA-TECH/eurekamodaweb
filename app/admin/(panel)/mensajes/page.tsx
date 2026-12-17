import Link from 'next/link';
import { bandejaConfigurada, contactos, leerCharla, listarCharlas, type Charla, type Estado } from '@/lib/bandeja';
import ChatResponder, { BajarAlFinal, Refresco } from '@/components/admin/ChatResponder';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mensajes del chat · Panel EUREKA' };

const hora = (iso: string) => {
  const d = new Date(iso);
  const hoy = new Date().toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' }) === d.toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' });
  return d.toLocaleString('es-ES', hoy ? { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
};
const ESTADO: Record<Estado | 'contestada', { t: string; c: string }> = {
  handoff: { t: 'Te toca contestar', c: 'esp' },
  contestada: { t: 'Contestada por ti', c: 'tu' },
  open: { t: 'La atiende el asistente', c: 'ia' },
  resolved: { t: 'Atendida', c: 'ok' },
};
const QUIEN = { visitor: 'Clienta', agent: 'Asistente', owner: 'Tú', system: 'Aviso' } as const;
const FILTROS: { k: 'all' | Estado; t: string }[] = [
  { k: 'all', t: 'Todas' },
  { k: 'handoff', t: 'Con una persona' },
  { k: 'open', t: 'Con el asistente' },
  { k: 'resolved', t: 'Atendidas' },
];
const estado = (c: Charla): Estado | 'contestada' => (c.status === 'handoff' && c.needs_reply === false ? 'contestada' : c.status);
const resumen = (c: Charla) => (c.last_message?.role === 'owner' ? c.last_message.content : c.last_visitor || c.first_question || c.last_message?.content || '').replace(/\s+/g, ' ').slice(0, 90);
const pagina = (p: string | null) => { try { return p ? new URL(p).pathname : null; } catch { return p; } };

export default async function MensajesPage({ searchParams }: { searchParams: { c?: string; f?: string } }) {
  if (!bandejaConfigurada()) {
    return (
      <>
        <div className="adm-h"><div><h1>💬 Mensajes del chat</h1><p>Lo que escriben las clientas en el asistente de la web, para contestar tú desde aquí.</p></div></div>
        <div className="adm-card">
          <h2>Falta conectarlo con Connect IA</h2>
          <ol className="mj-pasos">
            <li>En <b>Connect IA → Agente Connect → EUREKA → Configuración</b>, pon en «Aviso a la web de la tienda»: <code>https://eurekamoda.com/api/connect/aviso-chat</code> y guarda.</li>
            <li>En la misma página, en <b>«Bandeja en la web de la tienda»</b>, pulsa <b>Crear clave de bandeja</b> y cópiala (empieza por <code>inb_</code>).</li>
            <li>En el servidor, en <code>/var/www/eureka-web/.env</code>, añade <code>CONNECT_IA_BANDEJA_TOKEN=</code> con esa clave y ejecuta <code>npm run actualizar</code>.</li>
          </ol>
        </div>
      </>
    );
  }
  const filtro = (FILTROS.find((f) => f.k === searchParams.f)?.k ?? 'all') as 'all' | Estado;
  const lista = await listarCharlas(filtro);
  const sel = searchParams.c && /^[0-9a-f-]{36}$/i.test(searchParams.c) ? searchParams.c : null;
  const hilo = sel ? await leerCharla(sel) : null;
  const charlas = lista.ok ? lista.data.conversations : [];
  const actual = sel ? charlas.find((c) => c.id === sel) : null;
  const deClienta = hilo?.ok ? hilo.data.messages.filter((m) => m.role === 'visitor').map((m) => m.content) : [];
  const { emails, telefonos } = contactos(deClienta);

  return (
    <>
      <Refresco />
      <div className="adm-h">
        <div>
          <h1>💬 Mensajes del chat</h1>
          <p>Lo que escriben las clientas en el asistente de la web. Las que esperan tu respuesta salen arriba en rojo y te llega un email. Tu respuesta les aparece en el mismo chat.</p>
        </div>
        <div className="st-rango mj-f">{FILTROS.map((f) => <a key={f.k} href={`?f=${f.k}${sel ? `&c=${sel}` : ''}`} className={f.k === filtro ? 'on' : ''}>{f.t}{f.k === 'all' && lista.ok && lista.data.waiting ? ` · ${lista.data.waiting} sin contestar` : ''}</a>)}</div>
      </div>
      {!lista.ok && <div className="adm-card mj-aviso">⚠️ {lista.error}</div>}
      <div className={`mj ${sel ? 'con-hilo' : ''}`}>
        <ul className="mj-lista">
          {lista.ok && charlas.length === 0 && <li className="mj-vacia">{filtro === 'handoff' ? 'Nadie ha pedido hablar con una persona. 🎉' : 'Todavía no hay conversaciones.'}</li>}
          {charlas.map((c) => (
            <li key={c.id}>
              <Link href={`?f=${filtro}&c=${c.id}`} className={`${c.id === sel ? 'on' : ''} ${estado(c) === 'handoff' ? 'espera' : ''}`} scroll={false}>
                <span className="mj-top"><span className={`mj-est ${ESTADO[estado(c)].c}`}>{ESTADO[estado(c)].t}</span><time>{hora(c.last_at)}</time></span>
                <span className="mj-res">{c.last_message?.role === 'owner' ? 'Tú: ' : ''}{resumen(c) || '—'}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mj-hilo">
          {!sel && <p className="mj-vacia">Elige una conversación para leerla y contestar.</p>}
          {sel && hilo && !hilo.ok && <p className="mj-err">{hilo.error}</p>}
          {sel && hilo?.ok && (
            <>
              <div className="mj-cab">
                <Link href={`?f=${filtro}`} className="mj-volver" scroll={false}>← Volver</Link>
                <span className={`mj-est ${ESTADO[actual ? estado(actual) : hilo.data.status].c}`}>{ESTADO[actual ? estado(actual) : hilo.data.status].t}</span>
                {actual?.page && <span className="adm-muted">desde {pagina(actual.page)}</span>}
                {(emails.length > 0 || telefonos.length > 0) && (
                  <span className="mj-cont">
                    {emails.map((e) => <a key={e} href={`mailto:${e}?subject=${encodeURIComponent('Tu consulta en EUREKA')}`}>✉️ {e}</a>)}
                    {telefonos.map((t) => <a key={t} href={`https://wa.me/34${t}`} target="_blank" rel="noopener noreferrer">WhatsApp {t}</a>)}
                  </span>
                )}
              </div>
              <div className="mj-msgs">
                {hilo.data.messages.map((m) => (
                  <div key={m.id} className={`mj-m ${m.role}`}>
                    <small>{QUIEN[m.role]} · {hora(m.at)}</small>
                    <p>{m.content}</p>
                  </div>
                ))}
                <BajarAlFinal n={hilo.data.messages.length} />
              </div>
              <ChatResponder id={sel} cerrada={hilo.data.status === 'resolved'} />
            </>
          )}
        </div>
      </div>
    </>
  );
}
