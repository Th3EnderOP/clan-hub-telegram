// Invio dei messaggi con l'API dei bot di Telegram. Senza token (prova) il messaggio viene solo scritto sullo schermo.
const { cfg } = require('./config');

function makeTelegram(token = cfg.botToken) {
  return {
    live: !!token,
    async sendMessage(chatId, text) {
      if (!token) { console.log('[prova] a ' + chatId + ':\n' + text + '\n'); return { ok: true, prova: true }; }
      const res = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true })
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) {
        // Il token non va mai nei messaggi di errore
        const err = new Error('Telegram ' + res.status + ': ' + (body.description || 'errore sconosciuto'));
        err.status = res.status;
        err.retryAfter = body.parameters && body.parameters.retry_after;
        throw err;
      }
      return body;
    }
  };
}

// Caratteri speciali per i messaggi in HTML (i nomi dei clan possono contenere < > &)
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

module.exports = { makeTelegram, esc };
