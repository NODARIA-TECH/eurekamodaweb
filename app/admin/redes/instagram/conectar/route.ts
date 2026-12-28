import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { requireAdmin } from '@/lib/admin-auth';
import { instagramApp, unificadoApp, urlConectarInstagram, urlConectarUnificado } from '@/lib/redes';
import { siteUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export async function GET() {
  requireAdmin();
  if (!instagramApp()) return NextResponse.redirect(`${siteUrl()}/admin/redes?err=${encodeURIComponent('Faltan en el .env META_APP_ID, META_APP_SECRET y META_IG_CONFIG_ID (o INSTAGRAM_APP_ID e INSTAGRAM_APP_SECRET)')}`, 303);
  const state = randomBytes(16).toString('hex');
  const vuelta = `${siteUrl()}/admin/redes/instagram/callback`;
  const res = NextResponse.redirect(unificadoApp() ? urlConectarUnificado(vuelta, state) : urlConectarInstagram(vuelta, state), 303);
  res.cookies.set('eureka_oauth_ig', state, { httpOnly: true, sameSite: 'lax', path: '/admin/redes', maxAge: 900, secure: process.env.NODE_ENV === 'production' });
  return res;
}
