import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { getValidAccessToken } from '@/lib/mercadolibre-tokens';

const ML_API = 'https://api.mercadolibre.com';

// Promoción de precio por ítem: PRICE_DISCOUNT con deal_price absoluto.
// Doc: POST /seller-promotions/items/{ITEM_ID}?app_version=v2
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ message: 'No autenticado' }, { status: 401 });
    }
    const userId = currentUser.id;

    const { discount, expiresAt } = await request.json();
    if (!discount || typeof discount !== 'number' || discount >= 100 || discount <= 0) {
      return NextResponse.json({ message: 'Descuento inválido' }, { status: 400 });
    }
    if (!expiresAt || isNaN(Date.parse(expiresAt))) {
      return NextResponse.json({ message: 'Vigencia inválida' }, { status: 400 });
    }

    const accessToken = await getValidAccessToken(userId);
    const { id } = await params;

    const productRes = await fetch(`${ML_API}/items/${id}`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
    if (!productRes.ok) {
      return NextResponse.json({ message: 'Producto no encontrado' }, { status: productRes.status });
    }
    const productData = await productRes.json();
    const permalink = productData?.permalink ?? '';
    const originalPrice = Number(productData?.price ?? 0);
    const discountedPrice = Number((originalPrice * (1 - discount / 100)).toFixed(2));

    const promotionPayload = {
      promotion_type: 'PRICE_DISCOUNT',
      deal_price: discountedPrice,
      start_date: new Date().toISOString(),
      finish_date: new Date(expiresAt).toISOString(),
    };

    const promoRes = await fetch(`${ML_API}/seller-promotions/items/${id}?app_version=v2`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(promotionPayload),
    });

    if (!promoRes.ok) {
      const details = await promoRes.text().catch(() => undefined);
      console.error('Mercado Libre promotion error:', promoRes.status, details);
      return NextResponse.json(
        { message: 'No se pudo aplicar la promoción', details },
        { status: promoRes.status }
      );
    }

    const promoData = await promoRes.json().catch(() => ({}));
    const promotionId = String(promoData.id ?? `${id}-PRICE_DISCOUNT`);
    const expirationDate = promoData.finish_date ?? promotionPayload.finish_date;

    await prisma.product.upsert({
      where: { mercadolibreItemId: id },
      update: {
        promotionId,
        promotionExpiresAt: new Date(expirationDate),
        promotionLink: permalink,
      },
      create: {
        mercadolibreItemId: id,
        name: productData?.title ?? '',
        cost: 0,
        price: originalPrice,
        userId,
        promotionId,
        promotionExpiresAt: new Date(expirationDate),
        promotionLink: permalink,
      },
    });

    return NextResponse.json(
      { success: true, promotionId, expiresAt: expirationDate, permalink },
      { status: 200 }
    );
  } catch (error) {
    console.error('Error setting promotion:', error);
    return NextResponse.json({ message: 'Error en el servidor' }, { status: 500 });
  }
}
