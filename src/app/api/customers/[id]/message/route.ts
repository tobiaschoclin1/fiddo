import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { getValidAccessToken } from '@/lib/mercadolibre-tokens';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const currentUser = await getCurrentUser();
    if (!currentUser) return NextResponse.json({ message: 'No autenticado' }, { status: 401 });
    const userId = currentUser.id;

    const { message, orderId } = await req.json();

    if (!message || !orderId) {
      return NextResponse.json({ message: 'Datos incompletos' }, { status: 400 });
    }

    const customer = await prisma.customer.findFirst({ where: { id, userId } });
    if (!customer) {
      return NextResponse.json({ message: 'Cliente no encontrado' }, { status: 404 });
    }

    const accessToken = await getValidAccessToken(userId);
    const user = await prisma.user.findUnique({ where: { id: userId } });

    const mlResponse = await fetch(
      `https://api.mercadolibre.com/messages/packs/${orderId}/sellers/${user?.mercadolibreId}?tag=post_sale`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: { user_id: Number(user?.mercadolibreId) },
          to: { user_id: Number(customer.mercadolibreId) },
          text: message,
        }),
      }
    );

    if (!mlResponse.ok) {
      const errorText = await mlResponse.text();
      console.error('Error ML:', errorText);
      throw new Error('No se pudo enviar el mensaje');
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error('Error enviando mensaje:', error);
    return NextResponse.json({ message: 'Error en el servidor' }, { status: 500 });
  }
}

