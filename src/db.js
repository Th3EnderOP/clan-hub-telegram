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
    kvGet: (k) => { const r = q.kvGet.get(k); return r ? r.value : null; },
    kvSet: (k, v) => { q.kvSet.run(k, String(v)); },
    close: () => db.close()
  };
}

module.exports = { open };
