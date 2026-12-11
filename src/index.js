// Avvio del bot. Due compiti nello stesso programma:
//  1. ogni POLL_MINUTES controlla le guerre dei clan collegati e manda gli avvisi di inizio e fine (fase 2)
//  2. resta in ascolto dei comandi (fase 3) e dei collegamenti account (fase 4)
//  3. ogni LINK_MINUTES controlla chi è ancora nel clan, per far scadere le autorizzazioni (fase 4)
//   npm start            funzionamento normale (serve COC_API_KEY; senza TELEGRAM_BOT_TOKEN i messaggi si vedono solo a schermo)
//   npm start -- --prova usa dati finti, senza chiamare Supercell
const path = require('node:path');
const { cfg } = require('./config');
const dbm = require('./db');
const realCoc = require('./coc');
const { fakeCoc } = require('./prova');
const { makeTelegram } = require('./telegram');
const { runOnce } = require('./war');
const { handle } = require('./commands');
const { refreshLinks } = require('./roles');
const { execute } = require('./effects');

const prova = process.argv.includes('--prova');
const db = dbm.open(path.join(cfg.dataDir, 'bot.db'));
const tg = makeTelegram();
const coc = prova ? fakeCoc : realCoc;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!prova && !cfg.cocApiKey) { console.error('[bot] manca COC_API_KEY: non posso leggere i dati di gioco. Usa --prova per una prova senza chiave.'); process.exit(1); }
if (!tg.live) console.log('[bot] nessun TELEGRAM_BOT_TOKEN: modalità prova, i messaggi vengono solo scritti qui e i comandi non si ricevono.');
if (prova && !db.groups().length) { db.setGroup('prova', '#CLANPROVA'); console.log('[bot] creato un gruppo finto "prova" per la prova.'); }
if (!db.groups().length) console.log('[bot] nessun gruppo collegato. Collegane uno con: npm run admin -- collega <chat_id> <#TAGCLAN>');

let stopping = false;

/* --- 1. avvisi di guerra --- */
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

/* --- 3. controllo di chi è ancora nel clan --- */
async function checkLinks() {
  try {
    const r = await refreshLinks({ db, coc });
    if (r.left) console.log('[bot] collegamenti: ' + r.left + ' giocatore/i non più nel clan (autorizzazioni valide ancora ' + cfg.graceDays + ' giorni)');
  } catch (e) { console.error('[bot] controllo membri fallito: ' + e.message); }
}
checkLinks();
const linkTimer = setInterval(checkLinks, cfg.linkMinutes * 60000);

/* --- 2. comandi --- */
async function listen() {
  if (!tg.live) return;
  const ctx = { db, coc, botUsername: '', cache: new Map(), cooldown: new Map(), fails: new Map() };
  for (;;) {
    try { ctx.botUsername = (await tg.getMe()).username || ''; await tg.deleteWebhook(); break; }
    catch (e) { console.error('[bot] avvio ascolto fallito: ' + e.message); if (stopping) return; await sleep(10000); }
  }
  console.log('[bot] in ascolto come @' + ctx.botUsername);
  let offset = Number(db.kvGet('update_offset')) || 0;
  while (!stopping) {
    try {
      const updates = await tg.getUpdates(offset);
      for (const u of updates) {
        offset = u.update_id + 1;
        db.kvSet('update_offset', offset); // salvato subito: dopo un riavvio non si risponde due volte
        const r = await handle(u, Object.assign(ctx, { now: Date.now() }));
        await execute(tg, r);
      }
    } catch (e) {
      console.error('[bot] ascolto: ' + e.message);
      await sleep(e.status === 429 && e.retryAfter ? e.retryAfter * 1000 : 5000);
    }
  }
}
listen();

// Chiusura pulita (il server manda SIGTERM prima del backup)
function stop() { stopping = true; clearInterval(timer); clearInterval(linkTimer); try { db.close(); } catch { /* già chiuso */ } process.exit(0); }
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
