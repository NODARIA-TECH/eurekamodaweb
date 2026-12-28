// Publicar una prenda en Instagram, TikTok (y Facebook, opcional) desde el panel.
// - Instagram (lo normal): «Conectar con Instagram». Dos formas, sin página de Facebook:
//   · Inicio de sesión UNIFICADO (lo que Meta recomienda desde 2026): .env META_APP_ID, META_APP_SECRET y
//     META_IG_CONFIG_ID (Meta → app → Casos de uso → Instagram → Personalizar → «API setup with Unified login»
//     → configuración → el config_id de la Login URL). Publica por graph.facebook.com.
//   · Inicio de sesión de Instagram (apps antiguas): INSTAGRAM_APP_ID e INSTAGRAM_APP_SECRET. Token de 60 días
//     que la web renueva sola.
// - Facebook (opcional, a través de la página): META_APP_ID y META_APP_SECRET; si la página tiene Instagram
//   vinculado también sirve para Instagram.
// - TikTok: Content Posting API en modo borrador (MEDIA_UPLOAD): la publicación llega a la bandeja de la app
//   de TikTok y se confirma con un toque. (Para publicar directo hace falta que TikTok audite la app.)
// .env: INSTAGRAM_APP_ID/SECRET, META_APP_ID/SECRET, TIKTOK_CLIENT_KEY/SECRET. Los tokens van en data/redes.json.
import { promises as fs } from 'fs';
import path from 'path';
import { siteUrl } from './seo';

const FILE = path.join(process.cwd(), 'data', 'redes.json');
const GRAPH = () => `${process.env.META_GRAPH_BASE || 'https://graph.facebook.com'}/${process.env.META_GRAPH_VERSION || 'v25.0'}`;
const IG_GRAPH = () => `${process.env.INSTAGRAM_GRAPH_BASE || 'https://graph.instagram.com'}/${process.env.META_GRAPH_VERSION || 'v25.0'}`;
const IG_GRAPH_RAIZ = () => process.env.INSTAGRAM_GRAPH_BASE || 'https://graph.instagram.com';
const IG_API = () => process.env.INSTAGRAM_API_BASE || 'https://api.instagram.com';
const TIKTOK_API = () => process.env.TIKTOK_API_BASE || 'https://open.tiktokapis.com';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Meta = { pageId: string; pageName: string; pageToken: string; igId?: string; igUser?: string; conectado: string };
// expira = 0: el token no caduca (o Meta no dijo cuándo). via: 'unificado' (graph.facebook.com) o 'instagram' (graph.instagram.com)
type Insta = { igId: string; usuario: string; token: string; expira: number; renovado: number; conectado: string; via?: 'instagram' | 'unificado' };
type TikTok = { accessToken: string; refreshToken: string; expira: number; refreshExpira: number; openId: string; nombre?: string; conectado: string };
// productId: id de la prenda, 'cola:<id>' (contenido subido) o 'look:<fecha>' (post de varias prendas). prendas: las que salen.
export type Publicacion = { at: string; productId: string; producto: string; red: 'instagram' | 'facebook' | 'tiktok'; ok: boolean; id?: string; url?: string; error?: string; auto?: boolean; prendas?: string[] };
// Publicación automática diaria (lib/auto-redes.ts). dias: 1 = lunes … 7 = domingo. hora: hora de Madrid.
export type AutoCfg = {
  activo: boolean; hora: number; dias: number[]; redes: ('instagram' | 'tiktok')[];
  relleno?: 'look' | 'prenda' | 'nada';   // si la cola de contenido está vacía: post de 3–4 prendas, una prenda o nada
  siguiente?: string;      // prenda elegida a mano para la próxima
  excluidos?: string[];    // prendas que no se publican nunca en automático
  ultimoDia?: string;      // YYYY-MM-DD (Madrid) de la última publicación automática
  fallosDia?: string; fallos?: number;   // reintentos del día si falla (máx. 3)
};
export const AUTO_POR_DEFECTO: AutoCfg = { activo: false, hora: 13, dias: [1, 2, 3, 4, 5, 6], redes: ['instagram', 'tiktok'], relleno: 'look' };
type Datos = { instagram?: Insta; meta?: Meta; tiktok?: TikTok; publicaciones?: Publicacion[]; auto?: AutoCfg; estilo?: { textos: string[]; at: number } };

async function leer(): Promise<Datos> {
  try { return JSON.parse(await fs.readFile(FILE, 'utf8')); } catch { return {}; }
}
async function guardar(d: Datos) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.' + process.pid + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(d, null, 2), { mode: 0o600 });
  await fs.rename(tmp, FILE);
}

export const unificadoApp = () => !!(process.env.META_APP_ID && process.env.META_APP_SECRET && process.env.META_IG_CONFIG_ID);
export const instagramApp = () => unificadoApp() || !!(process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET);
// Facebook (página) solo si se ha configurado Meta para eso y no para el inicio unificado de Instagram
export const metaApp = () => !!(process.env.META_APP_ID && process.env.META_APP_SECRET) && !process.env.META_IG_CONFIG_ID;
export const tiktokApp = () => !!(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET);

export async function estadoRedes() {
  const d = await leer();
  return {
    instagramApp: instagramApp(), metaApp: metaApp(), tiktokApp: tiktokApp(),
    facebook: d.meta ? { pagina: d.meta.pageName, conectado: d.meta.conectado } : null,
    instagram: d.instagram
      ? { usuario: d.instagram.usuario, conectado: d.instagram.conectado, via: (d.instagram.via || 'instagram') as 'instagram' | 'unificado' | 'facebook', caducada: d.instagram.expira > 0 && d.instagram.expira < Date.now() }
      : d.meta?.igId ? { usuario: d.meta.igUser || d.meta.igId, conectado: d.meta.conectado, via: 'facebook' as 'instagram' | 'unificado' | 'facebook', caducada: false } : null,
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

/* ------------------------------ Instagram: inicio de sesión unificado ------------------------------ */
export const urlConectarUnificado = (redirect: string, state: string) =>
  `https://www.facebook.com/${process.env.META_GRAPH_VERSION || 'v25.0'}/dialog/oauth?` + new URLSearchParams({
    client_id: process.env.META_APP_ID || '', config_id: process.env.META_IG_CONFIG_ID || '', redirect_uri: redirect, response_type: 'code', state,
  });

export async function conectarUnificado(code: string, redirect: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const t = await graph('/oauth/access_token', { client_id: process.env.META_APP_ID!, client_secret: process.env.META_APP_SECRET!, redirect_uri: redirect, code });
    const cuentas = await graph('/me/assigned_instagram_accounts', { fields: 'id,username', access_token: t.access_token });
    const ig = (cuentas.data || [])[0];
    if (!ig?.id) throw new Error('No has elegido ninguna cuenta de Instagram al conectar (o no es profesional). Vuelve a conectar y marca la de EUREKA.');
    const d = await leer();
    const ahora = Date.now();
    d.instagram = { igId: String(ig.id), usuario: ig.username || String(ig.id), token: t.access_token, expira: Number(t.expires_in) > 0 ? ahora + Number(t.expires_in) * 1000 : 0, renovado: ahora, conectado: new Date().toISOString(), via: 'unificado' };
    await guardar(d);
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

/* ------------------------------ Conexión directa con Instagram ------------------------------ */
export const urlConectarInstagram = (redirect: string, state: string) =>
  'https://www.instagram.com/oauth/authorize?' + new URLSearchParams({
    client_id: process.env.INSTAGRAM_APP_ID || '', redirect_uri: redirect, response_type: 'code', state,
    scope: 'instagram_business_basic,instagram_business_content_publish',
  });

async function igGet(url: string, params: Record<string, string>) {
  const r = await fetch(url + '?' + new URLSearchParams(params), { signal: AbortSignal.timeout(30000), cache: 'no-store' });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j?.error?.error_user_msg || j?.error?.message || j?.error_message || `Instagram respondió ${r.status}`);
  return j;
}

export async function conectarInstagram(code: string, redirect: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = await fetch(`${IG_API()}/oauth/access_token`, {
      method: 'POST',
      body: new URLSearchParams({ client_id: process.env.INSTAGRAM_APP_ID!, client_secret: process.env.INSTAGRAM_APP_SECRET!, grant_type: 'authorization_code', redirect_uri: redirect, code: code.replace(/#_$/, '') }),
      signal: AbortSignal.timeout(30000),
    });
    const j: any = await r.json().catch(() => ({}));
    const corto = j?.access_token || j?.data?.[0]?.access_token;
    if (!r.ok || !corto) throw new Error(j?.error_message || j?.error?.message || `Instagram respondió ${r.status}`);
    const largo = await igGet(`${IG_GRAPH_RAIZ()}/access_token`, { grant_type: 'ig_exchange_token', client_secret: process.env.INSTAGRAM_APP_SECRET!, access_token: corto });
    const yo = await igGet(`${IG_GRAPH()}/me`, { fields: 'user_id,username,account_type', access_token: largo.access_token });
    const d = await leer();
    const ahora = Date.now();
    d.instagram = { igId: String(yo.user_id || yo.id), usuario: yo.username, token: largo.access_token, expira: ahora + (Number(largo.expires_in) || 5_184_000) * 1000, renovado: ahora, conectado: new Date().toISOString() };
    await guardar(d);
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

/** El token de Instagram dura 60 días: se renueva solo si tiene más de 1 día y hace más de una semana que no se renueva. */
export async function renovarInstagram(forzar = false): Promise<void> {
  const d = await leer();
  const ig = d.instagram;
  if (!ig || ig.via === 'unificado' || (ig.expira > 0 && ig.expira < Date.now())) return;
  if (!forzar && Date.now() - ig.renovado < 7 * 86_400_000) return;
  if (Date.now() - ig.renovado < 86_400_000) return;
  try {
    const t = await igGet(`${IG_GRAPH_RAIZ()}/refresh_access_token`, { grant_type: 'ig_refresh_token', access_token: ig.token });
    const fresco = await leer();
    if (!fresco.instagram) return;
    fresco.instagram = { ...fresco.instagram, token: t.access_token || ig.token, expira: Date.now() + (Number(t.expires_in) || 5_184_000) * 1000, renovado: Date.now() };
    await guardar(fresco);
  } catch {}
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

export async function desconectar(red: 'instagram' | 'meta' | 'tiktok') {
  const d = await leer();
  delete d[red];
  await guardar(d);
}

/* ------------------------------ Publicar ------------------------------ */
type Cuenta = { igId: string; token: string; api: (ruta: string, params?: Record<string, string>, method?: 'GET' | 'POST') => Promise<any> };
async function igApi(ruta: string, params: Record<string, string> = {}, method: 'GET' | 'POST' = 'GET') {
  const url = `${IG_GRAPH()}${ruta}`;
  const r = method === 'GET'
    ? await fetch(url + '?' + new URLSearchParams(params), { signal: AbortSignal.timeout(30000), cache: 'no-store' })
    : await fetch(url, { method: 'POST', body: new URLSearchParams(params), signal: AbortSignal.timeout(60000) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j?.error?.error_user_msg || j?.error?.message || `Instagram respondió ${r.status}`);
  return j;
}
async function cuentaInstagram(d: Datos): Promise<Cuenta> {
  if (d.instagram) {
    if (d.instagram.expira > 0 && d.instagram.expira < Date.now()) throw new Error('La conexión con Instagram ha caducado: vuelve a conectarla en Panel → Redes.');
    if (d.instagram.via === 'unificado') return { igId: d.instagram.igId, token: d.instagram.token, api: graph };
    await renovarInstagram();
    const ig = (await leer()).instagram || d.instagram;
    return { igId: ig.igId, token: ig.token, api: igApi };
  }
  if (d.meta?.igId) return { igId: d.meta.igId, token: d.meta.pageToken, api: graph };
  throw new Error('Instagram no está conectado (Panel → Redes).');
}

export type Medio = { tipo: 'foto' | 'video'; url: string; portada?: string };

// Espera a que Instagram procese un contenedor (las fotos tardan segundos; los vídeos, hasta unos minutos).
async function esperarIG(graph: Cuenta['api'], id: string, tk: string, vueltas: number, que: string) {
  for (let i = 0; i < vueltas; i++) {
    const r = await graph(`/${id}`, { fields: 'status_code,status', access_token: tk });
    if (r.status_code === 'FINISHED') return;
    if (r.status_code === 'ERROR' || r.status_code === 'EXPIRED') throw new Error(`Instagram no ha podido procesar ${que}${r.status ? ` (${r.status})` : ''}.`);
    await sleep(5000);
  }
  throw new Error(`Instagram está tardando demasiado en procesar ${que}. Se volverá a intentar.`);
}

async function instagram(c: Cuenta, medios: Medio[], texto: string): Promise<{ id: string; url?: string }> {
  const graph = c.api;
  const tk = c.token;
  const lista = medios.slice(0, 10);
  const hayVideo = lista.some((m) => m.tipo === 'video');
  let contenedor: string;
  if (lista.length === 1) {
    const m = lista[0];
    contenedor = m.tipo === 'video'
      ? (await graph(`/${c.igId}/media`, { media_type: 'REELS', video_url: m.url, caption: texto, share_to_feed: 'true', ...(m.portada ? { cover_url: m.portada } : {}), access_token: tk }, 'POST')).id
      : (await graph(`/${c.igId}/media`, { image_url: m.url, caption: texto, access_token: tk }, 'POST')).id;
  } else {
    const hijos: string[] = [];
    for (const m of lista) {
      const id = (await graph(`/${c.igId}/media`, { ...(m.tipo === 'video' ? { media_type: 'VIDEO', video_url: m.url } : { image_url: m.url }), is_carousel_item: 'true', access_token: tk }, 'POST')).id;
      if (m.tipo === 'video') await esperarIG(graph, id, tk, 72, 'el vídeo');
      hijos.push(id);
    }
    contenedor = (await graph(`/${c.igId}/media`, { media_type: 'CAROUSEL', children: hijos.join(','), caption: texto, access_token: tk }, 'POST')).id;
  }
  await esperarIG(graph, contenedor, tk, hayVideo ? 72 : 20, hayVideo ? 'el vídeo' : 'las fotos');
  const pub = await graph(`/${c.igId}/media_publish`, { creation_id: contenedor, access_token: tk }, 'POST');
  let url: string | undefined;
  try { url = (await graph(`/${pub.id}`, { fields: 'permalink', access_token: tk })).permalink; } catch {}
  return { id: pub.id, url };
}

/** Textos de las últimas publicaciones de su Instagram, para que la IA escriba con el mismo estilo (se guardan 1 semana). */
export async function estiloInstagram(): Promise<string[]> {
  const d = await leer();
  if (d.estilo && Date.now() - d.estilo.at < 7 * 864e5) return d.estilo.textos;
  try {
    const c = await cuentaInstagram(d);
    const r = await c.api(`/${c.igId}/media`, { fields: 'caption,timestamp', limit: '15', access_token: c.token });
    const textos = (r.data || []).map((x: any) => String(x.caption || '').trim()).filter((t: string) => t.length > 20).slice(0, 10);
    const fresco = await leer();
    fresco.estilo = { textos, at: Date.now() };
    await guardar(fresco);
    return textos;
  } catch {
    return d.estilo?.textos || [];
  }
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

async function tiktok(medios: Medio[], titulo: string, texto: string): Promise<{ id: string; video?: boolean }> {
  const tk = await tokenTikTokVigente();
  const video = medios.find((m) => m.tipo === 'video');
  const fotos = medios.filter((m) => m.tipo === 'foto').map((m) => m.url);
  // Vídeo: llega a la bandeja de TikTok (borrador); el texto se pega allí al publicar.
  const r = video
    ? await fetch(`${TIKTOK_API()}/v2/post/publish/inbox/video/init/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ source_info: { source: 'PULL_FROM_URL', video_url: video.url } }),
        signal: AbortSignal.timeout(30000),
      })
    : await fetch(`${TIKTOK_API()}/v2/post/publish/content/init/`, {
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
  return { id: j?.data?.publish_id, video: !!video };
}

export type ResultadoRed = { red: Publicacion['red']; ok: boolean; url?: string; error?: string; nota?: string };

export async function publicar(p: { id: string; name: string }, srcs: string[], texto: string, redes: Publicacion['red'][], opts: { auto?: boolean } = {}): Promise<ResultadoRed[]> {
  return publicarMedios(p, srcs.map((s) => ({ tipo: 'foto' as const, url: fotoRedes(s) })), texto, redes, opts);
}

/** Publica fotos y/o vídeos (ya como URL públicas) en las redes indicadas. */
export async function publicarMedios(p: { id: string; name: string }, medios: Medio[], texto: string, redes: Publicacion['red'][], opts: { auto?: boolean; prendas?: string[] } = {}): Promise<ResultadoRed[]> {
  const d = await leer();
  const fotos = medios;
  const out: ResultadoRed[] = [];
  for (const red of redes) {
    try {
      if (red === 'facebook' && !d.meta) throw new Error('Facebook no está conectado (Panel → Redes).');
      if (red === 'facebook' && fotos.some((m) => m.tipo === 'video')) throw new Error('Los vídeos no se publican en Facebook desde la web.');
      const r: { id: string; url?: string; video?: boolean } = red === 'instagram' ? await instagram(await cuentaInstagram(d), fotos, texto) : red === 'facebook' ? await facebook(d.meta!, fotos.map((m) => m.url), texto) : await tiktok(fotos, p.name, texto);
      out.push({ red, ok: true, url: r.url, nota: red === 'tiktok' ? (r.video ? 'El vídeo llega a la bandeja de TikTok: ábrelo, pega el texto y publica.' : 'Llega como borrador a la app de TikTok: ábrela y confirma la publicación.') : undefined });
      (d.publicaciones ||= []).push({ at: new Date().toISOString(), productId: p.id, producto: p.name, red, ok: true, id: r.id, url: r.url, ...(opts.auto ? { auto: true } : {}), ...(opts.prendas?.length ? { prendas: opts.prendas } : {}) });
    } catch (e: any) {
      const error = e?.message || String(e);
      out.push({ red, ok: false, error });
      (d.publicaciones ||= []).push({ at: new Date().toISOString(), productId: p.id, producto: p.name, red, ok: false, error, ...(opts.auto ? { auto: true } : {}), ...(opts.prendas?.length ? { prendas: opts.prendas } : {}) });
    }
  }
  const fresco = await leer();   // por si se renovó el token de TikTok (o cambió la config) mientras tanto: se conserva lo demás
  fresco.publicaciones = (d.publicaciones || []).slice(-300);
  await guardar(fresco);
  return out;
}

export async function leerAuto(): Promise<AutoCfg> { return { ...AUTO_POR_DEFECTO, ...((await leer()).auto || {}) }; }
export async function guardarAuto(cambios: Partial<AutoCfg>): Promise<AutoCfg> {
  const d = await leer();
  d.auto = { ...AUTO_POR_DEFECTO, ...(d.auto || {}), ...cambios };
  await guardar(d);
  return d.auto;
}
export async function todasPublicaciones(): Promise<Publicacion[]> { return (await leer()).publicaciones || []; }

export async function publicacionesDe(productId: string) {
  return ((await leer()).publicaciones || []).filter((x) => x.productId === productId).slice(-10).reverse();
}
