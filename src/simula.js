// Prova dei comandi senza Telegram e senza chiavi: scrive le risposte a schermo, con dati finti.
//   npm run simula -- "/clan" "/guerra" "/player #2pp"
//   npm run simula -- "/account #2PP prova" "/io"        (il token giusto, nella prova, è "prova"; le chat sono private)
//   npm run simula -- --gruppo "/clan"                    come se fosse scritto nel gruppo collegato
// Più comandi nella stessa esecuzione condividono lo stesso database di prova.
const { open } = require('./db');
const { handle } = require('./commands');
const { execute } = require('./effects');
const { fakeCoc } = require('./prova');

const args = process.argv.slice(2);
const inGroup = args.includes('--gruppo');
const texts = args.filter((a) => a !== '--gruppo');
if (!texts.length) { console.log('Uso: npm run simula -- "/clan" ["/guerra" ...]  (opzione --gruppo)'); process.exit(1); }

const db = open(':memory:');
db.setGroup('-1', '#CLANPROVA');
const ctx = { db, coc: fakeCoc, botUsername: '', cache: new Map(), cooldown: new Map(), fails: new Map() };
const chat = inGroup ? { id: -1, type: 'supergroup' } : { id: 111, type: 'private' };
// Il "telegram" della prova scrive tutto a schermo
const tg = {
  sendMessage: async (id, text) => console.log('→ [' + id + '] ' + text + '\n'),
  editMessage: async (id, m, text) => console.log('→ modifica [' + id + '] ' + text + '\n'),
  deleteMessage: async (id, m) => console.log('→ cancellato il messaggio ' + m + ' in [' + id + ']\n'),
  answerCallback: async (id, text) => console.log('→ pulsante: ' + (text || '') + '\n')
};

(async () => {
  let n = 1;
  for (const text of texts) {
    console.log('> ' + text.replace(/(\S+\s+\S+\s+)\S+$/, (m, p) => (/^\/account\s+\S+\s+\S+$/.test(text) ? p + '***' : m)));
    const r = await handle({ message: { message_id: n++, chat, from: { id: 111, is_bot: false }, text } }, ctx);
    if (!r) console.log('(nessuna risposta)\n'); else await execute(tg, r);
  }
})();
