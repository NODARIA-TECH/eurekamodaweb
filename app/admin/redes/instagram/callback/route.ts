import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { requireAdmin } from '@/lib/admin-auth';
import { conectarInstagram, conectarUnificado, unificadoApp } from '@/lib/redes';
import { siteUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  requireAdmin();
  const u = new URL(req.url);
  const volver = (q: string) => NextResponse.redirect(`${siteUrl()}/admin/redes?${q}`, 303);
  if (u.searchParams.get('error')) return volver('err=' + encodeURIComponent('Has cancelado la conexión con Instagram (o falta aceptar la invitación de evaluador).'));
  if (!u.searchParams.get('state') || u.searchParams.get('state') !== cookies().get('eureka_oauth_ig')?.value) return volver('err=' + encodeURIComponent('La conexión ha caducado. Vuelve a pulsar «Conectar».'));
  const vuelta = `${siteUrl()}/admin/redes/instagram/callback`;
  const code = u.searchParams.get('code') || '';
  const r = unificadoApp() ? await conectarUnificado(code, vuelta) : await conectarInstagram(code, vuelta);
  return volver(r.ok ? 'ok=instagram' : 'err=' + encodeURIComponent(r.error || 'error'));
}
