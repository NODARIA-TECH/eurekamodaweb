'use server';
import { asegurarProductoFs, asegurarVariantesFs } from '@/lib/facturascripts';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin-auth';
import { addProductPhotos, createProduct, listCategories, getProduct, updateProduct } from '@/lib/store';
import type { ResultadoIA } from '@/lib/ia';
import { uploadedExists } from '@/lib/uploads';
import { toCents } from '@/lib/money';

export type FotoProducto = { id: string; name: string; sku?: string; description?: string; image: string; images: string[]; colors: string[]; colorImages: Record<string, string>; price: number; category: string; hidden: boolean };
const pack = (p: { id: string; name: string; sku?: string; description?: string; image: string; images?: string[]; colors?: string[]; colorImages?: Record<string, string>; price: number; category: string; hidden?: boolean }): FotoProducto => ({
  id: p.id, name: p.name, sku: p.sku, description: p.description, image: p.image, images: p.images || [], colors: p.colors || [], colorImages: p.colorImages || {}, price: p.price, category: p.category, hidden: !!p.hidden,
});

// Avisa a n8n para que dé de alta la prenda nueva en FacturaScripts (con su stock inicial)
async function avisarN8n() {
  const url = process.env.N8N_CATALOG_WEBHOOK;
  if (!url) return;
  try { await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"source":"web-catalog"}', signal: AbortSignal.timeout(3000) }); } catch { /* no pasa nada */ }
}

function refrescar() { revalidatePath('/admin/productos'); revalidatePath('/tienda'); revalidatePath('/'); }

// Guarda en el producto las fotos que ya se subieron (una a una, según terminan)
export async function guardarFotos(id: string, srcs: string[], color?: string): Promise<{ ok: boolean; error?: string; producto?: FotoProducto }> {
  requireAdmin();
  const buenas: string[] = [];
  for (const s of srcs.slice(0, 20)) if (typeof s === 'string' && (await uploadedExists(s))) buenas.push(s);
  if (!buenas.length) return { ok: false, error: 'La foto no llegó bien al servidor. Vuelve a subirla.' };
  const p = await addProductPhotos(id, buenas, color || undefined);
  if (!p) return { ok: false, error: 'No encuentro ese producto (¿se ha borrado?).' };
  refrescar();
  return { ok: true, producto: pack(p) };
}

// Prenda nueva desde el móvil: nombre, precio y categoría; las fotos se añaden justo después
export async function crearPrenda(datos: { name: string; price: string; category: string; stock: string }): Promise<{ ok: boolean; error?: string; producto?: FotoProducto }> {
  requireAdmin();
  const name = String(datos.name || '').trim().slice(0, 120);
  if (name.length < 3) return { ok: false, error: 'Escribe el nombre de la prenda.' };
  const cats = await listCategories();
  const category = cats.some((c) => c.slug === datos.category) ? datos.category : (cats[0]?.slug || 'tops');
  const p = await createProduct({ name, category, price: toCents(String(datos.price || '0')), stock: Math.max(0, parseInt(String(datos.stock || '1'), 10) || 0), image: '26998033' });
  refrescar();
  await avisarN8n();
  if ((await asegurarProductoFs(p)).ok) await asegurarVariantesFs(p);   // que exista en FacturaScripts (con sus tallas) para venderla en el TPV
  return { ok: true, producto: pack(p) };
}

// ✨ Desde el móvil: la IA mira las fotos, escribe la descripción y la GUARDA en la prenda
export async function descripcionIA(id: string): Promise<ResultadoIA> {
  requireAdmin();
  const { describirPrenda } = await import('@/lib/ia');
  const p = await getProduct(id);
  if (!p) return { ok: false, error: 'No encuentro la prenda.' };
  const cat = (await listCategories()).find((c) => c.slug === p.category)?.name;
  const r = await describirPrenda(p, cat);
  if (r.ok) { await updateProduct(id, { description: r.descripcion }); refrescar(); }
  return r;
}
