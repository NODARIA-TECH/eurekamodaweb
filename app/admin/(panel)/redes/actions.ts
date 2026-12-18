'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin-auth';
import { desconectar, publicar, type Publicacion, type ResultadoRed } from '@/lib/redes';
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
