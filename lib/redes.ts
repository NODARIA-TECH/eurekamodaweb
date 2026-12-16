// Publicar una prenda en Instagram, Facebook y TikTok desde el panel.
// - Instagram y Facebook: API de Meta (Graph). Se conecta UNA vez con «Conectar con Facebook» en Panel → Redes;
//   la web guarda el token de la página (no caduca) y el id de la cuenta de Instagram vinculada.
// - TikTok: Content Posting API en modo borrador (MEDIA_UPLOAD): la publicación llega a la bandeja de la app
//   de TikTok y se confirma con un toque. (Para publicar directo hace falta que TikTok audite la app.)
// .env: META_APP_ID, META_APP_SECRET, TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET. Los tokens van en data/redes.json.
import { promises as fs } from 'fs';
import path from 'path';
import { siteUrl } from './seo';

const FILE = path.join(process.cwd(), 'data', 'redes.json');
const GRAPH = () => `${process.env.META_GRAPH_BASE || 'https://graph.facebook.com'}/${process.env.META_GRAPH_VERSION || 'v25.0'}`;
const TIKTOK_API = () => process.env.TIKTOK_API_BASE || 'https://open.tiktokapis.com';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Meta = { pageId: string; pageName: string; pageToken: string; igId?: string; igUser?: string; conectado: string };
type TikTok = { accessToken: string; refreshToken: string; expira: number; refreshExpira: number; openId: string; nombre?: string; conectado: string };
export type Publicacion = { at: string; productId: string; producto: string; red: 'instagram' | 'facebook' | 'tiktok'; ok: boolean; id?: string; url?: string; error?: string };
type Datos = { meta?: Meta; tiktok?: TikTok; publicaciones?: Publicacion[] };

async function leer(): Promise<Datos> {
  try { return JSON.parse(await fs.readFile(FILE, 'utf8')); } catch { return {}; }
}
async function guardar(d: Datos) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.' + process.pid + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(d, null, 2), { mode: 0o600 });
  await fs.rename(tmp, FILE);
}

export const metaApp = () => !!(process.env.META_APP_ID && process.env.META_APP_SECRET);
export const tiktokApp = () => !!(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET);

export async function estadoRedes() {
  const d = await leer();
  return {
    metaApp: metaApp(), tiktokApp: tiktokApp(),
    facebook: d.meta ? { pagina: d.meta.pageName, conectado: d.meta.conectado } : null,
    instagram: d.meta?.igId ? { usuario: d.meta.igUser || d.meta.igId } : null,
    tiktok: d.tiktok ? { nombre: d.tiktok.nombre || 'cuenta conectada', conectado: d.tiktok.conectado, caducada: d.tiktok.refreshExpira < Date.now() } : null,
    publicaciones: (d.publicaciones || []).slice(-60).reverse(),
  };
}

// Foto en JPEG 4:5 (1080×1350), lo que exige Instagram. URL pública: /redes/foto/<src en base64url>.jpg
export const fotoRedes = (src: string) => `${siteUrl()}/redes/foto/${Buffer.from(src).toString('base64url')}.jpg`;

/* ------------------------------ Conexión con Meta ------------------------------ */
export const urlConectarMeta = (redirect: string, state: string) =>
  `https://www.facebook.com/${process.env.META_GRAPH_VERSION || 'v25.0'}/dialog/oauth?` + new URLSearchParams({
    client_id: process.env.META_APP_ID || '', redirect_uri: redirect, state, response_type: 'code',
    scope: 'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,business_management',
  });

async function graph(ruta: string, params: Record<string, string> = {}, method: 'GET' | 'POST' = 'GET') {
  const url = `${GRAPH()}${ruta}`;
  const r = method === 'GET'
    ? await fetch(url + '?' + new URLSearchParams(params), { signal: AbortSignal.timeout(30000), cache: 'no-store' })
    : await fetch(url, { method: 'POST', body: new URLSearchParams(params), signal: AbortSignal.timeout(60000) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j?.error?.error_user_msg || j?.error?.message || `Meta respondió ${r.status}`);
  return j;
}

export async function conectarMeta(code: string, redirect: string): Promise<{ ok: boolean; error?: string; aviso?: string }> {
  try {
    const corto = await graph('/oauth/access_token', { client_id: process.env.META_APP_ID!, client_secret: process.env.META_APP_SECRET!, redirect_uri: redirect, code });
    const largo = await graph('/oauth/access_token', { grant_type: 'fb_exchange_token', client_id: process.env.META_APP_ID!, client_secret: process.env.META_APP_SECRET!, fb_exchange_token: corto.access_token });
    const pags = await graph('/me/accounts', { fields: 'id,name,access_token,instagram_business_account{id,username}', access_token: largo.access_token, limit: '50' });
    const lista: any[] = pags.data || [];
    if (!lista.length) return { ok: false, error: 'Esa cuenta de Facebook no gestiona ninguna página. Entra con la cuenta que administra la página de EUREKA.' };
    const p = lista.find((x) => x.instagram_business_account) || lista[0];
    const d = await leer();
    d.meta = { pageId: p.id, pageName: p.name, pageToken: p.access_token, igId: p.instagram_business_account?.id, igUser: p.instagram_business_account?.username, conectado: new Date().toISOString() };
    await guardar(d);
    return { ok: true, aviso: p.instagram_business_account ? undefined : 'La página no tiene un Instagram profesional vinculado: solo se publicará en Facebook.' };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

/* ------------------------------ Conexión con TikTok ------------------------------ */
export const urlConectarTikTok = (redirect: string, state: string) =>
  'https://www.tiktok.com/v2/auth/authorize/?' + new URLSearchParams({
    client_key: process.env.TIKTOK_CLIENT_KEY || '', scope: 'user.info.basic,video.upload', response_type: 'code', redirect_uri: redirect, state,
  });

async function tokenTikTok(params: Record<string, string>) {
  const r = await fetch(`${TIKTOK_API()}/v2/oauth/token/`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: process.env.TIKTOK_CLIENT_KEY!, client_secret: process.env.TIKTOK_CLIENT_SECRET!, ...params }),
    signal: AbortSignal.timeout(30000),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j?.error_description || j?.error?.message || j?.error || `TikTok respondió ${r.status}`);
  return j;
}

export async function conectarTikTok(code: string, redirect: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const t = await tokenTikTok({ code, grant_type: 'authorization_code', redirect_uri: redirect });
    let nombre: string | undefined;
    try {
      const r = await fetch(`${TIKTOK_API()}/v2/user/info/?fields=display_name`, { headers: { Authorization: `Bearer ${t.access_token}` } });
      nombre = (await r.json())?.data?.user?.display_name;
    } catch {}
    const d = await leer();
    d.tiktok = { accessToken: t.access_token, refreshToken: t.refresh_token, expira: Date.now() + (t.expires_in - 120) * 1000, refreshExpira: Date.now() + (t.refresh_expires_in || 0) * 1000, openId: t.open_id, nombre, conectado: new Date().toISOString() };
    await guardar(d);
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

async function tokenTikTokVigente(): Promise<string> {
  const d = await leer();
  if (!d.tiktok) throw new Error('TikTok no está conectado (Panel → Redes).');
  if (d.tiktok.expira > Date.now()) return d.tiktok.accessToken;
  if (d.tiktok.refreshExpira < Date.now()) throw new Error('La conexión con TikTok ha caducado: vuelve a conectarla en Panel → Redes.');
  const t = await tokenTikTok({ grant_type: 'refresh_token', refresh_token: d.tiktok.refreshToken });
  d.tiktok = { ...d.tiktok, accessToken: t.access_token, refreshToken: t.refresh_token || d.tiktok.refreshToken, expira: Date.now() + (t.expires_in - 120) * 1000, refreshExpira: t.refresh_expires_in ? Date.now() + t.refresh_expires_in * 1000 : d.tiktok.refreshExpira };
  await guardar(d);
  return d.tiktok.accessToken;
}

export async function desconectar(red: 'meta' | 'tiktok') {
  const d = await leer();
  delete d[red];
  await guardar(d);
}

/* ------------------------------ Publicar ------------------------------ */
async function instagram(m: Meta, fotos: string[], texto: string): Promise<{ id: string; url?: string }> {
  if (!m.igId) throw new Error('No hay Instagram profesional vinculado a la página de Facebook.');
  const tk = m.pageToken;
  let contenedor: string;
  if (fotos.length === 1) {
    contenedor = (await graph(`/${m.igId}/media`, { image_url: fotos[0], caption: texto, access_token: tk }, 'POST')).id;
  } else {
    const hijos: string[] = [];
    for (const f of fotos.slice(0, 10)) hijos.push((await graph(`/${m.igId}/media`, { image_url: f, is_carousel_item: 'true', access_token: tk }, 'POST')).id);
    contenedor = (await graph(`/${m.igId}/media`, { media_type: 'CAROUSEL', children: hijos.join(','), caption: texto, access_token: tk }, 'POST')).id;
  }
  for (let i = 0; i < 20; i++) {   // espera a que Instagram procese las fotos
    const st = (await graph(`/${contenedor}`, { fields: 'status_code', access_token: tk })).status_code;
    if (st === 'FINISHED') break;
    if (st === 'ERROR' || st === 'EXPIRED') throw new Error('Instagram no ha podido procesar las fotos.');
    await sleep(3000);
  }
  const pub = await graph(`/${m.igId}/media_publish`, { creation_id: contenedor, access_token: tk }, 'POST');
  let url: string | undefined;
  try { url = (await graph(`/${pub.id}`, { fields: 'permalink', access_token: tk })).permalink; } catch {}
  return { id: pub.id, url };
}

async function facebook(m: Meta, fotos: string[], texto: string): Promise<{ id: string; url?: string }> {
  const tk = m.pageToken;
  let id: string;
  if (fotos.length === 1) {
    const r = await graph(`/${m.pageId}/photos`, { url: fotos[0], message: texto, access_token: tk }, 'POST');
    id = r.post_id || r.id;
  } else {
    const ids: string[] = [];
    for (const f of fotos.slice(0, 10)) ids.push((await graph(`/${m.pageId}/photos`, { url: f, published: 'false', access_token: tk }, 'POST')).id);
    const params: Record<string, string> = { message: texto, access_token: tk };
    ids.forEach((x, i) => { params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: x }); });
    id = (await graph(`/${m.pageId}/feed`, params, 'POST')).id;
  }
  return { id, url: `https://www.facebook.com/${id}` };
}

async function tiktok(fotos: string[], titulo: string, texto: string): Promise<{ id: string }> {
  const tk = await tokenTikTokVigente();
  const r = await fetch(`${TIKTOK_API()}/v2/post/publish/content/init/`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      post_info: { title: titulo.slice(0, 90), description: texto.slice(0, 4000) },
      source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: fotos.slice(0, 35) },
      post_mode: 'MEDIA_UPLOAD', media_type: 'PHOTO',
    }),
    signal: AbortSignal.timeout(30000),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || (j?.error?.code && j.error.code !== 'ok')) {
    const c = j?.error?.code || '';
    if (c === 'url_ownership_unverified') throw new Error('TikTok aún no tiene verificado el dominio eurekamoda.com (paso del portal de desarrolladores de TikTok).');
    throw new Error(j?.error?.message || c || `TikTok respondió ${r.status}`);
  }
  return { id: j?.data?.publish_id };
}

export type ResultadoRed = { red: Publicacion['red']; ok: boolean; url?: string; error?: string; nota?: string };

export async function publicar(p: { id: string; name: string }, srcs: string[], texto: string, redes: Publicacion['red'][]): Promise<ResultadoRed[]> {
  const d = await leer();
  const fotos = srcs.map(fotoRedes);
  const out: ResultadoRed[] = [];
  for (const red of redes) {
    try {
      if ((red === 'instagram' || red === 'facebook') && !d.meta) throw new Error('Facebook/Instagram no está conectado (Panel → Redes).');
      const r: { id: string; url?: string } = red === 'instagram' ? await instagram(d.meta!, fotos, texto) : red === 'facebook' ? await facebook(d.meta!, fotos, texto) : await tiktok(fotos, p.name, texto);
      out.push({ red, ok: true, url: r.url, nota: red === 'tiktok' ? 'Llega como borrador a la app de TikTok: ábrela y confirma la publicación.' : undefined });
      (d.publicaciones ||= []).push({ at: new Date().toISOString(), productId: p.id, producto: p.name, red, ok: true, id: r.id, url: r.url });
    } catch (e: any) {
      const error = e?.message || String(e);
      out.push({ red, ok: false, error });
      (d.publicaciones ||= []).push({ at: new Date().toISOString(), productId: p.id, producto: p.name, red, ok: false, error });
    }
  }
  const fresco = await leer();   // por si se renovó el token de TikTok mientras tanto
  fresco.publicaciones = (d.publicaciones || []).slice(-300);
  await guardar(fresco);
  return out;
}

export async function publicacionesDe(productId: string) {
  return ((await leer()).publicaciones || []).filter((x) => x.productId === productId).slice(-10).reverse();
}
