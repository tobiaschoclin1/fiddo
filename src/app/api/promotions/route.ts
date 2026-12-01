import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { getValidAccessToken } from '@/lib/mercadolibre-tokens';

async function isSellerEligible(mlSellerId: string) {
  const res = await fetch(`https://api.mercadolibre.com/users/${mlSellerId}`);
  if (!res.ok) throw new Error('No se pudo verificar el vendedor');
  const data = await res.json();
  const level = data?.seller_reputation?.level_id || '';
  const status = data?.seller_reputation?.status?.status || '';
  const goodLevel = level.includes('green') || level.includes('yellow');
  const activeStatus = status !== 'suspended';
  return goodLevel && activeStatus;
}

async function isItemEligible(itemId: string, siteId: string, token: string) {
  const res = await fetch(
    `https://api.mercadolibre.com/seller-promotions/items/eligible?ids=${itemId}&site_id=${siteId}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error('No se pudo validar el \u00edtem');
  const data = await res.json();
  const eligibleIds =
    data?.eligible_items?.map((item: { id: string }) => item.id) ?? [];
  return eligibleIds.includes(itemId);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForPromotionActive(
  promotionId: string,
  token: string
) {
  for (let i = 0; i < 5; i++) {
    const res = await fetch(
      `https://api.mercadolibre.com/seller-promotions/promotions/${promotionId}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.ok) {
      const data = await res.json();
      if (data.status === 'active') return data;
    }
    await sleep(1000);
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ message: 'No autenticado' }, { status: 401 });
    }
    const userId = currentUser.id;

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return NextResponse.json({ message: 'Usuario no encontrado' }, { status: 404 });
    }

    if (!user.mercadolibreId) {
      return NextResponse.json(
        { message: 'Usuario sin cuenta de Mercado Libre' },
        { status: 400 }
      );
    }

    const sellerOk = await isSellerEligible(user.mercadolibreId);
    if (!sellerOk) {
      return NextResponse.json(
        { message: 'Vendedor no elegible para promociones' },
        { status: 400 }
      );
    }

    const accessToken = await getValidAccessToken(userId);

    const { customerIds, productId, discount, expiresAt } = await request.json();
    if (
      !Array.isArray(customerIds) ||
      !productId ||
      !discount ||
      typeof discount !== 'number' ||
      discount >= 100 ||
      discount <= 0 ||
      !expiresAt ||
      isNaN(Date.parse(expiresAt))
    ) {
      return NextResponse.json({ message: 'Datos inválidos' }, { status: 400 });
    }

    const productRes = await fetch(`https://api.mercadolibre.com/items/${productId}`);
    const productData = await productRes.json();
    const productTitle = productData?.title ?? 'nuestro producto';
    const productLink = productData?.permalink ?? '';
    const originalPrice = Number(productData?.price ?? 0);
    const marketplaceId = productData?.site_id || 'MLA';

    if (productData?.condition !== 'new') {
      return NextResponse.json(
        { message: 'Solo se permiten productos nuevos en promociones' },
        { status: 400 }
      );
    }

    const itemOk = await isItemEligible(productId, marketplaceId, accessToken);
    if (!itemOk) {
      return NextResponse.json(
        { message: 'La publicación no es elegible para promociones' },
        { status: 400 }
      );
    }

    // PRICE_DISCOUNT por ítem: deal_price es el precio absoluto con descuento.
    const dealPrice = Number((originalPrice * (1 - discount / 100)).toFixed(2));
    const promotionPayload = {
      promotion_type: 'PRICE_DISCOUNT',
      deal_price: dealPrice,
      start_date: new Date().toISOString(),
      finish_date: new Date(expiresAt).toISOString(),
    };

    const promoRes = await fetch(
      `https://api.mercadolibre.com/seller-promotions/items/${productId}?app_version=v2`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(promotionPayload),
      }
    );
    if (!promoRes.ok) {
      let details: string | undefined;
      try {
        const errorJson = await promoRes.json();
        details = JSON.stringify(errorJson);
      } catch {
        try {
          details = await promoRes.text();
        } catch {
          details = undefined;
        }
      }
      console.error('Mercado Libre promotion error:', promoRes.status, details);
      return NextResponse.json(
        { message: 'No se pudo aplicar la promoción', details },
        { status: promoRes.status }
      );
    }
    const promoData = await promoRes.json().catch(() => ({}));
    const promotionId = String(promoData.id ?? `${productId}-PRICE_DISCOUNT`);
    const activeData = await waitForPromotionActive(promotionId, accessToken);
    const finalPromo = activeData || promoData;
    const promotionLink =
      finalPromo.promotion_link || finalPromo.permalink || productLink;
    const expirationDate =
      finalPromo.finish_date || finalPromo.end_date || expiresAt;

    await prisma.product.upsert({
      where: { mercadolibreItemId: productId },
      update: {
        promotionId,
        promotionExpiresAt: new Date(expirationDate),
        promotionLink,
      },
      create: {
        mercadolibreItemId: productId,
        name: productData?.title ?? '',
        cost: 0,
        price: originalPrice,
        userId,
        promotionId,
        promotionExpiresAt: new Date(expirationDate),
        promotionLink,
      },
    });

    const promotionsSent: { customerId: string }[] = [];

    for (const id of customerIds) {
      const customer = await prisma.customer.findUnique({ where: { id, userId } });
      if (!customer) continue;

      const lastOrder = await prisma.order.findFirst({
        where: { customerId: customer.id },
        orderBy: { orderDate: 'desc' },
      });

      if (!lastOrder) continue;

      const message = `¡Hola! Te ofrecemos un ${discount}% de descuento en nuestro producto ${productTitle}. Aprovecha la oferta aquí: ${promotionLink}`;

      try {
        const sendRes = await fetch(
          `https://api.mercadolibre.com/messages/packs/${lastOrder.mercadolibreOrderId.toString()}/sellers/${user.mercadolibreId}?tag=post_sale`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              from: { user_id: Number(user.mercadolibreId) },
              to: { user_id: Number(customer.mercadolibreId) },
              text: message,
            }),
          }
        );

        if (!sendRes.ok) {
          console.error('Error en respuesta de promoción:', await sendRes.text());
          continue;
        }
      } catch (err) {
        console.error('Error enviando promoción:', err);
        continue;
      }

      promotionsSent.push({ customerId: customer.id });
    }
    if (promotionsSent.length === 0) {
      return NextResponse.json(
        { success: false, message: 'No se pudieron enviar las promociones', promotionsSent },
        { status: 200 }
      );
    }

    return NextResponse.json({ success: true, promotionsSent }, { status: 200 });
  } catch (error) {
    console.error('Error enviando promociones:', error);
    return NextResponse.json({ message: 'Error en el servidor' }, { status: 500 });
  } finally {
  }
}

