import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { requireAdmin } from '@/lib/admin-auth';
import { tiktokApp, urlConectarTikTok } from '@/lib/redes';
import { siteUrl } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export async function GET() {
  requireAdmin();
  if (!tiktokApp()) return NextResponse.redirect(`${siteUrl()}/admin/redes?err=${encodeURIComponent('Faltan TIKTOK_CLIENT_KEY y TIKTOK_CLIENT_SECRET en el .env')}`, 303);
  const state = randomBytes(16).toString('hex');
  const res = NextResponse.redirect(urlConectarTikTok(`${siteUrl()}/admin/redes/tiktok/callback`, state), 303);
  res.cookies.set('eureka_oauth_tiktok', state, { httpOnly: true, sameSite: 'lax', path: '/admin/redes', maxAge: 900, secure: process.env.NODE_ENV === 'production' });
  return res;
}
