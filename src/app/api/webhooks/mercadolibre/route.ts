// src/app/api/webhooks/mercadolibre/route.ts
// ML exige respuesta 200 rápida (si no, reintenta). Acá solo se valida y se responde;
// el procesamiento pesado va en tareas separadas, no en este request.
import { NextResponse } from 'next/server';

const HANDLED_TOPICS = new Set(['orders_v2', 'messages', 'items', 'items_prices']);

export async function POST(request: Request) {
  let body: { topic?: string; resource?: string; user_id?: number | string } = {};
  try {
    body = await request.json();
  } catch {
    // Body inválido: igual respondemos 200 para que ML no reintente en loop.
    return NextResponse.json({ success: false }, { status: 200 });
  }

  const topic = body.topic ?? 'desconocido';
  if (HANDLED_TOPICS.has(topic)) {
    console.log(`📩 ML webhook topic=${topic} resource=${body.resource ?? '-'} user=${body.user_id ?? '-'}`);
  } else {
    console.log(`ℹ️ ML webhook topic no manejado: ${topic}`);
  }

  return NextResponse.json({ success: true }, { status: 200 });
}

// ML hace GET para validar la URL
export async function GET() {
  return NextResponse.json({ status: 'ok' }, { status: 200 });
}
