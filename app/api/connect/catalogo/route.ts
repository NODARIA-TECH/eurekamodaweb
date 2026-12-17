// Catálogo para el Agente Connect (chat de la tienda): prendas visibles con precio, tallas, colores y stock.
import { NextResponse } from 'next/server';
import { listProducts, listCategories } from '@/lib/store';
import { productImg, productPath } from '@/lib/data';
import { abs } from '@/lib/seo';

export const dynamic = 'force-dynamic';
export async function GET() {
  const [prods, cats] = await Promise.all([listProducts(), listCategories()]);
  const cat = new Map(cats.map((c) => [c.slug, c.name]));
  const products = prods.filter((p) => !p.hidden && p.price > 0).map((p) => {
    const stock = p.variants?.length ? p.variants.reduce((s, v) => s + Math.max(0, v.stock || 0), 0) : Math.max(0, p.stock || 0);
    const porTalla = p.variants?.length ? ' Disponible: ' + p.variants.filter((v) => v.stock > 0).map((v) => [v.size, v.color].filter(Boolean).join(' ')).join(', ') + '.' : '';
    return {
      sku: p.sku || p.id, name: p.name, price: p.price / 100, currency: 'EUR',
      url: abs(productPath(p)), image: abs(productImg(p.image, 600, 800)),
      sizes: p.sizes || [], stock, available: stock > 0,
      description: [cat.get(p.category), p.colors?.length ? `Colores: ${p.colors.join(', ')}.` : '', (p.description || '').slice(0, 250), porTalla].filter(Boolean).join(' '),
    };
  });
  return NextResponse.json({ products }, { headers: { 'Cache-Control': 'public, max-age=300' } });
}
