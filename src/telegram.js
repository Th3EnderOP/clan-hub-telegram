// API dei bot di Telegram: invio dei messaggi e ricezione dei comandi (long polling).
// Senza token (prova) i messaggi vengono solo scritti sullo schermo e non si riceve nulla.
const { cfg } = require('./config');

function makeTelegram(token = cfg.botToken) {
  async function api(method, params, timeoutMs = 20000) {
    const res = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params || {}),
      signal: AbortSignal.timeout(timeoutMs)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) {
      // Il token non va mai nei messaggi di errore
      const err = new Error('Telegram ' + res.status + ': ' + (body.description || 'errore sconosciuto'));
      err.status = res.status;
      err.retryAfter = body.parameters && body.parameters.retry_after;
      throw err;
    }
    return body.result;
  }

  return {
    live: !!token,
    // opts.replyTo = id del messaggio a cui rispondere
    async sendMessage(chatId, text, opts = {}) {
      if (!token) { console.log('[prova] a ' + chatId + ':\n' + text + '\n'); return { prova: true }; }
      const params = { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true };
      if (opts.replyTo) { params.reply_parameters = { message_id: opts.replyTo, allow_sending_without_reply: true }; }
      if (opts.markup) params.reply_markup = opts.markup; // pulsanti sotto il messaggio
      return api('sendMessage', params);
    },
    // Tolgono i pulsanti se non si passa un nuovo reply_markup
    async editMessage(chatId, messageId, text) {
      if (!token) { console.log('[prova] modifica messaggio ' + messageId + ' in ' + chatId + ':\n' + text + '\n'); return { prova: true }; }
      return api('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', disable_web_page_preview: true });
    },
    // Serve per cancellare dalla chat il messaggio in cui la persona ha scritto il token del gioco
    async deleteMessage(chatId, messageId) {
      if (!token) { console.log('[prova] cancellato il messaggio ' + messageId + ' in ' + chatId); return { prova: true }; }
      return api('deleteMessage', { chat_id: chatId, message_id: messageId });
    },
    async answerCallback(callbackId, text, alert = false) {
      if (!token) { console.log('[prova] risposta al pulsante: ' + (text || '')); return { prova: true }; }
      return api('answerCallbackQuery', { callback_query_id: callbackId, text: text || undefined, show_alert: alert });
    },
    getMe: () => api('getMe'),
    // Il bot chiede a Telegram solo i messaggi e i tocchi sui pulsanti (non modifiche, non iscrizioni)
    getUpdates: (offset, waitSeconds = 25) => api('getUpdates', { offset, timeout: waitSeconds, allowed_updates: ['message', 'callback_query'] }, (waitSeconds + 15) * 1000),
    // Con un webhook attivo getUpdates non funziona: lo togliamo (senza perdere i messaggi in attesa)
    deleteWebhook: () => api('deleteWebhook', { drop_pending_updates: false })
  };
}

// Caratteri speciali per i messaggi in HTML (i nomi dei clan possono contenere < > &)
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

module.exports = { makeTelegram, esc };
