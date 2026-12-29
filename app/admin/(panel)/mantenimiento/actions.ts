'use server';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/admin-auth';
import { abrirStripe } from '@/lib/mantenimiento';

export async function irAStripe(accion: 'activar' | 'portal') {
  requireAdmin();
  const r = await abrirStripe(accion === 'portal' ? 'portal' : 'activar');
  redirect(r.ok ? r.data.url : `/admin/mantenimiento?fallo=${encodeURIComponent(r.error)}`);
}
