'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin-auth';
import { cerrarCharla, olvidarEsperando, responderCharla } from '@/lib/bandeja';

const ID = /^[0-9a-f-]{36}$/i;

export async function responder(id: string, texto: string): Promise<{ error?: string }> {
  requireAdmin();
  const t = String(texto || '').trim();
  if (!ID.test(id)) return { error: 'Conversación no válida' };
  if (!t) return { error: 'Escribe algo antes de enviar' };
  if (t.length > 1000) return { error: 'Máximo 1000 caracteres' };
  const r = await responderCharla(id, t);
  olvidarEsperando();
  revalidatePath('/admin/mensajes');
  return r.ok ? {} : { error: r.error };
}

export async function cerrar(id: string): Promise<{ error?: string }> {
  requireAdmin();
  if (!ID.test(id)) return { error: 'Conversación no válida' };
  const r = await cerrarCharla(id);
  olvidarEsperando();
  revalidatePath('/admin/mensajes');
  return r.ok ? {} : { error: r.error };
}
