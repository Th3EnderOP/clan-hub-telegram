// Esegue la risposta di handle(): il messaggio principale e le azioni in più (messaggi ad altre persone,
// cancellazione del messaggio col token, pulsanti). Ogni azione è indipendente: se una fallisce le altre partono lo stesso.
async function execute(tg, r) {
  if (!r) return;
  const run = async (what, fn) => { try { await fn(); } catch (e) { console.error('[bot] ' + what + ' non riuscito: ' + e.message); } };
  // Prima si cancella un eventuale token, poi si risponde
  for (const e of (r.effects || []).filter((x) => x.type === 'delete')) await run('cancellazione messaggio', () => tg.deleteMessage(e.chatId, e.messageId));
  if (r.text) await run('risposta', () => tg.sendMessage(r.chatId, r.text, { replyTo: r.replyTo }));
  for (const e of (r.effects || []).filter((x) => x.type !== 'delete')) {
    if (e.type === 'send') await run('invio', () => tg.sendMessage(e.chatId, e.text, { markup: e.markup }));
    else if (e.type === 'edit') await run('modifica', () => tg.editMessage(e.chatId, e.messageId, e.text));
    else if (e.type === 'answer') await run('risposta al pulsante', () => tg.answerCallback(e.id, e.text, e.alert));
  }
}
module.exports = { execute };
