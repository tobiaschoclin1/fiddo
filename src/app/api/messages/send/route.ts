import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/session';
import { getValidAccessToken } from '@/lib/mercadolibre-tokens';

const ML_API = 'https://api.mercadolibre.com';

async function postPackMessage(accessToken: string, packId: string, sellerId: string, buyerId: string, text: string) {
  return fetch(`${ML_API}/messages/packs/${packId}/sellers/${sellerId}?tag=post_sale`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: { user_id: sellerId }, to: { user_id: buyerId }, text }),
  });
}

// Primer contacto de post-venta: ML exige elegir un motivo (action_guide) antes del primer mensaje.
async function firstContact(accessToken: string, packId: string) {
  const guideRes = await fetch(`${ML_API}/messages/action_guide/packs/${packId}?tag=post_sale`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!guideRes.ok) return false;
  const guide = await guideRes.json();
  const option = (guide.options ?? guide.actions ?? [])[0];
  if (!option) return false;
  const optRes = await fetch(`${ML_API}/messages/action_guide/packs/${packId}/option`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ option_id: option.id, template_id: option.template_id }),
  });
  return optRes.ok;
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    if (!user.mercadolibreId || !user.mercadolibreRefreshToken) {
      return NextResponse.json({ error: 'No estás conectado a MercadoLibre' }, { status: 400 });
    }

    // recipients: { buyerId, packId }[]. packId = pack_id de la orden (ver /api/customers, lastOrderId).
    const { recipients, message } = await request.json();

    if (!Array.isArray(recipients) || recipients.length === 0 || !message) {
      return NextResponse.json(
        { error: 'Faltan parámetros: recipients y message son requeridos' },
        { status: 400 }
      );
    }

    const accessToken = await getValidAccessToken(user.id);
    const sellerId = user.mercadolibreId;
    const results = [];

    for (const { buyerId, packId } of recipients as { buyerId: string; packId?: string }[]) {
      if (!packId) {
        results.push({ buyerId, success: false, error: 'Sin orden asociada (pack_id)' });
        continue;
      }
      try {
        let res = await postPackMessage(accessToken, packId, sellerId, buyerId, message);

        // Primer contacto: si ML pide action_guide, elegir motivo y reintentar.
        if (!res.ok && (await firstContact(accessToken, packId))) {
          res = await postPackMessage(accessToken, packId, sellerId, buyerId, message);
        }

        if (res.ok) {
          results.push({ buyerId, success: true });
        } else {
          const error = await res.json().catch(() => ({}));
          results.push({ buyerId, success: false, error: error.message ?? `HTTP ${res.status}` });
        }
      } catch (error) {
        console.error(`Error enviando mensaje a ${buyerId}:`, error);
        results.push({ buyerId, success: false, error: 'Error de red' });
      }
    }

    const successCount = results.filter(r => r.success).length;
    const failCount = results.length - successCount;

    return NextResponse.json({
      success: true,
      message: `Mensajes enviados: ${successCount} exitosos, ${failCount} fallidos`,
      results,
    });
  } catch (error) {
    console.error('Error enviando mensajes:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
