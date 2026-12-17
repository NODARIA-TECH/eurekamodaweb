'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin-auth';
import { tarea, enlaceRecuperar } from '@/lib/connect';
import { sendRecoveryEmail } from '@/lib/order-emails';
import { siteUrl } from '@/lib/seo';

export async function revisarAhora() {
  requireAdmin();
  const base = siteUrl();
  await tarea(base, (b, o) => sendRecoveryEmail(b, o, enlaceRecuperar(b, o.id)));
  revalidatePath('/admin/estadisticas');
}
