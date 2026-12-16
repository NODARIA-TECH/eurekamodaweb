import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { requireAdmin } from '@/lib/admin-auth';
import { conectarTikTok } from '@/lib/redes';
import { siteUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  requireAdmin();
  const u = new URL(req.url);
  const volver = (q: string) => NextResponse.redirect(`${siteUrl()}/admin/redes?${q}`, 303);
  if (u.searchParams.get('error')) return volver('err=' + encodeURIComponent('Has cancelado la conexión con TikTok.'));
  if (!u.searchParams.get('state') || u.searchParams.get('state') !== cookies().get('eureka_oauth_tiktok')?.value) return volver('err=' + encodeURIComponent('La conexión ha caducado. Vuelve a pulsar «Conectar».'));
  const r = await conectarTikTok(u.searchParams.get('code') || '', `${siteUrl()}/admin/redes/tiktok/callback`);
  return volver(r.ok ? 'ok=tiktok' : 'err=' + encodeURIComponent(r.error || 'error'));
}
