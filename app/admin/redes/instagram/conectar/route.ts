import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { requireAdmin } from '@/lib/admin-auth';
import { instagramApp, urlConectarInstagram } from '@/lib/redes';
import { siteUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export async function GET() {
  requireAdmin();
  if (!instagramApp()) return NextResponse.redirect(`${siteUrl()}/admin/redes?err=${encodeURIComponent('Faltan INSTAGRAM_APP_ID e INSTAGRAM_APP_SECRET en el .env')}`, 303);
  const state = randomBytes(16).toString('hex');
  const res = NextResponse.redirect(urlConectarInstagram(`${siteUrl()}/admin/redes/instagram/callback`, state), 303);
  res.cookies.set('eureka_oauth_ig', state, { httpOnly: true, sameSite: 'lax', path: '/admin/redes', maxAge: 900, secure: process.env.NODE_ENV === 'production' });
  return res;
}
