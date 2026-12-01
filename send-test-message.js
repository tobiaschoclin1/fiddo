// Enviar mensaje de prueba
const ACCESS_TOKEN = process.env.ML_ACCESS_TOKEN;
if (!ACCESS_TOKEN) { console.error('Falta ML_ACCESS_TOKEN (env)'); process.exit(1); }
const ORDER_ID = '2000012694313576';

async function sendMessage() {
  try {
    const response = await fetch(`https://api.mercadolibre.com/messages/packs/${ORDER_ID}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: "Hola! Este es un mensaje de prueba desde Fiddo 🐶"
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('❌ Error:', JSON.stringify(data, null, 2));
      return;
    }

    console.log('✅ Mensaje enviado:\n', JSON.stringify(data, null, 2));
  } catch (error) {
    console.error('Error:', error);
  }
}

sendMessage();
