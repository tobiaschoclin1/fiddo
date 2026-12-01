// src/app/api/user/profile/route.ts
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    // Obtener sesión de NextAuth
    const session = await auth();

    if (!session?.user?.email) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    // Obtener el usuario con su información de MercadoLibre
    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: {
        id: true,
        name: true,
        email: true,
        mercadolibreId: true,
        mercadolibreAccessToken: true,
        mercadolibreTokenExpiresAt: true,
        mercadolibreRefreshToken: true,
        createdAt: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 });
    }

    // Verificar si el token de MercadoLibre está vigente
    const isMLConnected = !!(
      user.mercadolibreId &&
      user.mercadolibreAccessToken &&
      user.mercadolibreTokenExpiresAt &&
      user.mercadolibreTokenExpiresAt > new Date()
    );

    // Si está conectado a MercadoLibre, obtener información adicional
    let mercadolibreProfile = null;
    if (isMLConnected && user.mercadolibreAccessToken) {
      try {
        const mlResponse = await fetch(`https://api.mercadolibre.com/users/${user.mercadolibreId}`, {
          headers: {
            'Authorization': `Bearer ${user.mercadolibreAccessToken}`
          }
        });

        if (mlResponse.ok) {
          const full = await mlResponse.json();
        // Solo lo que usa el cliente: no exponer email, teléfono ni datos personales de ML.
        mercadolibreProfile = { id: full.id, nickname: full.nickname, site_id: full.site_id };
        }
      } catch (error) {
        console.log('Error obteniendo perfil de MercadoLibre:', error);
      }
    }

    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt,
      },
      mercadolibre: {
        connected: isMLConnected,
        userId: user.mercadolibreId,
        expiresAt: user.mercadolibreTokenExpiresAt,
        profile: mercadolibreProfile,
      },
    });

  } catch (error) {
    console.error('Error obteniendo perfil del usuario:', error);
    return NextResponse.json({ error: 'Error del servidor' }, { status: 500 });
  }
}
