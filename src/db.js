// Database del bot (SQLite incluso in Node). Due tabelle:
//  - groups: i gruppi Telegram collegati ai clan, con gli interruttori delle notifiche
//  - outbox: i messaggi da mandare. La chiave unica impedisce di creare due volte lo stesso avviso
//    (è anche l'elenco delle guerre già notificate); sent_at vuoto = in coda, per esempio di notte.
//    sent_at = 0 vuol dire "scartato" (errore definitivo, per esempio il bot è stato tolto dal gruppo).
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS groups (
  chat_id TEXT PRIMARY KEY,
  clan_tag TEXT NOT NULL,
  notify_start INTEGER NOT NULL DEFAULT 1,
  notify_end INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS outbox (
  key TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  sent_at INTEGER
);
CREATE INDEX IF NOT EXISTS outbox_pending ON outbox (sent_at, created_at);
-- Collegamento account Telegram <-> giocatore. Si salvano solo: identificativo Telegram, tag, metodo (token o approvazione) e data.
-- clan_tag, game_role e left_at servono a far scadere le autorizzazioni 3 giorni dopo l'uscita dal clan. Il token del gioco NON si salva mai.
CREATE TABLE IF NOT EXISTS links (
  player_tag TEXT PRIMARY KEY,
  telegram_id TEXT NOT NULL,
  method TEXT NOT NULL,
  linked_at INTEGER NOT NULL,
  clan_tag TEXT,
  game_role TEXT,
  left_at INTEGER
);
CREATE INDEX IF NOT EXISTS links_telegram ON links (telegram_id);
-- Richieste di collegamento da far approvare a un capo o co-capo (si cancellano dopo la decisione o dopo 7 giorni)
CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  player_tag TEXT NOT NULL,
  clan_tag TEXT NOT NULL,
  requested_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  decided_by TEXT,
  decided_at INTEGER
);
-- Capo di ogni clan, assegnato a mano dall'amministratore
CREATE TABLE IF NOT EXISTS leaders (clan_tag TEXT PRIMARY KEY, player_tag TEXT NOT NULL, assigned_at INTEGER NOT NULL);
-- Clan segnati (vista base) da ogni utente
CREATE TABLE IF NOT EXISTS follows (telegram_id TEXT NOT NULL, clan_tag TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (telegram_id, clan_tag));
-- Piccoli valori del bot (per ora: l'ultimo messaggio di Telegram già letto, per non rispondere due volte dopo un riavvio)
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
`;

// file = percorso del database, oppure ':memory:' per i test
function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec(SCHEMA);

  const q = {
    groups: db.prepare('SELECT * FROM groups ORDER BY created_at'),
    group: db.prepare('SELECT * FROM groups WHERE chat_id = ?'),
    setGroup: db.prepare('INSERT INTO groups (chat_id, clan_tag, created_at) VALUES (?, ?, ?) ON CONFLICT(chat_id) DO UPDATE SET clan_tag = excluded.clan_tag'),
    delGroup: db.prepare('DELETE FROM groups WHERE chat_id = ?'),
    setFlag: { start: db.prepare('UPDATE groups SET notify_start = ? WHERE chat_id = ?'), end: db.prepare('UPDATE groups SET notify_end = ? WHERE chat_id = ?') },
    enqueue: db.prepare('INSERT OR IGNORE INTO outbox (key, chat_id, text, created_at) VALUES (?, ?, ?, ?)'),
    pending: db.prepare('SELECT * FROM outbox WHERE sent_at IS NULL ORDER BY created_at, key'),
    sent: db.prepare('UPDATE outbox SET sent_at = ? WHERE key = ?'),
    all: db.prepare('SELECT * FROM outbox ORDER BY created_at, key'),
    link: db.prepare('SELECT * FROM links WHERE player_tag = ?'),
    linksOf: db.prepare('SELECT * FROM links WHERE telegram_id = ? ORDER BY linked_at'),
    allLinks: db.prepare('SELECT * FROM links ORDER BY linked_at'),
    upLink: db.prepare('INSERT INTO links (player_tag, telegram_id, method, linked_at, clan_tag, game_role, left_at) VALUES (?, ?, ?, ?, ?, ?, NULL) ON CONFLICT(player_tag) DO UPDATE SET telegram_id = excluded.telegram_id, method = excluded.method, linked_at = excluded.linked_at, clan_tag = excluded.clan_tag, game_role = excluded.game_role, left_at = NULL'),
    setLinkState: db.prepare('UPDATE links SET clan_tag = ?, game_role = ?, left_at = ? WHERE player_tag = ?'),
    delLink: db.prepare('DELETE FROM links WHERE player_tag = ?'),
    delLinksOf: db.prepare('DELETE FROM links WHERE telegram_id = ?'),
    addApproval: db.prepare('INSERT INTO approvals (telegram_id, player_tag, clan_tag, requested_at) VALUES (?, ?, ?, ?)'),
    approval: db.prepare('SELECT * FROM approvals WHERE id = ?'),
    pendingApproval: db.prepare("SELECT * FROM approvals WHERE telegram_id = ? AND player_tag = ? AND status = 'pending'"),
    decide: db.prepare("UPDATE approvals SET status = ?, decided_by = ?, decided_at = ? WHERE id = ? AND status = 'pending'"),
    purgeApprovals: db.prepare("DELETE FROM approvals WHERE (status = 'pending' AND requested_at < ?) OR (status <> 'pending' AND decided_at < ?)"),
    leader: db.prepare('SELECT * FROM leaders WHERE clan_tag = ?'),
    leaders: db.prepare('SELECT * FROM leaders ORDER BY clan_tag'),
    setLeader: db.prepare('INSERT INTO leaders (clan_tag, player_tag, assigned_at) VALUES (?, ?, ?) ON CONFLICT(clan_tag) DO UPDATE SET player_tag = excluded.player_tag, assigned_at = excluded.assigned_at'),
    delLeader: db.prepare('DELETE FROM leaders WHERE clan_tag = ?'),
    follows: db.prepare('SELECT * FROM follows WHERE telegram_id = ? ORDER BY created_at'),
    addFollow: db.prepare('INSERT OR IGNORE INTO follows (telegram_id, clan_tag, created_at) VALUES (?, ?, ?)'),
    delFollow: db.prepare('DELETE FROM follows WHERE telegram_id = ? AND clan_tag = ?'),
    delFollowsOf: db.prepare('DELETE FROM follows WHERE telegram_id = ?'),
    kvGet: db.prepare('SELECT value FROM kv WHERE key = ?'),
    kvSet: db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  };

  return {
    raw: db,
    groups: () => q.groups.all(),
    getGroup: (chatId) => q.group.get(String(chatId)),
    setGroup: (chatId, clanTag, now = Date.now()) => { q.setGroup.run(String(chatId), clanTag, now); },
    removeGroup: (chatId) => Number(q.delGroup.run(String(chatId)).changes) > 0,
    setNotify: (chatId, kind, on) => Number(q.setFlag[kind].run(on ? 1 : 0, String(chatId)).changes) > 0,
    // Vero se il messaggio è nuovo, falso se esisteva già (stessa chiave)
    enqueue: (key, chatId, text, now = Date.now()) => Number(q.enqueue.run(key, String(chatId), text, now).changes) > 0,
    pending: () => q.pending.all(),
    markSent: (key, now = Date.now()) => { q.sent.run(now, key); },
    outbox: () => q.all.all(),
    // Collegamenti. upsertLink sostituisce un eventuale collegamento esistente dello stesso tag.
    getLink: (tag) => q.link.get(tag),
    linksOf: (tid) => q.linksOf.all(String(tid)),
    allLinks: () => q.allLinks.all(),
    upsertLink: (tag, tid, method, now, clanTag, gameRole) => { q.upLink.run(tag, String(tid), method, now, clanTag || null, gameRole || null); },
    setLinkState: (tag, clanTag, gameRole, leftAt) => { q.setLinkState.run(clanTag || null, gameRole || null, leftAt === undefined ? null : leftAt, tag); },
    removeLink: (tag) => Number(q.delLink.run(tag).changes) > 0,
    removeLinksOf: (tid) => Number(q.delLinksOf.run(String(tid)).changes), // /scollega: cancella tutto, anche i clan seguiti
    removeFollowsOf: (tid) => Number(q.delFollowsOf.run(String(tid)).changes),
    // Approvazioni
    addApproval: (tid, tag, clanTag, now) => Number(q.addApproval.run(String(tid), tag, clanTag, now).lastInsertRowid),
    getApproval: (id) => q.approval.get(id),
    pendingApproval: (tid, tag) => q.pendingApproval.get(String(tid), tag),
    decideApproval: (id, status, by, now) => Number(q.decide.run(status, String(by), now, id).changes) > 0,
    purgeApprovals: (now) => { q.purgeApprovals.run(now - 7 * 86400000, now - 86400000); },
    // Capi assegnati dall'amministratore
    getLeader: (clanTag) => q.leader.get(clanTag),
    leaders: () => q.leaders.all(),
    setLeader: (clanTag, playerTag, now = Date.now()) => { q.setLeader.run(clanTag, playerTag, now); },
    removeLeader: (clanTag) => Number(q.delLeader.run(clanTag).changes) > 0,
    // Clan segnati
    follows: (tid) => q.follows.all(String(tid)),
    addFollow: (tid, clanTag, now = Date.now()) => Number(q.addFollow.run(String(tid), clanTag, now).changes) > 0,
    removeFollow: (tid, clanTag) => Number(q.delFollow.run(String(tid), clanTag).changes) > 0,
    kvGet: (k) => { const r = q.kvGet.get(k); return r ? r.value : null; },
    kvSet: (k, v) => { q.kvSet.run(k, String(v)); },
    close: () => db.close()
  };
}

module.exports = { open };
