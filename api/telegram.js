const memoryStore = globalThis.__tgPermStore || (globalThis.__tgPermStore = new Map());

async function setStatus(id, status) {
  memoryStore.set(id, status);
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    await fetch(`${url}/set/${encodeURIComponent(`perm:${id}`)}/${encodeURIComponent(status)}/EX/3600`, {
      headers: { Authorization: `Bearer ${token}` }
    });
  }
}

async function getStatus(id) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    const r = await fetch(`${url}/get/${encodeURIComponent(`perm:${id}`)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store'
    });
    const j = await r.json();
    if (j?.result) return j.result;
  }
  return memoryStore.get(id) || 'pending';
}

export default async function handler(req, res) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!botToken || !chatId) {
    return res.status(500).json({ error: 'Faltan TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID' });
  }

  // GET /api/telegram?id=... -> el frontend consulta si ya diste permiso
  if (req.method === 'GET') {
    const { id } = req.query;
    if (!id) return res.status(400).json({ error: 'Falta id' });
    const status = await getStatus(id);
    return res.status(200).json({ id, status });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  try {
    const body = req.body || {};

    // Registro inicial enviado con ID y botón para dar permiso de ingresar el código
    if (body.action === 'new_registration') {
      const { id, name, phone, cleanWaPhone, ticketNumber, createdAt } = body;
      await setStatus(id, 'pending');

      const message =
        `🎄 <b>NUEVO REGISTRO - RIFA VIP NAVIDAD</b>\n\n` +
        `🆔 <b>ID:</b> <code>${id}</code>\n` +
        `👤 <b>Nombre:</b> ${name}\n` +
        `📞 <b>Teléfono:</b> <code>${phone}</code>\n` +
        `💬 <b>WhatsApp:</b> https://wa.me/${cleanWaPhone}\n` +
        `🎟️ <b>Boleto:</b> ${ticketNumber}\n` +
        `🕒 <b>Hora:</b> ${createdAt}\n\n` +
        `👇 <i>Pulsa el botón para darle permiso de ingresar el código:</i>`;

      const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '🔓 Dar permiso para código', callback_data: `permitir_codigo:${id}` }
              ]
            ]
          }
        })
      });

      const tgData = await tgRes.json();
      return res.status(200).json({ ok: tgRes.ok, id, telegram: tgData });
    }

    // Otros avisos (código ingresado o boleto activado)
    if (body.message) {
      const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: body.message,
          parse_mode: 'HTML'
        })
      });
      const tgData = await tgRes.json();
      return res.status(200).json({ ok: tgRes.ok, telegram: tgData });
    }

    return res.status(400).json({ error: 'Payload inválido' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Error al enviar a Telegram' });
  }
}
