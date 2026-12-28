// IA de EUREKA: mira las fotos de una prenda y escribe su descripción para la web y el texto para redes.
// Usa la API de Claude (Anthropic). Configuración en el .env del servidor:
//   ANTHROPIC_API_KEY=...            (obligatoria; se saca en console.anthropic.com)
//   EUREKA_IA_MODELO=claude-sonnet-5-5  (opcional; claude-haiku-5-5 es más barato)
import { promises as fs } from 'fs';
import path from 'path';
import sharp from 'sharp';
import type { Product } from './types';
import { UPLOAD_DIR } from './uploads';
import { TITULAR } from './legal';

export const iaConfigurada = () => !!process.env.ANTHROPIC_API_KEY;
const MODELO = () => process.env.EUREKA_IA_MODELO || 'claude-sonnet-5-5';

export type TextoIA = { descripcion: string; caption: string; colores: string[] };
export type ResultadoIA = ({ ok: true } & TextoIA) | { ok: false; error: string };

const sinFoto = (u?: string) => !u || /sin-foto|placeholder/i.test(u);

// Lee una foto de la web desde el disco (o la URL) y la deja pequeña: basta para describirla y es más barato.
async function leerFoto(src: string): Promise<string | null> {
  try {
    let buf: Buffer | null = null;
    const media = /^\/media\/([\w.-]+)$/.exec(src);
    if (media) buf = await fs.readFile(path.join(UPLOAD_DIR, media[1]));
    else if (src.startsWith('archivo:') && path.resolve(src.slice(8)).startsWith(path.join(process.cwd(), 'data', 'redes') + path.sep)) buf = await fs.readFile(path.resolve(src.slice(8)));   // fotograma de un vídeo
    else if (/^\/(img|uploads)\/[\w\-./%]+$/.test(src) && !src.includes('..')) buf = await fs.readFile(path.join(process.cwd(), 'public', decodeURIComponent(src)));
    else if (/^https?:\/\//.test(src)) {
      const r = await fetch(src, { signal: AbortSignal.timeout(10000) });
      if (r.ok) buf = Buffer.from(await r.arrayBuffer());
    }
    if (!buf) return null;
    const out = await sharp(buf).rotate().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
    return out.toString('base64');
  } catch {
    return null;
  }
}

const INSTRUCCIONES = `Eres la redactora de EUREKA, una tienda de moda de mujer en Écija (Sevilla) con tienda física en ${TITULAR.domicilio} y tienda online eurekamoda.com. El estilo de la marca es cálido, cercano y con buena vibra ("estilo con buena vibra"), en español de España, sin sonar a anuncio exagerado.

Te paso las fotos de UNA prenda y sus datos. Escribe:
1. "descripcion": la descripción para la ficha de la web. Dos párrafos cortos (entre 60 y 110 palabras en total): primero cómo es la prenda (corte, largo, cuello, mangas, detalles, cómo cae, el aspecto del tejido); después con qué combinarla y para qué planes. Sin emojis, sin hashtags, sin precio.
2. "caption": el texto para publicar en Instagram, Facebook y TikTok. 2 o 3 frases con gancho y 2-4 emojis, una línea final que diga que está disponible en la tienda de Écija y en eurekamoda.com, y al final entre 5 y 8 hashtags que incluyan #eurekamoda #ecija #modamujer.
3. "colores": los colores de la prenda que se ven en las fotos, en español, con la primera letra en mayúscula (por ejemplo "Beige", "Verde botella").

Reglas importantes:
- Describe SOLO lo que se ve. No inventes composición (algodón, lana…), marca, medidas, tallas ni cuidados. Si el tejido no se distingue, habla de su aspecto ("punto grueso", "acabado satinado", "con brillo").
- Si en la foto salen otras prendas o accesorios, céntrate en la que da nombre al producto.
- Responde SOLO con un objeto JSON válido con las claves "descripcion", "caption" y "colores". Nada más.`;

export async function describirPrenda(p: Product, categoria?: string): Promise<ResultadoIA> {
  if (!iaConfigurada()) return { ok: false, error: 'Falta poner ANTHROPIC_API_KEY en el .env del servidor.' };
  const fuentes = Array.from(new Set([p.image, ...(p.images || []), ...Object.values(p.colorImages || {})].filter((u): u is string => !sinFoto(u)))).slice(0, 4);
  const fotos = (await Promise.all(fuentes.map(leerFoto))).filter((x): x is string => !!x);
  if (!fotos.length) return { ok: false, error: 'La prenda no tiene fotos (o no se han podido leer). Sube al menos una.' };

  const datos = [
    `Nombre: ${p.name}`,
    categoria ? `Categoría: ${categoria}` : '',
    p.price ? `Precio: ${(p.price / 100).toFixed(2).replace('.', ',')} €` : '',
    p.sizes?.length ? `Tallas: ${p.sizes.join(', ')}` : '',
    p.colors?.length ? `Colores indicados por la tienda: ${p.colors.join(', ')}` : '',
    p.description ? `Descripción actual (mejórala si quieres): ${p.description}` : '',
  ].filter(Boolean).join('\n');

  let res: Response;
  try {
    res = await fetch((process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '') + '/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY!, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODELO(),
        max_tokens: 1500,
        system: INSTRUCCIONES,
        messages: [{
          role: 'user',
          content: [
            ...fotos.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })),
            { type: 'text', text: datos },
          ],
        }],
      }),
      signal: AbortSignal.timeout(90000),
    });
  } catch (e: any) {
    return { ok: false, error: 'No se ha podido conectar con la IA: ' + (e?.message || e) };
  }
  const j: any = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = j?.error?.message || `error ${res.status}`;
    if (res.status === 401) return { ok: false, error: 'La clave ANTHROPIC_API_KEY no es válida.' };
    if (res.status === 429) return { ok: false, error: 'La IA está saturada o se ha llegado al límite de uso. Prueba en un minuto.' };
    if (/credit|billing|balance/i.test(msg)) return { ok: false, error: 'La cuenta de la IA no tiene saldo (console.anthropic.com → Billing).' };
    return { ok: false, error: 'La IA ha respondido con un error: ' + msg };
  }
  const texto = (j?.content || []).filter((b: any) => b?.type === 'text').map((b: any) => b.text).join('\n');
  const m = texto.match(/\{[\s\S]*\}/);
  try {
    const o = JSON.parse(m ? m[0] : texto);
    const descripcion = String(o.descripcion || '').trim();
    if (!descripcion) throw new Error('vacía');
    return { ok: true, descripcion, caption: String(o.caption || '').trim(), colores: Array.isArray(o.colores) ? o.colores.map(String).slice(0, 8) : [] };
  } catch {
    return { ok: false, error: 'La IA no ha devuelto un texto válido. Vuelve a intentarlo.' };
  }
}

/* ------------------------------ Texto para un post (vídeo, fotos o look de varias prendas) ------------------------------ */
const INSTRUCCIONES_POST = `Eres quien lleva el Instagram y el TikTok de EUREKA, una tienda de moda de mujer en Écija (Sevilla) con tienda física en ${TITULAR.domicilio} y tienda online eurekamoda.com.

Te paso imágenes de una publicación (fotos o fotogramas de un vídeo), los datos de las prendas que salen y, a veces, una nota de la dueña con lo que quiere contar. Escribe el texto (caption) de la publicación.

Cómo escribir:
- Si te paso textos de publicaciones anteriores de la cuenta, IMITA SU ESTILO: tono, largo, forma de saludar, uso de emojis, mayúsculas, si ponen precios o no, y sus hashtags habituales. Es lo más importante.
- Si no hay ejemplos: tono cálido y cercano, con buena vibra, en español de España, 2–4 frases con gancho y 2–5 emojis, sin sonar a anuncio exagerado.
- Si hay nota de la dueña, el texto gira en torno a eso.
- Nombra las prendas por su nombre. Puedes poner precios y tallas si te los paso.
- Cierra diciendo que está en la tienda de Écija y en eurekamoda.com.
- Termina con 5–8 hashtags (incluye #eurekamoda y #ecija).
- Describe solo lo que se ve o te digo. No inventes descuentos, tejidos, fechas ni envíos gratis.
- Responde SOLO con un objeto JSON válido: {"caption": "..."}. Nada más.`;

export type PrendaPost = { nombre: string; precio?: number; tallas?: string[]; colores?: string[]; categoria?: string; descripcion?: string };

export async function escribirPost(o: { tipo: 'video' | 'mixto' | 'fotos' | 'look'; imagenes: string[]; prendas: PrendaPost[]; nota?: string; ejemplos?: string[] }): Promise<{ ok: true; caption: string } | { ok: false; error: string }> {
  if (!iaConfigurada()) return { ok: false, error: 'Falta poner ANTHROPIC_API_KEY en el .env del servidor.' };
  const fotos = (await Promise.all(o.imagenes.slice(0, 6).map(leerFoto))).filter((x): x is string => !!x);
  const datos = [
    o.tipo === 'video' ? 'Tipo: vídeo (reel). Las imágenes son fotogramas del vídeo.' : o.tipo === 'mixto' ? 'Tipo: carrusel con vídeo y fotos. Algunas imágenes son fotogramas del vídeo.' : o.tipo === 'look' ? 'Tipo: carrusel de fotos con varias prendas (un post de novedades/looks).' : 'Tipo: post de fotos.',
    o.nota ? `Nota de la dueña (lo que quiere contar): ${o.nota}` : '',
    o.prendas.length ? 'Prendas que salen:\n' + o.prendas.map((p) => `- ${p.nombre}${p.precio ? ` · ${(p.precio / 100).toFixed(2).replace('.', ',')} €` : ''}${p.tallas?.length ? ` · tallas ${p.tallas.join(', ')}` : ''}${p.colores?.length ? ` · colores ${p.colores.join(', ')}` : ''}${p.categoria ? ` · ${p.categoria}` : ''}${p.descripcion ? ` · ${p.descripcion.slice(0, 200)}` : ''}`).join('\n') : 'No me dicen qué prendas salen: habla de lo que se ve.',
    o.ejemplos?.length ? 'Textos de publicaciones anteriores de la cuenta (imita su estilo):\n' + o.ejemplos.slice(0, 8).map((t, i) => `--- Ejemplo ${i + 1} ---\n${t.slice(0, 900)}`).join('\n') : '',
  ].filter(Boolean).join('\n\n');
  let res: Response;
  try {
    res = await fetch((process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '') + '/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY!, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODELO(), max_tokens: 1200, system: INSTRUCCIONES_POST,
        messages: [{ role: 'user', content: [...fotos.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: datos }] }],
      }),
      signal: AbortSignal.timeout(90000),
    });
  } catch (e: any) {
    return { ok: false, error: 'No se ha podido conectar con la IA: ' + (e?.message || e) };
  }
  const j: any = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = j?.error?.message || `error ${res.status}`;
    if (res.status === 401) return { ok: false, error: 'La clave ANTHROPIC_API_KEY no es válida.' };
    if (/credit|billing|balance/i.test(msg)) return { ok: false, error: 'La cuenta de la IA no tiene saldo (console.anthropic.com → Billing).' };
    return { ok: false, error: 'La IA ha respondido con un error: ' + msg };
  }
  const texto = (j?.content || []).filter((b: any) => b?.type === 'text').map((b: any) => b.text).join('\n');
  const m = texto.match(/\{[\s\S]*\}/);
  try {
    const caption = String(JSON.parse(m ? m[0] : texto).caption || '').trim();
    if (!caption) throw new Error('vacío');
    return { ok: true, caption: caption.slice(0, 2200) };
  } catch {
    return { ok: false, error: 'La IA no ha devuelto un texto válido.' };
  }
}
