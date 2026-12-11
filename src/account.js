// Collegamento account, approvazione del capo, clan segnati (fase 4). Tutto in chat privata.
//
// Privacy: del collegamento si salvano solo identificativo Telegram, tag del giocatore, metodo e data
// (più clan e ruolo del gioco, per far scadere le autorizzazioni). Il token del gioco viene inoltrato a Supercell
// per la verifica, non si salva, non si scrive nei log, e il messaggio che lo contiene viene cancellato dalla chat.
//
// Ogni funzione restituisce { chatId, text, effects } con effects = azioni da eseguire in più:
//   { type: 'send', chatId, text, markup }   { type: 'delete', chatId, messageId }
//   { type: 'edit', chatId, messageId, text }  { type: 'answer', id, text, alert }
const { cfg } = require('./config');
const { esc } = require('./telegram');
const R = require('./roles');
const { tagArg, num, ROLE } = require('./util');

const MAX_ACCOUNTS = 5;     // account collegabili da una persona
const MAX_FOLLOWS = 10;     // clan segnabili da una persona
const FAIL_MAX = 5;         // token sbagliati ogni 15 minuti, per persona
const FAIL_WINDOW = 15 * 60000;
const DAY = 86400000;

const USAGE = '<b>Collega il tuo account</b>\n' +
  '/account #TAG TOKEN – verificato col token del gioco (Impostazioni → Altre impostazioni → Token API)\n' +
  '/account #TAG – il capo o un co-capo del tuo clan conferma con un tocco\n\n' +
  'Capi e co-capi devono usare sempre il token. Il token non viene mai salvato e cancello il tuo messaggio.';

const inlineKeys = (id) => ({ inline_keyboard: [[{ text: '✅ Conferma', callback_data: 'ap:' + id + ':y' }, { text: '❌ Rifiuta', callback_data: 'ap:' + id + ':n' }]] });

function failsLeft(ctx, tid, now) {
  const list = (ctx.fails.get(tid) || []).filter((t) => now - t < FAIL_WINDOW);
  ctx.fails.set(tid, list);
  return list.length < FAIL_MAX;
}
function addFail(ctx, tid, now) { ctx.fails.set(tid, (ctx.fails.get(tid) || []).filter((t) => now - t < FAIL_WINDOW).concat(now)); }

function privateOnly(msg, ctx, withDelete) {
  if (msg.chat.type === 'private') return null;
  return {
    chatId: msg.chat.id, replyTo: msg.message_id,
    text: 'Questo comando funziona solo in privato' + (ctx.botUsername ? ': scrivimi a @' + esc(ctx.botUsername) : '') + '.' +
      (withDelete ? ' Ho provato a cancellare il messaggio: se conteneva un token del gioco, generane uno nuovo.' : ''),
    effects: withDelete ? [{ type: 'delete', chatId: msg.chat.id, messageId: msg.message_id }] : []
  };
}

const levelLine = (db, tid, ctx) => 'Livello: <b>' + R.NAME[R.levelOf(db, tid, ctx.now, ctx.roleOpts).level] + '</b>';

/* ---------------- /account ---------------- */
async function account(msg, cmd, ctx) {
  const { db, coc, now } = ctx;
  const parts = cmd.arg.split(/\s+/).filter(Boolean);
  const token = parts[1];
  const wrong = privateOnly(msg, ctx, !!token);
  if (wrong) return wrong;

  const tid = String(msg.from.id), chatId = msg.chat.id;
  const effects = token ? [{ type: 'delete', chatId, messageId: msg.message_id }] : [];
  const reply = (text, more = []) => ({ chatId, text, effects: effects.concat(more) });

  if (!parts.length) return reply(USAGE);
  const tag = tagArg(parts[0]);
  if (!tag) return reply('Il tag non sembra valido: scrivilo come #2PP0LRQ.\n\n' + USAGE);

  const existing = db.getLink(tag);
  if (existing && existing.telegram_id === tid && (existing.method === 'token' || !token)) return reply('Questo account è già collegato a te.');
  if (!(existing && existing.telegram_id === tid) && db.linksOf(tid).length >= MAX_ACCOUNTS) return reply('Puoi collegare al massimo ' + MAX_ACCOUNTS + ' account. Scollegane uno con /scollega #TAG.');

  /* --- con il token: livello "verificato" --- */
  if (token) {
    if (!failsLeft(ctx, tid, now)) return reply('Troppi tentativi sbagliati: riprova tra 15 minuti con un token nuovo.');
    let player, ok = false;
    try {
      player = await coc.getPlayer(tag);
      ok = !!player && await coc.verifyToken(tag, token);
    } catch (e) { console.error('[bot] verifica token fallita: ' + e.message); return reply('Supercell non risponde in questo momento. Riprova tra poco.'); }
    if (!player) return reply('Non trovo nessun giocatore con il tag ' + esc(tag) + '.');
    if (!ok) { addFail(ctx, tid, now); return reply('Token non valido. Generane uno nuovo nel gioco e riprova.'); }
    ctx.fails.delete(tid);
    const moved = existing && existing.telegram_id !== tid ? existing.telegram_id : null;
    db.upsertLink(tag, tid, 'token', now, player.clan && player.clan.tag, player.role);
    return reply('✅ <b>' + esc(player.name) + '</b> ' + esc(tag) + ' è collegato, verificato col token.\n' + levelLine(db, tid, ctx) +
      '\nIl token non è stato salvato e ho cancellato il tuo messaggio.',
    moved ? [{ type: 'send', chatId: moved, text: 'Il collegamento dell\'account ' + esc(tag) + ' è stato spostato su un altro utente Telegram, dopo una verifica con il token del gioco. Se non sei stato tu, rigenera il token nel gioco.' }] : []);
  }

  /* --- senza token: approvazione di un capo --- */
  if (existing) return reply('Questo account è già collegato a un altro utente Telegram. Se è tuo, collegalo con il token.');
  let player;
  try { player = await coc.getPlayer(tag); }
  catch (e) { console.error('[bot] lettura giocatore fallita: ' + e.message); return reply('Supercell non risponde in questo momento. Riprova tra poco.'); }
  if (!player) return reply('Non trovo nessun giocatore con il tag ' + esc(tag) + '.');
  const clanTag = player.clan && player.clan.tag;
  if (!clanTag || !R.groupClans(db).has(clanTag)) return reply('Questo giocatore non è in uno dei clan del gruppo: l\'approvazione di un capo non è possibile. Usa il token: /account #TAG TOKEN');
  const leader = db.getLeader(clanTag);
  if (player.role === 'leader' || player.role === 'coLeader' || (leader && leader.player_tag === tag)) return reply('Capi e co-capi devono collegarsi con il token: /account #TAG TOKEN');
  if (db.pendingApproval(tid, tag)) return reply('Hai già una richiesta in attesa per questo account.');
  const approvers = R.approversOf(db, clanTag, now, ctx.roleOpts).filter((a) => a !== tid);
  if (!approvers.length) return reply('Nessun capo o co-capo di ' + esc(player.clan.name) + ' è ancora collegato al bot, quindi non c\'è chi possa approvare. Collega l\'account con il token, oppure chiedi al tuo capo di collegarsi per primo.');
  const id = db.addApproval(tid, tag, clanTag, now);
  const ask = '🔔 <b>Richiesta di collegamento</b>\n<a href="tg://user?id=' + tid + '">Questo utente Telegram</a> dice di essere <b>' + esc(player.name) + '</b> ' + esc(tag) +
    ' (Municipio ' + num(player.townHallLevel) + ', ' + (ROLE[player.role] || 'Membro') + ') di ' + esc(player.clan.name) + '.\nÈ davvero un tuo compagno di clan?';
  return reply('Richiesta inviata ai capi di ' + esc(player.clan.name) + '. Ti avviso appena qualcuno risponde.',
    approvers.map((a) => ({ type: 'send', chatId: a, text: ask, markup: inlineKeys(id) })));
}

/* ---------------- tocco sui pulsanti Conferma / Rifiuta ---------------- */
async function callback(cb, ctx) {
  const { db, coc, now } = ctx;
  const answer = (text, alert = true) => ({ type: 'answer', id: cb.id, text, alert });
  const m = /^ap:(\d+):(y|n)$/.exec(cb.data || '');
  if (!m) return { effects: [answer('', false)] };
  const by = String(cb.from.id);
  const ap = db.getApproval(Number(m[1]));
  if (!ap) return { effects: [answer('Richiesta non trovata o scaduta.')] };
  if (ap.status !== 'pending') return { effects: [answer('Questa richiesta è già stata gestita.')] };
  if (by === ap.telegram_id) return { effects: [answer('Non puoi approvare la tua richiesta.')] };
  if (!R.canApprove(db, by, ap.clan_tag, now, ctx.roleOpts)) return { effects: [answer('Solo un capo o co-capo di questo clan, collegato col token, può rispondere.')] };

  const edit = (text) => (cb.message ? [{ type: 'edit', chatId: cb.message.chat.id, messageId: cb.message.message_id, text }] : []);
  const tell = (text) => ({ type: 'send', chatId: ap.telegram_id, text });
  const close = (status) => db.decideApproval(ap.id, status, by, now);

  if (m[2] === 'n') {
    if (!close('rejected')) return { effects: [answer('Questa richiesta è già stata gestita.')] };
    return { effects: [answer('Rifiutata.', false), ...edit('❌ Hai rifiutato la richiesta per ' + esc(ap.player_tag) + '.'), tell('❌ La tua richiesta di collegare ' + esc(ap.player_tag) + ' non è stata approvata. Se è un errore, parla con il tuo capo.')] };
  }

  // Conferma: si ricontrolla subito il giocatore, perché dalla richiesta può essere cambiato qualcosa
  let player;
  try { player = await coc.getPlayer(ap.player_tag); } catch (e) { console.error('[bot] lettura giocatore fallita: ' + e.message); return { effects: [answer('Supercell non risponde: riprova tra poco.')] }; }
  const stillOk = player && player.clan && player.clan.tag === ap.clan_tag && player.role !== 'leader' && player.role !== 'coLeader';
  if (!stillOk || db.getLink(ap.player_tag)) {
    close('expired');
    return { effects: [answer('Richiesta non più valida: il giocatore non è più un membro del clan o è già collegato.'), ...edit('⚠️ Richiesta non più valida per ' + esc(ap.player_tag) + '.'), tell('La richiesta per ' + esc(ap.player_tag) + ' non è più valida. Riprova con /account.')] };
  }
  if (!close('approved')) return { effects: [answer('Questa richiesta è già stata gestita.')] };
  db.upsertLink(ap.player_tag, ap.telegram_id, 'approval', now, ap.clan_tag, player.role);
  return { effects: [answer('Confermato ✅', false), ...edit('✅ Hai confermato ' + esc(player.name) + ' ' + esc(ap.player_tag) + '.'),
    tell('✅ <b>' + esc(player.name) + '</b> ' + esc(ap.player_tag) + ' è collegato, con l\'approvazione di un capo.\nLivello: <b>' + R.NAME[R.levelOf(db, ap.telegram_id, now, ctx.roleOpts).level] + '</b>')] };
}

/* ---------------- /io e /scollega ---------------- */
function me(msg, ctx) {
  const wrong = privateOnly(msg, ctx, false);
  if (wrong) return wrong;
  const { db, now } = ctx, tid = String(msg.from.id);
  const { level, accounts } = R.levelOf(db, tid, now, ctx.roleOpts);
  if (!accounts.length && level === 'base') return { chatId: msg.chat.id, text: 'Non hai collegato nessun account: sei al livello <b>Base</b>.\n\n' + USAGE, effects: [] };
  const lines = accounts.map((a) => {
    const l = a.link, grace = l.left_at != null ? Math.max(0, Math.ceil(((ctx.roleOpts && ctx.roleOpts.graceDays) || cfg.graceDays) - (now - l.left_at) / DAY)) : 0;
    const where = a.standing === 'active' ? 'nel clan ' + esc(l.clan_tag)
      : a.standing === 'grace' ? 'uscito da ' + esc(l.clan_tag) + ', autorizzazioni ancora per ' + grace + ' g'
        : 'nessuna autorizzazione di clan';
    return '• ' + esc(l.player_tag) + ' · ' + (l.method === 'token' ? 'verificato col token' : 'approvato da un capo') + ' · ' + where;
  });
  const follows = db.follows(tid).length;
  return { chatId: msg.chat.id, text: '👤 Livello: <b>' + R.NAME[level] + '</b>\n' + (lines.length ? lines.join('\n') : 'Nessun account collegato.') + (follows ? '\nClan seguiti: ' + follows : ''), effects: [] };
}

function unlink(msg, cmd, ctx) {
  const wrong = privateOnly(msg, ctx, false);
  if (wrong) return wrong;
  const { db } = ctx, tid = String(msg.from.id), chatId = msg.chat.id;
  if (cmd.arg) {
    const tag = tagArg(cmd.arg);
    const link = tag && db.getLink(tag);
    if (!link || link.telegram_id !== tid) return { chatId, text: 'Non hai collegato nessun account con quel tag.', effects: [] };
    db.removeLink(tag);
    return { chatId, text: 'Collegamento di ' + esc(tag) + ' cancellato.', effects: [] };
  }
  const n = db.removeLinksOf(tid), f = db.removeFollowsOf(tid);
  return { chatId, text: n || f ? 'Fatto: ho cancellato ' + n + ' collegamento/i e i clan che seguivi. Di te non resta nulla.' : 'Non avevi nessun collegamento.', effects: [] };
}

/* ---------------- clan segnati (vista base) ---------------- */
async function follow(msg, cmd, ctx) {
  const wrong = privateOnly(msg, ctx, false);
  if (wrong) return wrong;
  const { db } = ctx, tid = String(msg.from.id), chatId = msg.chat.id;
  const tag = tagArg(cmd.arg);
  if (!tag) return { chatId, text: 'Scrivi il tag del clan, per esempio: /segui #2PP0LRQ', effects: [] };
  if (db.follows(tid).some((f) => f.clan_tag === tag)) return { chatId, text: 'Segui già questo clan.', effects: [] };
  if (db.follows(tid).length >= MAX_FOLLOWS) return { chatId, text: 'Puoi seguire al massimo ' + MAX_FOLLOWS + ' clan. Toglierne uno con /non_seguire #TAG.', effects: [] };
  let clan;
  try { clan = await ctx.cached('c|' + tag, () => ctx.coc.getClan(tag)); }
  catch (e) { console.error('[bot] lettura clan fallita: ' + e.message); return { chatId, text: 'Supercell non risponde in questo momento. Riprova tra poco.', effects: [] }; }
  if (!clan) return { chatId, text: 'Non trovo nessun clan con il tag ' + esc(tag) + '.', effects: [] };
  db.addFollow(tid, tag, ctx.now);
  return { chatId, text: '⭐ Ora segui <b>' + esc(clan.name) + '</b> ' + esc(tag) + '. Vedi la scheda con /clan ' + esc(tag) + ' e l\'elenco con /seguiti.', effects: [] };
}

function unfollow(msg, cmd, ctx) {
  const wrong = privateOnly(msg, ctx, false);
  if (wrong) return wrong;
  const tag = tagArg(cmd.arg);
  const done = tag && ctx.db.removeFollow(String(msg.from.id), tag);
  return { chatId: msg.chat.id, text: done ? 'Non segui più ' + esc(tag) + '.' : tag ? 'Non stavi seguendo quel clan.' : 'Scrivi il tag del clan: /non_seguire #2PP0LRQ', effects: [] };
}

async function followed(msg, ctx) {
  const wrong = privateOnly(msg, ctx, false);
  if (wrong) return wrong;
  const list = ctx.db.follows(String(msg.from.id));
  if (!list.length) return { chatId: msg.chat.id, text: 'Non segui nessun clan. Aggiungine uno con /segui #TAGCLAN.', effects: [] };
  const lines = [];
  for (const f of list) {
    try {
      const c = await ctx.cached('c|' + f.clan_tag, () => ctx.coc.getClan(f.clan_tag));
      lines.push(c ? '• <b>' + esc(c.name) + '</b> ' + esc(c.tag) + ' · livello ' + num(c.clanLevel) + ' · ' + num(c.members) + '/50' : '• ' + esc(f.clan_tag) + ' (non trovato)');
    } catch (e) { lines.push('• ' + esc(f.clan_tag) + ' (non disponibile ora)'); }
  }
  return { chatId: msg.chat.id, text: '⭐ <b>Clan seguiti</b>\n' + lines.join('\n') + '\nDettagli: /clan #TAG', effects: [] };
}

module.exports = { account, callback, me, unlink, follow, unfollow, followed, USAGE };
