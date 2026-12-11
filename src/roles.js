// Ruoli e livelli di visione (fase 4).
//   admin  : gli identificativi Telegram in ADMIN_TELEGRAM_IDS
//   capo   : assegnato a mano dall'amministratore (tabella leaders), verificato col token
//   cocapo : co-capo dai dati del gioco (il capo del gioco conta come co-capo se non è anche "capo" del bot), verificato col token
//   membro : giocatore collegato (anche anziano) in uno dei clan dei gruppi
//   base   : chiunque altro, anche non collegato
// Le funzioni da capo e co-capo richiedono SEMPRE il token: un collegamento "per approvazione" arriva al massimo a "membro".
// Chi esce dal clan perde le autorizzazioni di quel clan dopo GRACE_DAYS giorni.
const { cfg } = require('./config');

const DAY = 86400000;
const RANK = { base: 0, membro: 1, cocapo: 2, capo: 3, admin: 4 };
const NAME = { base: 'Base', membro: 'Membro', cocapo: 'Co-capo', capo: 'Capo', admin: 'Amministratore' };

const isAdmin = (tid, adminIds = cfg.adminIds) => adminIds.map(String).includes(String(tid));

// I clan dei gruppi collegati: sono "i clan del gruppo", gli unici in cui un collegamento dà ruoli
const groupClans = (db) => new Set(db.groups().map((g) => g.clan_tag));

// 'active' = nel clan adesso · 'grace' = uscito da poco, autorizzazioni ancora valide · 'none' = nessuna autorizzazione
function standing(link, clans, now, graceDays = cfg.graceDays) {
  if (!link.clan_tag || !clans.has(link.clan_tag)) return 'none';
  if (link.left_at == null) return 'active';
  return now - link.left_at <= graceDays * DAY ? 'grace' : 'none';
}

function linkLevel(db, link, clans, now, opts) {
  if (standing(link, clans, now, opts.graceDays) === 'none') return 'base';
  if (link.method !== 'token') return 'membro';
  const leader = db.getLeader(link.clan_tag);
  if (leader && leader.player_tag === link.player_tag) return 'capo';
  if (link.game_role === 'leader' || link.game_role === 'coLeader') return 'cocapo';
  return 'membro';
}

// Livello migliore tra gli account collegati, più l'elenco dettagliato
function levelOf(db, tid, now = Date.now(), opts = {}) {
  const clans = groupClans(db);
  const accounts = db.linksOf(tid).map((l) => ({ link: l, standing: standing(l, clans, now, opts.graceDays), level: linkLevel(db, l, clans, now, opts) }));
  let level = accounts.reduce((best, a) => (RANK[a.level] > RANK[best] ? a.level : best), 'base');
  if (isAdmin(tid, opts.adminIds)) level = 'admin';
  return { level, accounts };
}

// Chi può approvare una richiesta per quel clan: amministratore, oppure capo/co-capo del clan verificato col token
// e ancora dentro il clan (non basta il periodo di tolleranza).
function canApprove(db, tid, clanTag, now = Date.now(), opts = {}) {
  if (isAdmin(tid, opts.adminIds)) return true;
  const clans = groupClans(db);
  return db.linksOf(tid).some((l) => l.clan_tag === clanTag && standing(l, clans, now, opts.graceDays) === 'active' &&
    ['capo', 'cocapo'].includes(linkLevel(db, l, clans, now, opts)));
}

// Chi riceve le richieste di approvazione per un clan
function approversOf(db, clanTag, now = Date.now(), opts = {}) {
  const ids = new Set(db.allLinks().map((l) => l.telegram_id));
  (opts.adminIds || cfg.adminIds).forEach((a) => ids.add(String(a)));
  return [...ids].filter((tid) => canApprove(db, tid, clanTag, now, opts));
}

// Controllo periodico: chi è ancora nel clan? Aggiorna clan e ruolo del gioco e la data di uscita.
// Se anche UNA lettura dei clan fallisce non si cambia nulla: un errore dell'API non deve far "uscire" nessuno.
async function refreshLinks({ db, coc, now = Date.now() }) {
  const clans = [...groupClans(db)];
  const links = db.allLinks();
  if (!clans.length || !links.length) return { checked: 0 };
  const where = new Map();
  for (const tag of clans) {
    let clan;
    try { clan = await coc.getClan(tag); } catch (e) { console.error('[bot] controllo membri saltato (' + tag + '): ' + e.message); return { skipped: true }; }
    if (!clan) { console.error('[bot] controllo membri saltato: clan ' + tag + ' non trovato'); return { skipped: true }; }
    for (const m of clan.memberList || []) where.set(m.tag, { clan: tag, role: m.role });
  }
  let left = 0;
  for (const l of links) {
    const w = where.get(l.player_tag);
    if (w) db.setLinkState(l.player_tag, w.clan, w.role, null);
    else if (l.left_at == null) { db.setLinkState(l.player_tag, l.clan_tag, l.game_role, now); left++; }
  }
  db.purgeApprovals(now);
  return { checked: links.length, left };
}

module.exports = { levelOf, canApprove, approversOf, refreshLinks, standing, isAdmin, NAME, RANK, groupClans };
