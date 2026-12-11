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
      return api('sendMessage', params);
    },
    getMe: () => api('getMe'),
    // Il bot chiede a Telegram solo i messaggi (non modifiche, non iscrizioni): i comandi sono dentro i messaggi
    getUpdates: (offset, waitSeconds = 25) => api('getUpdates', { offset, timeout: waitSeconds, allowed_updates: ['message'] }, (waitSeconds + 15) * 1000),
    // Con un webhook attivo getUpdates non funziona: lo togliamo (senza perdere i messaggi in attesa)
    deleteWebhook: () => api('deleteWebhook', { drop_pending_updates: false })
  };
}

// Caratteri speciali per i messaggi in HTML (i nomi dei clan possono contenere < > &)
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

module.exports = { makeTelegram, esc };
