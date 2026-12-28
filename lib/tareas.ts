// Tareas que la propia web hace sola cada 20 minutos, sin depender de n8n ni de cron:
// recordatorio por email a quien se dejó el pago a medias, la publicación diaria en redes (lib/auto-redes.ts),
// renovar la conexión con Instagram y, una vez
// al día, las señales para Connect IA. Se arranca desde instrumentation.ts al encender la web.
// Para apagarlo: EUREKA_TAREAS=off en el .env.
import { tarea, enlaceRecuperar } from './connect';
import { sendRecoveryEmail } from './order-emails';
import { siteUrl } from './seo';
import { revisarPublicacionDiaria } from './auto-redes';

const CADA = 20 * 60e3;
let arrancado = false;

async function vuelta() {
  try {
    const base = siteUrl();
    const r = await tarea(base, (b, o) => sendRecoveryEmail(b, o, enlaceRecuperar(b, o.id)));
    if (r.recordatorios) console.log(`[tareas] ${r.recordatorios} recordatorio(s) de pago a medias enviados`);
    await revisarPublicacionDiaria();
  } catch (e: any) {
    console.error('[tareas] Error:', e?.message || e);
  }
}

export function arrancarTareas() {
  if (arrancado || process.env.EUREKA_TAREAS === 'off') return;
  arrancado = true;
  setTimeout(vuelta, 90e3).unref();          // primera vuelta 1,5 min después de arrancar
  setInterval(vuelta, CADA).unref();
  console.log('[tareas] Recordatorios automáticos activos (cada 20 min)');
}
