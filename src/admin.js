// Comandi dell'amministratore (fase 2: i gruppi li collega a mano l'amministratore).
//   npm run admin -- collega <chat_id> <#TAGCLAN>
//   npm run admin -- scollega <chat_id>
//   npm run admin -- notifiche <chat_id> inizio|fine on|off
//   npm run admin -- elenco
//   npm run admin -- coda
//   npm run admin -- capo <#TAGCLAN> <#TAGGIOCATORE>      assegna il capo di un clan (fase 4)
//   npm run admin -- capo-togli <#TAGCLAN>
//   npm run admin -- capi
//   npm run admin -- legami                                  collegamenti account (senza token: non si salvano)
//   npm run admin -- revoca <telegram_id>                   cancella i collegamenti di una persona
const path = require('node:path');
const { cfg, normTag } = require('./config');
const { TAG_RE } = require('./util');
const R = require('./roles');
const dbm = require('./db');

const db = dbm.open(path.join(cfg.dataDir, 'bot.db'));
const [cmd, a, b, c] = process.argv.slice(2);

function usage() {
  console.log('Uso:\n  collega <chat_id> <#TAGCLAN>\n  scollega <chat_id>\n  notifiche <chat_id> inizio|fine on|off\n  elenco\n  coda\n  capo <#TAGCLAN> <#TAGGIOCATORE>\n  capo-togli <#TAGCLAN>\n  capi\n  legami\n  revoca <telegram_id>');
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
} else if (cmd === 'capo' && a && b) {
  const clan = normTag(a), player = normTag(b);
  if (!TAG_RE.test(player)) { console.log('Tag del giocatore non valido.'); process.exitCode = 1; }
  else { db.setLeader(clan, player); console.log('Capo di ' + clan + ': ' + player + '. Per avere i poteri deve collegarsi al bot con il token.'); }
} else if (cmd === 'capo-togli' && a) {
  console.log(db.removeLeader(normTag(a)) ? 'Capo tolto.' : 'Nessun capo assegnato a quel clan.');
} else if (cmd === 'capi') {
  const l = db.leaders();
  if (!l.length) console.log('Nessun capo assegnato.');
  l.forEach((x) => console.log(x.clan_tag + '  capo: ' + x.player_tag));
} else if (cmd === 'legami') {
  const now = Date.now(), clans = R.groupClans(db), links = db.allLinks();
  if (!links.length) console.log('Nessun collegamento.');
  links.forEach((l) => console.log(l.player_tag + '  telegram=' + l.telegram_id + '  ' + l.method + '  clan=' + (l.clan_tag || '-') + '  ' + R.standing(l, clans, now)));
} else if (cmd === 'revoca' && a) {
  console.log('Cancellati ' + db.removeLinksOf(a) + ' collegamento/i.');
} else usage();

db.close();
