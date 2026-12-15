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

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(200).send('OK');
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const update = req.body || {};

  try {
    if (update.callback_query) {
      const cq = update.callback_query;
      const data = cq.data || '';
      const chatId = cq.message?.chat?.id;
      const messageId = cq.message?.message_id;

      if (data.startsWith('permitir_codigo:')) {
        const id = data.replace('permitir_codigo:', '');
        await setStatus(id, 'approved');

        if (botToken && cq.id) {
          await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              callback_query_id: cq.id,
              text: `✅ Permiso otorgado al ID ${id}`,
              show_alert: false
            })
          });
        }

        if (botToken && chatId && messageId) {
          await fetch(`https://api.telegram.org/bot${botToken}/editMessageReplyMarkup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              message_id: messageId,
              reply_markup: { inline_keyboard: [] }
            })
          });

          await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: `🔓 Permiso concedido para el ID <code>${id}</code>. Ya puede ingresar su código.`,
              parse_mode: 'HTML'
            })
          });
        }
      }
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Error webhook:', err);
    return res.status(200).json({ ok: true });
  }
}
