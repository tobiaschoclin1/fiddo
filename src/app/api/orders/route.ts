import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/session';
import { getValidAccessToken } from '@/lib/mercadolibre-tokens';

// Órdenes reales del vendedor desde Mercado Libre (la tabla Order no se persiste).
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    if (!user.mercadolibreId) {
      return NextResponse.json({ items: [], total: 0 });
    }

    const accessToken = await getValidAccessToken(user.id);
    const res = await fetch(
      `https://api.mercadolibre.com/orders/search?seller=${user.mercadolibreId}&sort=date_desc&limit=50`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) {
      return NextResponse.json({ error: 'Error consultando órdenes' }, { status: 502 });
    }

    const data = await res.json();
    const items = (data.results ?? []).map((o: any) => ({
      id: String(o.id),
      date: o.date_created,
      status: o.status,
      total_amount: o.total_amount ?? 0,
      buyer_nickname: o.buyer?.nickname ?? null,
      product_title: o.order_items?.[0]?.item?.title ?? 'Sin título',
    }));

    return NextResponse.json({ items, total: data.paging?.total ?? items.length });
  } catch (error) {
    console.error('Error obteniendo órdenes:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
