'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin-auth';
import { crearItem, actualizarItem, itemCola, escribirTexto, primeroEnCola, borrarItem, publicarItem, validItemId, MAX_PIEZAS, type PiezaNueva } from '@/lib/contenido';
import { leerAuto } from '@/lib/redes';
import { conCerrojoRedes, redesListas, avisarPublicacion } from '@/lib/auto-redes';

const RUTA = '/admin/redes/contenido';

export async function crearContenido(input: { piezas: PiezaNueva[]; productos: string[]; nota?: string }): Promise<{ ok: boolean; error?: string }> {
  requireAdmin();
  const piezas = (input.piezas || []).slice(0, MAX_PIEZAS).filter((p) => (p.tipo === 'foto' ? typeof p.src === 'string' : typeof p.subida === 'string'));
  if (!piezas.length) return { ok: false, error: 'Sube al menos un vídeo o una foto.' };
  try {
    await crearItem({ piezas, productos: (input.productos || []).filter((x) => typeof x === 'string').slice(0, 6), nota: String(input.nota || '') });
  } catch (e: any) {
    return { ok: false, error: e?.message || 'No se ha podido guardar.' };
  }
  revalidatePath(RUTA);
  revalidatePath('/admin/redes');
  return { ok: true };
}

export async function guardarTexto(id: string, fd: FormData) {
  requireAdmin();
  if (!validItemId(id)) return;
  await actualizarItem(id, { texto: String(fd.get('texto') || '').slice(0, 2200), editado: true });
  revalidatePath(RUTA);
}

export async function reescribir(id: string): Promise<{ error?: string }> {
  requireAdmin();
  const it = validItemId(id) ? await itemCola(id) : null;
  if (!it) return { error: 'Ya no existe.' };
  const t = await escribirTexto(it);
  await actualizarItem(id, { texto: t.texto, textoIA: t.ia, editado: false });
  revalidatePath(RUTA);
  return { error: t.error ? `La IA no ha podido: ${t.error} (se ha puesto la plantilla).` : undefined };
}

export async function ponerPrimero(id: string) {
  requireAdmin();
  if (validItemId(id)) await primeroEnCola(id);
  revalidatePath(RUTA);
  revalidatePath('/admin/redes');
}

export async function borrar(id: string) {
  requireAdmin();
  await borrarItem(id);
  revalidatePath(RUTA);
  revalidatePath('/admin/redes');
}

/** Publica ya este elemento, en segundo plano (un vídeo puede tardar unos minutos en procesarse en Instagram). */
export async function publicarYa(id: string): Promise<{ error?: string }> {
  requireAdmin();
  const it = validItemId(id) ? await itemCola(id) : null;
  if (!it) return { error: 'Ya no existe.' };
  if (it.estado !== 'listo' && it.estado !== 'error') return { error: it.estado === 'procesando' ? 'Aún se está preparando el vídeo.' : 'Ya se está publicando o ya se publicó.' };
  const redes = await redesListas(await leerAuto());
  if (!redes.length) return { error: 'No hay ninguna red conectada (Panel → Redes) o no está marcada en «Dónde».' };
  conCerrojoRedes(async () => {
    const r = await publicarItem(id, redes);
    await avisarPublicacion({ ok: r.ok, error: r.error, prenda: { id, name: r.nombre || 'Contenido' }, resultados: r.resultados, texto: r.texto, que: 'cola' });
    return r;
  }).then((r) => { if (r === null) actualizarItem(id, { error: 'Había otra publicación en marcha: vuelve a pulsar en un minuto.' }); })
    .catch((e) => console.error('[contenido] Publicar ya:', e?.message));
  await new Promise((r) => setTimeout(r, 400));   // para que la página ya lo muestre «publicando»
  revalidatePath(RUTA);
  return {};
}
