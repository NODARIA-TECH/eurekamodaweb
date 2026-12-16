'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import * as XLSX from 'xlsx';
import {
  createProduct, updateProduct, deleteProduct, getProduct,
  upsertProductBySku, upsertProductByName, listCategories, createCategory, listProducts,
  setProductHidden,
} from '@/lib/store';
import { requireAdmin } from '@/lib/admin-auth';
import { ponerStockFs, asegurarProductoFs, asegurarVariantesFs, lanzarVolcadoFs } from '@/lib/facturascripts';
import { saveUploadBuffer, saveUploadBufferOnce, sniffImage, saveUploadFile, uploadedExists } from '@/lib/uploads';
import { readStaged, dropStaged } from '@/lib/chunked';
import { unzipSync } from 'fflate';
const realSrc = (src?: string) => !!src && /^(\/media\/|\/uploads\/|\/img\/|https?:)/.test(src);
import { buildVariants, combos, totalStock, vkey } from '@/lib/variants';
import type { Variant, Product } from '@/lib/types';
import { toCents } from '@/lib/money';
import {
  headerKey, pick, parseColors, parseSizes, parseEuroCents, parseStock, cleanCategory, slugify,
} from '@/lib/catalog-normalize';

const PLACEHOLDER = '26998033';

// Avisa a n8n (webhook) de que el catálogo ha cambiado, para que vuelque a FacturaScripts
// al momento. Si N8N_CATALOG_WEBHOOK no está configurado, no hace nada. Nunca lanza error.
async function pingCatalogSync(): Promise<void> {
  const url = process.env.N8N_CATALOG_WEBHOOK;
  if (!url) return;
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"source":"web-catalog"}',
      signal: AbortSignal.timeout(3000),
    });
  } catch { /* fire-and-forget: el catálogo ya está guardado en la web */ }
}

function refresh(id?: string) {
  revalidatePath('/admin/productos');
  revalidatePath('/tienda');
  revalidatePath('/');
  if (id) revalidatePath(`/producto/${id}`);
}

const list = (v: FormDataEntryValue | null) =>
  String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);

/* ---------- Alta rápida: crea y abre la ficha para completarla ---------- */
export async function createProductQuick(fd: FormData) {
  requireAdmin();
  const name = String(fd.get('name') || '').trim();
  if (!name) redirect('/admin/productos');
  const p = await createProduct({
    name,
    category: String(fd.get('category') || 'vestidos'),
    price: toCents(String(fd.get('price') || '0')),
    stock: parseInt(String(fd.get('stock') || '0'), 10) || 0,
    image: PLACEHOLDER,
  });
  refresh();
  await pingCatalogSync();
  const fsr = await asegurarProductoFs(p);   // que la pistola del TPV la reconozca desde ya
  redirect(`/admin/productos/${p.id}?nuevo=1` + (fsr.ok ? '&fsp=' + fsr.accion : `&fsp=${fsr.motivo}`));
}

/* ---------- Guardar ficha completa (datos + variantes + fotos) ---------- */
export async function saveProduct(fd: FormData) {
  requireAdmin();
  const id = String(fd.get('id') || '');
  const p = await getProduct(id);
  if (!p) redirect('/admin/productos');

  // Fotos del producto: [principal, ...galería]
  let imgs = [p!.image, ...(p!.images || [])].filter((x) => x && x !== PLACEHOLDER);
  const quitar = new Set(fd.getAll('quitar').map(String));
  imgs = imgs.filter((x) => !quitar.has(x));
  const fotoErr: string[] = [];
  // Fotos ya subidas por trozos desde la ficha (PhotoUploader)
  for (const u of fd.getAll('galeria_url').map(String)) {
    if (await uploadedExists(u)) imgs.push(u); else fotoErr.push('una foto nueva se perdió en el servidor (vuelve a subirla)');
  }
  // Compatibilidad: fotos enviadas con el formulario (sistema anterior)
  for (const f of fd.getAll('galeria')) {
    const r = await saveUploadFile(f);
    if (r && r.ok) imgs.push(r.src); else if (r) fotoErr.push(`${(f as File).name}: ${r.error}`);
  }
  const principal = String(fd.get('principal') || '');
  if (principal && imgs.includes(principal)) imgs = [principal, ...imgs.filter((x) => x !== principal)];
  // Si solo tenía la foto de prueba, la primera foto real nueva pasa a ser la principal.
  if (!realSrc(imgs[0])) { const firstReal = imgs.find((x) => realSrc(x)); if (firstReal) imgs = [firstReal, ...imgs.filter((x) => x !== firstReal)]; }
  imgs = Array.from(new Set(imgs));

  // Variantes
  const sizes = list(fd.get('tallas'));
  const colors = list(fd.get('colores'));

  // Foto por color: subir nueva, elegir una de la galería, mantener o quitar.
  const colorImages: Record<string, string> = {};
  for (const c of colors) {
    const sent = String(fd.get(`cfoto_url:${c}`) || '');
    let uploaded = sent && (await uploadedExists(sent)) ? sent : null;
    if (!uploaded) {
      const r = await saveUploadFile(fd.get(`cfoto:${c}`));
      if (r && r.ok) uploaded = r.src; else if (r) fotoErr.push(`foto del color ${c}: ${r.error}`);
    }
    const choice = String(fd.get(`cpick:${c}`) || '__keep');
    if (uploaded) colorImages[c] = uploaded;
    else if (choice === '__none') continue;
    else if (choice === '__keep') { if (p!.colorImages?.[c]) colorImages[c] = p!.colorImages[c]; }
    else colorImages[c] = choice;
  }

  // Stock: por talla × color (cuadrícula) o total.
  let variants: Variant[] | undefined;
  let stock = Math.max(0, parseInt(String(fd.get('stock') ?? p!.stock), 10) || 0);
  if (String(fd.get('vmode')) === '1') {
    const cells: Record<string, number> = {};
    for (const c of combos(sizes, colors)) {
      const k = vkey(c.size, c.color);
      cells[k] = Math.max(0, parseInt(String(fd.get(`vs:${k}`) ?? '0'), 10) || 0);
    }
    variants = buildVariants(p!.sku || p!.id, p!.variants, sizes, colors, cells);
    if (variants) stock = totalStock(variants);
  }

  // Fotos extra por color (zoom, detalle…): conservar menos las marcadas para quitar
  const cquitar = new Set(fd.getAll('cquitar').map(String)); // "color|url"
  const colorGallery: Record<string, string[]> = {};
  for (const c of colors) {
    if (!p!.colorGallery || !(c in p!.colorGallery)) continue;
    colorGallery[c] = p!.colorGallery[c].filter((u) => !cquitar.has(`${c}|${u}`));
  }

  await updateProduct(id, {
    colorGallery: Object.keys(colorGallery).length ? colorGallery : undefined,
    name: String(fd.get('name') || p!.name).trim() || p!.name,
    category: String(fd.get('category') || p!.category),
    price: toCents(String(fd.get('price') || '0')) || p!.price,
    stock,
    variants,
    badge: String(fd.get('badge') || '').trim() || undefined,
    description: String(fd.get('description') || '').trim() || undefined,
    details: String(fd.get('details') || '').trim() || undefined,
    sizes: sizes.length ? sizes : undefined,
    colors: colors.length ? colors : undefined,
    colorImages: Object.keys(colorImages).length ? colorImages : undefined,
    image: imgs[0] || PLACEHOLDER,
    images: imgs.slice(1),
  });
  refresh(id);
  await pingCatalogSync();
  // Stock cambiado a mano: se manda también a FacturaScripts; si no, n8n lo devolvería al de FacturaScripts
  // Y que la prenda exista en FacturaScripts (si no estaba, se crea con este stock).
  let fsq = '';
  const nuevo = await getProduct(id);
  const fsp = nuevo ? await asegurarProductoFs(nuevo) : null;
  if (fsp) fsq += fsp.ok ? (fsp.accion === 'creado' ? '&fsp=creado' : '') : fsp.motivo === 'error' ? '&fsp=error&fsd=' + encodeURIComponent((fsp.detalle || '').slice(0, 120)) : '';
  const recienCreado = !!(fsp?.ok && fsp.accion === 'creado');
  // Tallas/colores: cada una es una variante en FacturaScripts con su stock (las nuevas se crean con el de la web)
  const fsv = nuevo?.variants?.some((v) => v.sku) && fsp?.ok ? await asegurarVariantesFs(nuevo) : null;
  if (fsv && !fsv.ok && !fsq.includes('fsd=')) fsq += '&fsp=error&fsd=' + encodeURIComponent(('Tallas: ' + (fsv.motivo === 'error' ? fsv.detalle || '' : fsv.motivo)).slice(0, 120));
  const cambios: { ref: string; qty: number }[] = [];
  if (nuevo?.variants?.some((v) => v.sku)) {
    const antes = new Map((p!.variants || []).filter((v) => v.sku).map((v) => [v.sku!, v.stock]));
    for (const v of nuevo.variants) if (v.sku && antes.has(v.sku) && antes.get(v.sku) !== v.stock) cambios.push({ ref: v.sku, qty: v.stock });
  } else if (stock !== p!.stock && p!.sku && !recienCreado) cambios.push({ ref: p!.sku, qty: stock });
  let fsMal: string | null = null;
  for (const c of cambios) {
    const r = await ponerStockFs(c.ref, c.qty);
    if (!r.ok) { fsMal = `&fs=${r.motivo}` + (r.detalle && !fsq.includes('fsd=') ? '&fsd=' + encodeURIComponent(r.detalle.slice(0, 120)) : ''); break; }
  }
  if (cambios.length) fsq += fsMal ?? '&fs=ok';
  redirect(`/admin/productos/${id}?ok=1${fsq}` + (fotoErr.length ? '&ferr=' + encodeURIComponent(fotoErr.slice(0, 4).join(' · ')) : ''));
}

// Botón Ocultar / Mostrar en la tienda
export async function toggleHidden(fd: FormData) {
  requireAdmin();
  const id = String(fd.get('id') || '');
  const hide = fd.get('hide') === '1';
  await setProductHidden(id, hide);
  refresh(id);
  const back = String(fd.get('back') || '');
  redirect(back.startsWith('/admin/') ? back : '/admin/productos');
}

export async function removeProduct(fd: FormData) {
  requireAdmin();
  await deleteProduct(String(fd.get('id')));
  refresh();
  redirect('/admin/productos?borrado=1');
}

/* ---------- Importar catálogo (Excel / CSV) ---------- */

// CSV con comillas, BOM y separador auto (',' o ';' del Excel español)
function parseCsv(text: string): Record<string, string>[] {
  text = text.replace(/^﻿/, '');
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim().length);
  if (!lines.length) return [];
  const delim = (lines[0].match(/;/g)?.length || 0) > (lines[0].match(/,/g)?.length || 0) ? ';' : ',';
  const parseLine = (line: string): string[] => {
    const out: string[] = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === delim) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out;
  };
  const headers = parseLine(lines[0]).map(headerKey);
  return lines.slice(1).map((line) => {
    const cells = parseLine(line);
    const o: Record<string, string> = {};
    headers.forEach((h, idx) => { if (h) o[h] = (cells[idx] ?? '').trim(); });
    return o;
  });
}

async function rowsFromFile(file: File): Promise<Record<string, string>[]> {
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const wb = XLSX.read(Buffer.from(await file.arrayBuffer()), { type: 'buffer' });
    const sheet = wb.SheetNames.find((n) => /producto/i.test(n)) || wb.SheetNames[0];
    const json = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[sheet], { defval: '', raw: true });
    return json.map((r) => {
      const o: Record<string, string> = {};
      for (const k of Object.keys(r)) { const key = headerKey(k); if (key) o[key] = String(r[k] ?? '').trim(); }
      return o;
    });
  }
  return parseCsv(await file.text());
}

export async function importCsv(fd: FormData) {
  requireAdmin();
  const file = fd.get('file') as unknown as File | null;
  if (!file || typeof (file as any).arrayBuffer !== 'function') redirect('/admin/productos');
  const rows = await rowsFromFile(file as File);

  const cats = await listCategories();
  const slugs = new Set(cats.map((c) => c.slug));
  let created = 0, updated = 0, untouched = 0;
  const skipped: string[] = [];
  // Por defecto, "solo completar lo que falta": lo que ya está bien en la web no se toca.
  const fillOnly = fd.get('modo') !== 'todo';

  for (const r of rows) {
    const name = pick(r, ['nombre', 'name', 'producto']).replace(/\s+/g, ' ').trim();
    if (!name) continue;
    const price = parseEuroCents(pick(r, ['precio_pvp', 'precio', 'pvp', 'precio_eur']));
    if (!price) { skipped.push(name); continue; } // sin precio no se publica (evita productos a 0 €)

    const catName = cleanCategory(pick(r, ['categoria', 'category'])) || 'Tops';
    const slug = slugify(catName) || 'tops';
    if (!slugs.has(slug)) { await createCategory({ name: catName, slug, image: PLACEHOLDER }); slugs.add(slug); }

    const tallasRaw = pick(r, ['tallas', 'talla', 'sizes']);
    const data = {
      name,
      price,
      category: slug,
      stock: parseStock(pick(r, ['stock_inicial', 'stock', 'unidades'])),
      sizes: tallasRaw ? parseSizes(tallasRaw) ?? [] : undefined,
      colors: parseColors(pick(r, ['colores', 'color', 'colors'])),
      description: pick(r, ['descripcion', 'description']) || undefined,
      details: pick(r, ['composicion_y_cuidados', 'composicion', 'cuidados', 'detalles']) || undefined,
      badge: pick(r, ['etiqueta', 'badge']) || undefined,
      keepStock: true, // al actualizar, el stock lo manda FacturaScripts
      previousName: pick(r, ['nombre_anterior', 'antes_se_llamaba']) || undefined,
      variantStockText: pick(r, ['stock_por_talla_y_color', 'stock_por_variante', 'stock_por_talla', 'stock_por_color']) || undefined,
      fillOnly,
    };
    const sku = pick(r, ['referencia', 'sku', 'ref']);
    const { previousName, ...bySku } = data;
    const res = sku ? await upsertProductBySku({ sku, ...bySku }) : await upsertProductByName(data);
    if (res.created) created++; else if (res.changed) updated++; else untouched++;
  }
  refresh();
  await pingCatalogSync();
  if (created) lanzarVolcadoFs(await listProducts());   // las nuevas, también a FacturaScripts (en segundo plano)
  const q = new URLSearchParams({ imp: '1', c: String(created), u: String(updated), t: String(untouched), s: String(skipped.length), m: fillOnly ? 'f' : 'a' });
  if (skipped.length) q.set('sn', skipped.slice(0, 8).join(' · '));
  redirect('/admin/productos?' + q.toString());
}


/* ---------- Fotos en lote (varias imágenes o un ZIP) ----------
   El nombre de cada archivo dice dónde va:
     "Jersey peluche.jpg"                 -> foto principal del producto
     "Jersey peluche__Amarillo.jpg"       -> foto del color Amarillo
     "Jersey peluche (2).jpg"             -> foto extra de la galería
     "PEK-0951.jpg" / "PEK-0951__Negro.jpg" -> por referencia
   El producto se busca por referencia, por nombre exacto (sin tildes ni mayúsculas)
   o, si no, por el nombre que más se parezca (si no hay duda). */
const IMG_RE = /\.(jpe?g|jfif|png|webp|avif|gif|heic|heif|tiff?|bmp)$/i;
const nrm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[_.]+/g, ' ').replace(/\s+/g, ' ').trim();
const toks = (s: string) => nrm(s).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter((w) => w.length >= 3);

function findProduct(products: Product[], key: string): Product | undefined {
  const ref = /^pek[\s-]?(\d{3,})$/i.exec(key.trim());
  if (ref) return products.find((p) => (p.sku || '').toUpperCase() === `PEK-${ref[1]}`);
  const k = nrm(key);
  const exact = products.find((p) => nrm(p.name) === k) || products.find((p) => (p.aliases || []).some((a) => nrm(a) === k));
  if (exact) return exact;
  const kt = toks(key);
  if (!kt.length) return undefined;
  const scored = products
    .map((p) => { const pt = new Set(toks(p.name)); return { p, s: kt.filter((t) => pt.has(t)).length / kt.length }; })
    .sort((a, b) => b.s - a.s);
  if (scored[0] && scored[0].s >= 0.75 && (!scored[1] || scored[0].s - scored[1].s >= 0.15)) return scored[0].p;
  return undefined;
}

type InFile = { name: string; data: Buffer };
// Añade a la lista las imágenes de un archivo (foto suelta o ZIP con fotos dentro).
function collect(files: InFile[], name: string, buf: Buffer, notes: string[]) {
  const isZip = /\.zip$/i.test(name) || (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04);
  if (isZip) {
    try {
      const entries = unzipSync(new Uint8Array(buf));
      for (const [path, data] of Object.entries(entries)) {
        const base = path.split('/').pop() || '';
        if (!data.length || path.startsWith('__MACOSX') || base.startsWith('.')) continue;
        if (!IMG_RE.test(base) && !sniffImage(Buffer.from(data))) continue;   // también fotos sin extensión
        files.push({ name: base, data: Buffer.from(data) });
      }
    } catch { notes.push(`${name}: el ZIP está dañado o incompleto`); }
  } else if (sniffImage(buf)) files.push({ name, data: buf });
  else notes.push(`${name}: no es una foto ni un ZIP (o está dañada)`);
}

// Lote subido por trozos desde el panel (BatchPhotoUpload): coloca las fotos y devuelve la dirección del resultado.
export async function importStagedPhotos(ids: string[]): Promise<string> {
  requireAdmin();
  const files: InFile[] = [];
  const notes: string[] = [];
  for (const id of (Array.isArray(ids) ? ids : []).slice(0, 400)) {
    const st = await readStaged(String(id));
    if (!st) { notes.push('un archivo no llegó completo al servidor (vuelve a subirlo)'); continue; }
    collect(files, st.name, st.data, notes);
  }
  const q = await placePhotos(files.slice(0, 400), notes);
  for (const id of ids) await dropStaged(String(id)).catch(() => undefined);
  return '/admin/productos?' + q;
}

export async function importPhotos(fd: FormData) {
  requireAdmin();
  // 1) Reunir imágenes (sueltas o dentro de ZIPs)
  const files: InFile[] = [];
  const notes0: string[] = [];
  for (const v of fd.getAll('fotos')) {
    const f = v as unknown as File;
    if (!f || typeof (f as any).arrayBuffer !== 'function' || !f.size) continue;
    const buf = Buffer.from(await f.arrayBuffer());
    collect(files, f.name || 'foto', buf, notes0);
    if (files.length > 300) break;
  }
  redirect('/admin/productos?' + (await placePhotos(files, notes0)));
}

async function placePhotos(files: InFile[], notes: string[]): Promise<string> {
  // 2) Repartir por producto. Nunca sustituye una foto que ya está puesta: solo rellena huecos.
  //    · Sin foto principal real (vacía o de prueba): la primera que llegue hace de principal.
  //    · "Producto__Color": foto de ese color si aún no tiene; si ya tiene, va a la galería de ese color.
  //    · "Producto__Color (2)": galería de ese color.   · "Producto (2)": galería del producto.
  //    · "Producto": principal si no tiene; si ya tiene, se añade a la galería.
  const products = await listProducts();
  type Change = { image?: string; images: string[]; colorImages: Record<string, string>; colorGallery: Record<string, string[]> };
  const changes = new Map<string, Change>();
  const unmatched: string[] = [];
  let assigned = 0, already = 0;
  const real = (src?: string) => !!src && /^(\/media\/|\/uploads\/|\/img\/|https?:)/.test(src);
  const NUM = /\s*\((\d+)\)\s*$/;

  // Orden: primero las fotos principales y de color, luego las de galería.
  files.sort((x, y) => Number(NUM.test(x.name.replace(IMG_RE, ''))) - Number(NUM.test(y.name.replace(IMG_RE, ''))) || x.name.localeCompare(y.name, 'es'));
  const known = new Set<string>(); // para no subir dos veces la misma foto
  for (const f of files) {
    const base = f.name.replace(IMG_RE, '').trim();
    const [rawName0, rawColor0] = base.split('__');
    const rawName = rawName0.replace(NUM, '').trim();
    const rawColor = rawColor0 ? rawColor0.replace(NUM, '').trim() : '';
    const gallery = NUM.test(rawColor0 ?? rawName0);
    const p = findProduct(products, rawName);
    if (!p) { unmatched.push(base); continue; }
    const { url, existed, error } = await saveUploadBufferOnce(f.data, f.name);
    if (!url) { notes.push(`${base}: ${error || 'formato no válido'}`); continue; }
    const ch = changes.get(p.id) || { images: [], colorImages: {}, colorGallery: {} };
    // ¿Ya tiene esta misma foto (de una subida anterior o repetida en el ZIP)? Entonces no se toca.
    const all = [p.image, ...(p.images || []), ...Object.values(p.colorImages || {}), ...Object.values(p.colorGallery || {}).flat(),
      ch.image, ...ch.images, ...Object.values(ch.colorImages), ...Object.values(ch.colorGallery).flat()];
    if (known.has(p.id + url) || (existed && all.includes(url))) { already++; continue; }
    known.add(p.id + url);
    const hasMain = () => !!ch.image || real(p.image);
    let color = rawColor ? (p.colors || []).find((c) => nrm(c) === nrm(rawColor)) : undefined;
    if (rawColor && !color) notes.push(`${base}: "${rawColor}" no es un color de ${p.name} (añade el color en su ficha y vuelve a subirla)`);
    if (color) {
      const ownColor = ch.colorImages[color] || (p.colorImages || {})[color];
      if (!gallery && !ownColor) ch.colorImages[color] = url;
      else (ch.colorGallery[color] ||= []).push(url);
      if (!hasMain()) ch.image = url; // sin foto principal: la del color hace de principal
    } else if (!hasMain()) ch.image = url;
    else ch.images.push(url);
    changes.set(p.id, ch);
    assigned++;
  }

  for (const [id, ch] of Array.from(changes.entries())) {
    const p = products.find((x) => x.id === id)!;
    const image = ch.image || p.image;
    const images = Array.from(new Set([...(p.images || []), ...ch.images])).filter((x) => x !== image);
    const colorGallery = { ...(p.colorGallery || {}) };
    for (const [c, list] of Object.entries(ch.colorGallery)) colorGallery[c] = Array.from(new Set([...(colorGallery[c] || []), ...list]));
    await updateProduct(id, {
      image,
      images,
      colorImages: { ...(p.colorImages || {}), ...ch.colorImages },
      colorGallery,
    });
  }
  refresh();
  const q = new URLSearchParams({ fotos: '1', fa: String(assigned), fp: String(changes.size), fn: String(unmatched.length), fy: String(already) });
  if (unmatched.length) q.set('fu', unmatched.slice(0, 10).join(' · '));
  if (notes.length) q.set('fx', notes.slice(0, 6).join(' · '));
  return q.toString();
}


/* ---------- Crear zoom: recorta una zona de una foto y la añade a la galería ---------- */
// Lee los bytes de una foto ya publicada (/media → data/uploads, /img o /uploads → public)
async function readPhoto(src: string): Promise<Buffer | null> {
  const { promises: fsp } = await import('fs');
  const path = await import('path');
  const { UPLOAD_DIR } = await import('@/lib/uploads');
  if (!/^\/(media|img|uploads)\/[A-Za-z0-9._\/-]+$/.test(src) || src.includes('..')) return null;
  const file = src.startsWith('/media/')
    ? path.join(UPLOAD_DIR, src.slice('/media/'.length))
    : path.join(process.cwd(), 'public', src);
  try { return await fsp.readFile(file); } catch { return null; }
}

export async function createZoom(fd: FormData) {
  requireAdmin();
  const id = String(fd.get('id') || '');
  const src = String(fd.get('src') || '');
  const p = await getProduct(id);
  if (!p) redirect('/admin/productos');
  const buf = await readPhoto(src);
  if (!buf) redirect(`/admin/productos/${id}?zerr=1`);
  const num = (k: string) => Math.min(1, Math.max(0, parseFloat(String(fd.get(k) || '0')) || 0));
  const cx = num('cx'), cy = num('cy'), cw = num('cw'), ch = num('ch');
  try {
    const sharp = (await import('sharp')).default;
    const img = sharp(buf!, { failOn: 'none' }).rotate();
    const meta = await img.metadata();
    const W = meta.width || 0, H = meta.height || 0;
    const left = Math.round(cx * W), top = Math.round(cy * H);
    const width = Math.max(40, Math.min(W - left, Math.round(cw * W)));
    const height = Math.max(40, Math.min(H - top, Math.round(ch * H)));
    // Ampliación con buena calidad (Lanczos + enfoque suave) hasta ~1100 px de ancho
    const target = Math.max(width, Math.min(1100, width * 3));
    const out = await sharp(buf!, { failOn: 'none' }).rotate()
      .extract({ left, top, width, height })
      .resize({ width: target, kernel: 'lanczos3' })
      .sharpen({ sigma: 0.8 })
      .webp({ quality: 86 })
      .toBuffer();
    const url = await saveUploadBuffer(out, 'zoom.webp');
    if (!url) redirect(`/admin/productos/${id}?zerr=1`);
    const color = String(fd.get('target') || '');
    if (color && (p!.colors || []).includes(color)) {
      const cg = { ...(p!.colorGallery || {}) };
      cg[color] = [...(cg[color] || []), url!];
      await updateProduct(id, { colorGallery: cg, colorImages: p!.colorImages, images: p!.images, image: p!.image });
    } else {
      await updateProduct(id, { images: [...(p!.images || []), url!], colorImages: p!.colorImages, colorGallery: p!.colorGallery, image: p!.image });
    }
  } catch {
    redirect(`/admin/productos/${id}?zerr=1`);
  }
  refresh(id);
  redirect(`/admin/productos/${id}?zok=1`);
}

// Quitar fotos extra de un color (no toca nada más de la ficha)
export async function removeColorExtras(fd: FormData) {
  requireAdmin();
  const id = String(fd.get('id') || '');
  const p = await getProduct(id);
  if (!p) redirect('/admin/productos');
  const cquitar = new Set(fd.getAll('cquitar').map(String));
  const cg: Record<string, string[]> = {};
  for (const [c, list] of Object.entries(p!.colorGallery || {})) {
    const keep = list.filter((u) => !cquitar.has(`${c}|${u}`));
    cg[c] = keep; // lista vacía = sin fotos extra (no vuelven las automáticas)
  }
  await updateProduct(id, { colorGallery: cg, colorImages: p!.colorImages, images: p!.images, image: p!.image });
  refresh(id);
  redirect(`/admin/productos/${id}?ok=1`);
}

// ✨ Descripción con IA a partir de las fotos (no guarda: rellena el cuadro y Mónica revisa y guarda)
export async function textoConIA(id: string): Promise<import('@/lib/ia').ResultadoIA> {
  requireAdmin();
  const { describirPrenda } = await import('@/lib/ia');
  const p = await getProduct(id);
  if (!p) return { ok: false, error: 'No encuentro la prenda.' };
  const cat = (await listCategories()).find((c) => c.slug === p.category)?.name;
  return describirPrenda(p, cat);
}
