export default async function handler(req, res) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return res.status(500).json({ error: 'Faltan variables de entorno en Vercel' });
  }

  // 1. POST: Enviar mensaje (y botón inline opcional) a Telegram
  if (req.method === 'POST') {
    const { message, reply_markup } = req.body || {};
    if (!message) return res.status(400).json({ error: 'Mensaje requerido' });

    const payload = {
      chat_id: chatId,
      text: message,
      parse_mode: 'HTML'
    };
    if (reply_markup) payload.reply_markup = reply_markup;

    const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await tgRes.json();
    return res.status(tgRes.ok ? 200 : 500).json(data);
  }

  // 2. GET: Comprobar si el administrador pulsó el botón de permiso para esa sesión
  if (req.method === 'GET') {
    const sessionId = String(req.query.sessionId || '').trim();
    if (!sessionId) return res.status(400).json({ permitted: false });

    const updatesRes = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=30`);
    const updatesData = await updatesRes.json();

    if (!updatesData.ok || !Array.isArray(updatesData.result)) {
      return res.status(200).json({ permitted: false });
    }

    let permitted = false;

    for (const update of updatesData.result) {
      const cbData = update.callback_query?.data || '';
      const msgText = (update.message?.text || '').trim();

      const matchedButton = cbData === `ALLOW_OTP:${sessionId}`;
      const matchedCmd = msgText.toLowerCase() === `/permitir ${sessionId.toLowerCase()}`;

      if (matchedButton || matchedCmd) {
        permitted = true;

        // Quita el reloj de carga del botón en Telegram
        if (update.callback_query?.id) {
          await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              callback_query_id: update.callback_query.id,
              text: `✅ Permiso concedido para ${sessionId}`
            })
          }).catch(() => {});
        }
        break;
      }
    }

    return res.status(200).json({ permitted });
  }

  return res.status(405).json({ error: 'Método no permitido' });
}
