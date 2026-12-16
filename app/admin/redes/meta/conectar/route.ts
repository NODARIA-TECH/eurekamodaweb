import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { requireAdmin } from '@/lib/admin-auth';
import { metaApp, urlConectarMeta } from '@/lib/redes';
import { siteUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export async function GET() {
  requireAdmin();
  if (!metaApp()) return NextResponse.redirect(`${siteUrl()}/admin/redes?err=${encodeURIComponent('Faltan META_APP_ID y META_APP_SECRET en el .env')}`, 303);
  const state = randomBytes(16).toString('hex');
  const res = NextResponse.redirect(urlConectarMeta(`${siteUrl()}/admin/redes/meta/callback`, state), 303);
  res.cookies.set('eureka_oauth_meta', state, { httpOnly: true, sameSite: 'lax', path: '/admin/redes', maxAge: 900, secure: process.env.NODE_ENV === 'production' });
  return res;
}
