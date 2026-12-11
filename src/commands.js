// Comandi pubblici (fase 3): /clan, /guerra, /player #TAG, /donazioni, più /start e /help.
// Il bot legge SOLO i messaggi che iniziano con "/": tutto il resto viene scartato subito, senza leggerlo né salvarlo.
// I dati arrivano dall'API ufficiale di Clash of Clans (sola lettura). Nessun comando richiede il collegamento dell'account.
const { parseTime } = require('./coc');
const { esc } = require('./telegram');
const { TAG_RE, tagArg, num, ROLE } = require('./util');
const A = require('./account');

const WAR_LEAGUE_NONE = 'Nessuna lega';
const COOLDOWN_MS = 5000;   // stesso comando nello stesso gruppo: uno ogni 5 secondi, il resto si ignora
const CACHE_MS = 60000;     // risposte dell'API riusate per 1 minuto (protegge la chiave Supercell)

const pct = (n) => (Math.round(Number(n || 0) * 10) / 10).toString().replace('.', ',') + '%';

function duration(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
  if (d) return d + ' g ' + h + ' h';
  if (h) return h + ' h ' + m + ' min';
  return m + ' min';
}

// "/clan@NomeBot argomento" → { name: 'clan', arg: 'argomento' }. Null se non è un comando per questo bot.
function parseCommand(text, botUsername) {
  const m = /^\/([A-Za-z_]+)(?:@(\w+))?(?:\s+([\s\S]*))?$/.exec(String(text || '').trim());
  if (!m) return null;
  if (m[2] && botUsername && m[2].toLowerCase() !== botUsername.toLowerCase()) return null; // comando per un altro bot
  return { name: m[1].toLowerCase(), arg: (m[3] || '').trim() };
}

const HELP = '<b>Comandi</b>\n' +
  '/clan [#TAG] – scheda del clan del gruppo (o di un altro clan)\n' +
  '/guerra – guerra in corso\n' +
  '/membri [#TAG] – elenco membri con ruolo e trofei\n' +
  '/donazioni – classifica donazioni\n' +
  '/player #TAG – scheda di un giocatore\n\n' +
  '<b>In privato</b>\n' +
  '/account – collega il tuo account di gioco\n' +
  '/io – il tuo livello e gli account collegati\n' +
  '/segui #TAG · /non_seguire #TAG · /seguiti – clan seguiti\n' +
  '/scollega – cancella i tuoi collegamenti\n\n' +
  'Dati dal gioco, non affiliato a Supercell.';

/* ---------------- testi ---------------- */
function clanText(c) {
  const lega = c.warLeague && c.warLeague.name ? c.warLeague.name : WAR_LEAGUE_NONE;
  return '🛡️ <b>' + esc(c.name) + '</b> ' + esc(c.tag) + '\n' +
    'Livello ' + num(c.clanLevel) + ' · ' + num(c.members) + '/50 membri\n' +
    'Punti clan: ' + num(c.clanPoints) + '\n' +
    'Guerre: ' + num(c.warWins) + ' vinte · ' + num(c.warLosses) + ' perse · ' + num(c.warTies) + ' pareggiate' +
    (c.warWinStreak ? '\nSerie di vittorie: ' + num(c.warWinStreak) : '') + '\n' +
    'Lega guerre: ' + esc(lega);
}

function warText(w, now) {
  if (!w || w.state === 'notInWar') return 'Nessuna guerra in corso.';
  if (w.state === 'private') return 'Il registro guerre di questo clan è privato: non posso vedere la guerra.';
  const a = w.clan || {}, b = w.opponent || {};
  const head = esc(a.name) + ' contro <b>' + esc(b.name) + '</b> (' + w.teamSize + ' contro ' + w.teamSize + ')\n';
  const score = a.name ? (a.stars || 0) + '★ (' + pct(a.destructionPercentage) + ') – ' + (b.stars || 0) + '★ (' + pct(b.destructionPercentage) + ')' : '';
  if (w.state === 'preparation') {
    const start = parseTime(w.startTime);
    return '🛠️ <b>Preparazione</b>\n' + head + (start ? 'I combattimenti iniziano tra ' + duration(start - now) : '');
  }
  if (w.state === 'inWar') {
    const end = parseTime(w.endTime), per = w.attacksPerMember || 2;
    return '⚔️ <b>Guerra in corso</b>\n' + head + score + '\n' +
      'Attacchi usati: ' + (a.attacks || 0) + '/' + (w.teamSize * per) +
      (end ? '\nFinisce tra ' + duration(end - now) : '');
  }
  if (w.state === 'warEnded') {
    const win = (a.stars || 0) !== (b.stars || 0) ? (a.stars || 0) > (b.stars || 0) : Number(a.destructionPercentage || 0) > Number(b.destructionPercentage || 0);
    const tie = (a.stars || 0) === (b.stars || 0) && Number(a.destructionPercentage || 0) === Number(b.destructionPercentage || 0);
    return '🏁 <b>Ultima guerra: ' + (tie ? 'pareggio' : win ? 'vittoria' : 'sconfitta') + '</b>\n' + head + score;
  }
  return 'Nessuna guerra in corso.';
}

function donationsText(c) {
  const list = (c.memberList || []).slice().sort((x, y) => (y.donations || 0) - (x.donations || 0)).slice(0, 10);
  if (!list.length) return 'Non ci sono membri da mostrare.';
  const total = (c.memberList || []).reduce((s, m) => s + (m.donations || 0), 0);
  return '🎁 <b>Donazioni · ' + esc(c.name) + '</b> (stagione)\n' +
    list.map((m, i) => (i + 1) + '. ' + esc(m.name) + ' – ' + num(m.donations) + ' (ricevute ' + num(m.donationsReceived) + ')').join('\n') +
    '\nTotale clan: ' + num(total);
}

function playerText(p) {
  const clan = p.clan ? esc(p.clan.name) + ' ' + esc(p.clan.tag) + (p.role ? ' · ' + (ROLE[p.role] || esc(p.role)) : '') : 'Senza clan';
  return '👤 <b>' + esc(p.name) + '</b> ' + esc(p.tag) + '\n' +
    'Municipio ' + num(p.townHallLevel) + ' · livello ' + num(p.expLevel) + '\n' +
    'Clan: ' + clan + '\n' +
    'Trofei: ' + num(p.trophies) + ' (record ' + num(p.bestTrophies) + ')\n' +
    'Stelle guerra: ' + num(p.warStars) + '\n' +
    'Donazioni: ' + num(p.donations) + ' · ricevute ' + num(p.donationsReceived);
}

/* ---------------- gestione ---------------- */
const COMMANDS = ['start', 'help', 'clan', 'guerra', 'donazioni', 'player', 'membri', 'account', 'io', 'scollega', 'segui', 'non_seguire', 'seguiti'];
const NO_COOLDOWN = ['account']; // se un secondo /account col token venisse ignorato, il token resterebbe visibile nella chat

function membersText(c) {
  const list = (c.memberList || []).slice().sort((x, y) => (x.clanRank || 99) - (y.clanRank || 99));
  if (!list.length) return 'Non ci sono membri da mostrare.';
  return '👥 <b>Membri · ' + esc(c.name) + '</b> (' + list.length + ')\n' +
    list.map((m, i) => (i + 1) + '. ' + esc(m.name) + ' · ' + (ROLE[m.role] || esc(m.role)) + ' · ' + num(m.trophies) + ' 🏆').join('\n');
}

// Un aggiornamento di Telegram → la risposta da mandare, oppure null (niente da fare).
// La risposta è { chatId, text, replyTo?, effects? }: effects sono azioni in più (messaggi ai capi, cancellazioni, pulsanti).
// ctx = { db, coc, botUsername, now, cache: Map, cooldown: Map, fails: Map, roleOpts? }
async function handle(update, ctx) {
  const now = ctx.now || Date.now();
  ctx = Object.assign(ctx, { now });
  if (!ctx.fails) ctx.fails = new Map();
  ctx.cached = async (key, fn) => {
    const hit = ctx.cache.get(key);
    if (hit && now - hit.t < CACHE_MS) return hit.v;
    const v = await fn();
    ctx.cache.set(key, { t: now, v });
    if (ctx.cache.size > 500) { for (const [k, h] of ctx.cache) if (now - h.t >= CACHE_MS) ctx.cache.delete(k); }
    return v;
  };

  // Tocco su un pulsante (conferma o rifiuto di una richiesta di collegamento)
  if (update && update.callback_query) {
    const cb = update.callback_query;
    if (!cb.from || cb.from.is_bot) return null;
    try { return await A.callback(cb, ctx); }
    catch (e) { console.error('[bot] pulsante fallito: ' + e.message); return { effects: [{ type: 'answer', id: cb.id, text: 'Qualcosa non ha funzionato: riprova tra poco.', alert: true }] }; }
  }

  const msg = update && update.message;
  if (!msg || !msg.chat || !msg.from || typeof msg.text !== 'string' || msg.text[0] !== '/') return null; // solo comandi
  if (msg.from.is_bot) return null;
  const cmd = parseCommand(msg.text, ctx.botUsername);
  if (!cmd || !COMMANDS.includes(cmd.name)) return null;

  const chatId = msg.chat.id, replyTo = msg.message_id;
  const reply = (text) => ({ chatId, text, replyTo });

  if (!NO_COOLDOWN.includes(cmd.name)) {
    const ck = chatId + '|' + cmd.name;
    if (now - (ctx.cooldown.get(ck) || 0) < COOLDOWN_MS) return null;
    ctx.cooldown.set(ck, now);
    if (ctx.cooldown.size > 2000) { for (const [k, t] of ctx.cooldown) if (now - t > COOLDOWN_MS) ctx.cooldown.delete(k); }
  }

  try {
    if (cmd.name === 'start' || cmd.name === 'help') return reply(HELP);

    // Collegamento account e clan seguiti: solo in privato (controllo dentro account.js)
    if (cmd.name === 'account') return await A.account(msg, cmd, ctx);
    if (cmd.name === 'io') return A.me(msg, ctx);
    if (cmd.name === 'scollega') return A.unlink(msg, cmd, ctx);
    if (cmd.name === 'segui') return await A.follow(msg, cmd, ctx);
    if (cmd.name === 'non_seguire') return A.unfollow(msg, cmd, ctx);
    if (cmd.name === 'seguiti') return await A.followed(msg, ctx);

    if (cmd.name === 'player') {
      const tag = tagArg(cmd.arg);
      if (!tag) return reply('Scrivi il tag del giocatore, per esempio: /player #2PP');
      const p = await ctx.cached('p|' + tag, () => ctx.coc.getPlayer(tag));
      return reply(p ? playerText(p) : 'Non trovo nessun giocatore con il tag ' + esc(tag) + '.');
    }

    // /clan e /membri funzionano per qualsiasi clan (dati pubblici, vista base); senza tag usano il clan del gruppo
    const argTag = tagArg(cmd.arg);
    if (cmd.arg && !argTag && ['clan', 'membri'].includes(cmd.name)) return reply('Il tag del clan non sembra valido: scrivilo come #2PP0LRQ.');
    if (argTag && ['clan', 'membri'].includes(cmd.name)) {
      const clan = await ctx.cached('c|' + argTag, () => ctx.coc.getClan(argTag));
      if (!clan) return reply('Non trovo nessun clan con il tag ' + esc(argTag) + '.');
      return reply(cmd.name === 'clan' ? clanText(clan) : membersText(clan));
    }

    // gli altri parlano del clan collegato al gruppo
    const group = ctx.db.getGroup(chatId);
    if (!group) {
      return reply(msg.chat.type === 'private'
        ? 'Questo comando funziona nei gruppi collegati a un clan. Per un altro clan scrivi il tag: /clan #TAG'
        : 'Questo gruppo non è ancora collegato a un clan: chiedi all\'amministratore.');
    }
    if (cmd.name === 'guerra') return reply(warText(await ctx.cached('w|' + group.clan_tag, () => ctx.coc.getCurrentWar(group.clan_tag)), now));
    const clan = await ctx.cached('c|' + group.clan_tag, () => ctx.coc.getClan(group.clan_tag));
    if (!clan) return reply('Non trovo il clan ' + esc(group.clan_tag) + ': controlla il collegamento.');
    return reply(cmd.name === 'clan' ? clanText(clan) : cmd.name === 'membri' ? membersText(clan) : donationsText(clan));
  } catch (e) {
    console.error('[bot] comando /' + cmd.name + ' fallito: ' + e.message);
    return reply('Supercell non risponde in questo momento. Riprova tra poco.');
  }
}

module.exports = { handle, parseCommand, clanText, warText, donationsText, playerText, membersText, duration };
