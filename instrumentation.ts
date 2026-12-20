// Se ejecuta una vez al encender la web (Next.js). Arranca las tareas periódicas (lib/tareas.ts).
// Va dentro de «if (NEXT_RUNTIME === 'nodejs')» para que la parte edge (middleware) no lo empaquete.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { arrancarTareas } = await import('./lib/tareas');
    if (process.env.NEXT_PHASE !== 'phase-production-build') arrancarTareas();
  }
}
