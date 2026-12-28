'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin-auth';
import { desconectar, publicar, guardarAuto, leerAuto, type Publicacion, type ResultadoRed } from '@/lib/redes';
import { publicarSiguiente, conCerrojoRedes, ahoraMadrid } from '@/lib/auto-redes';
import { redirect } from 'next/navigation';
import { getProduct } from '@/lib/store';

export async function desconectarRed(red: 'instagram' | 'meta' | 'tiktok') {
  requireAdmin();
  await desconectar(red);
  revalidatePath('/admin/redes');
}

export async function publicarEnRedes(id: string, fotos: string[], texto: string, redes: Publicacion['red'][]): Promise<{ ok: boolean; error?: string; resultados?: ResultadoRed[] }> {
  requireAdmin();
  const p = await getProduct(id);
  if (!p) return { ok: false, error: 'No encuentro la prenda.' };
  const validas = new Set([p.image, ...(p.images || []), ...Object.values(p.colorImages || {})]);
  const elegidas = fotos.filter((f) => validas.has(f) && /^\/(media|img)\//.test(f)).slice(0, 10);
  if (!elegidas.length) return { ok: false, error: 'Elige al menos una foto (subida a la web).' };
  if (!texto.trim()) return { ok: false, error: 'Escribe el texto de la publicación.' };
  if (!redes.length) return { ok: false, error: 'Marca al menos una red.' };
  const resultados = await publicar({ id: p.id, name: p.name }, elegidas, texto.trim().slice(0, 2200), redes);
  revalidatePath(`/admin/productos/${id}`);
  revalidatePath('/admin/redes');
  return { ok: true, resultados };
}

// ---------- Publicación automática ----------
export async function guardarAutomatico(fd: FormData) {
  requireAdmin();
  const hora = Math.min(21, Math.max(8, Number(fd.get('hora')) || 13));
  const dias = fd.getAll('dias').map(Number).filter((n) => n >= 1 && n <= 7);
  const redes = fd.getAll('redes').map(String).filter((r): r is 'instagram' | 'tiktok' => r === 'instagram' || r === 'tiktok');
  await guardarAuto({ activo: fd.get('activo') === 'on', hora, dias: dias.length ? dias : [1, 2, 3, 4, 5, 6], redes: redes.length ? redes : ['instagram'] });
  revalidatePath('/admin/redes');
  redirect('/admin/redes?ok=auto#auto');
}

export async function elegirSiguiente(fd: FormData) {
  requireAdmin();
  const id = String(fd.get('id') || '');
  await guardarAuto({ siguiente: id || undefined });
  revalidatePath('/admin/redes');
  redirect('/admin/redes#auto');
}

export async function saltarPrenda(id: string) {
  requireAdmin();
  const c = await leerAuto();
  await guardarAuto({ excluidos: Array.from(new Set([...(c.excluidos || []), id])), siguiente: c.siguiente === id ? undefined : c.siguiente });
  revalidatePath('/admin/redes');
  redirect('/admin/redes#auto');
}

export async function restablecerExcluidas() {
  requireAdmin();
  await guardarAuto({ excluidos: [] });
  revalidatePath('/admin/redes');
  redirect('/admin/redes#auto');
}

export async function publicarAhora() {
  requireAdmin();
  const r = await conCerrojoRedes(() => publicarSiguiente());
  // cuenta como la publicación de hoy (para que no salga otra más tarde en automático)
  if (r?.ok) await guardarAuto({ ultimoDia: ahoraMadrid().fecha });
  revalidatePath('/admin/redes');
  const msg = !r ? 'Ya se está publicando algo ahora mismo. Espera un minuto.'
    : r.ok ? `Publicado: ${r.prenda?.name}.${r.resultados?.some((x) => x.red === 'tiktok' && x.ok) ? ' En TikTok llega como borrador: ábrelo en la app y pulsa Publicar.' : ''}`
    : `No se ha podido publicar: ${r.error}`;
  redirect(`/admin/redes?${r?.ok ? 'hecho' : 'fallo'}=${encodeURIComponent(msg)}#auto`);
}
