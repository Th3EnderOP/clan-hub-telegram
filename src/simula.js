// Prova dei comandi senza Telegram e senza chiavi: scrive la risposta a schermo, con dati finti.
//   npm run simula -- "/clan"        (anche /guerra, /donazioni, "/player #2PP", /help)
const { open } = require('./db');
const { handle } = require('./commands');
const { fakeCoc } = require('./prova');

const text = process.argv[2];
if (!text) { console.log('Uso: npm run simula -- "/clan"'); process.exit(1); }

const db = open(':memory:');
db.setGroup('-1', '#CLANPROVA');
handle({ message: { message_id: 1, chat: { id: -1, type: 'supergroup' }, from: { is_bot: false }, text } },
  { db, coc: fakeCoc, botUsername: '', cache: new Map(), cooldown: new Map() })
  .then((r) => console.log(r ? r.text : '(nessuna risposta: non è un comando del bot)'));
