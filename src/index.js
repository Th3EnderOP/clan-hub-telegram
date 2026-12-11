// Avvio del bot: ogni POLL_MINUTES controlla le guerre dei clan collegati e manda gli avvisi.
//   npm start            funzionamento normale (serve COC_API_KEY; senza TELEGRAM_BOT_TOKEN i messaggi si vedono solo a schermo)
//   npm start -- --prova usa una guerra finta appena iniziata, senza chiamare Supercell
const path = require('node:path');
const { cfg } = require('./config');
const dbm = require('./db');
const realCoc = require('./coc');
const { makeTelegram } = require('./telegram');
const { runOnce } = require('./war');

const prova = process.argv.includes('--prova');
const db = dbm.open(path.join(cfg.dataDir, 'bot.db'));
const tg = makeTelegram();

const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '.000Z');
const coc = prova
  ? { getCurrentWar: async (tag) => ({
      state: 'inWar', teamSize: 15, preparationStartTime: stamp(new Date(Date.now() - 25 * 3600000)),
      startTime: stamp(new Date(Date.now() - 60000)), endTime: stamp(new Date(Date.now() + 23 * 3600000)),
      clan: { tag, name: 'Clan di prova', stars: 0, destructionPercentage: 0 },
      opponent: { tag: '#PROVA', name: 'Avversari di prova', stars: 0, destructionPercentage: 0 } }) }
  : realCoc;

if (!prova && !cfg.cocApiKey) { console.error('[bot] manca COC_API_KEY: non posso leggere le guerre. Usa --prova per una prova senza chiave.'); process.exit(1); }
if (!tg.live) console.log('[bot] nessun TELEGRAM_BOT_TOKEN: modalità prova, i messaggi vengono solo scritti qui.');
if (prova && !db.groups().length) { db.setGroup('prova', '#CLANPROVA'); console.log('[bot] creato un gruppo finto "prova" per la prova.'); }
if (!db.groups().length) console.log('[bot] nessun gruppo collegato. Collegane uno con: npm run admin -- collega <chat_id> <#TAGCLAN>');

let running = false;
async function tick() {
  if (running) return;
  running = true;
  try {
    const r = await runOnce({ db, coc, tg });
    if (r.queued || r.sent) console.log('[bot] ' + new Date().toISOString() + ' gruppi=' + r.groups + ' in coda=' + r.queued + ' inviati=' + r.sent);
  } catch (e) { console.error('[bot] errore nel giro: ' + e.message); }
  finally { running = false; }
}

tick();
const timer = setInterval(tick, cfg.pollMinutes * 60000);

// Chiusura pulita (il server manda SIGTERM prima del backup)
function stop() { clearInterval(timer); try { db.close(); } catch { /* già chiuso */ } process.exit(0); }
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
