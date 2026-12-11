// Comandi dell'amministratore (fase 2: i gruppi li collega a mano l'amministratore).
//   npm run admin -- collega <chat_id> <#TAGCLAN>
//   npm run admin -- scollega <chat_id>
//   npm run admin -- notifiche <chat_id> inizio|fine on|off
//   npm run admin -- elenco
//   npm run admin -- coda
const path = require('node:path');
const { cfg, normTag } = require('./config');
const dbm = require('./db');

const db = dbm.open(path.join(cfg.dataDir, 'bot.db'));
const [cmd, a, b, c] = process.argv.slice(2);

function usage() {
  console.log('Uso:\n  collega <chat_id> <#TAGCLAN>\n  scollega <chat_id>\n  notifiche <chat_id> inizio|fine on|off\n  elenco\n  coda');
  process.exitCode = 1;
}

if (cmd === 'collega' && a && b) {
  const tag = normTag(b);
  if (tag.length < 4) { console.log('Tag del clan non valido.'); process.exitCode = 1; }
  else { db.setGroup(a, tag); console.log('Gruppo ' + a + ' collegato al clan ' + tag + '.'); }
} else if (cmd === 'scollega' && a) {
  console.log(db.removeGroup(a) ? 'Gruppo ' + a + ' scollegato.' : 'Gruppo non trovato.');
} else if (cmd === 'notifiche' && a && ['inizio', 'fine'].includes(b) && ['on', 'off'].includes(c)) {
  console.log(db.setNotify(a, b === 'inizio' ? 'start' : 'end', c === 'on') ? 'Fatto.' : 'Gruppo non trovato.');
} else if (cmd === 'elenco') {
  const gs = db.groups();
  if (!gs.length) console.log('Nessun gruppo collegato.');
  gs.forEach((g) => console.log(g.chat_id + '  ' + g.clan_tag + '  inizio=' + (g.notify_start ? 'on' : 'off') + '  fine=' + (g.notify_end ? 'on' : 'off')));
} else if (cmd === 'coda') {
  const o = db.outbox();
  if (!o.length) console.log('Nessun messaggio.');
  o.forEach((m) => console.log((m.sent_at === null ? 'IN CODA ' : m.sent_at === 0 ? 'SCARTATO' : 'INVIATO ') + '  ' + m.key));
} else usage();

db.close();
