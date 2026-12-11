const test = require('node:test');
const assert = require('node:assert/strict');
const dbm = require('../src/db');
const W = require('../src/war');

const T = (iso) => Date.parse(iso);
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '.000Z');
// Ora italiana d'inverno = UTC+1: 12:00 UTC sono le 13 a Roma, 22:30 UTC sono le 23:30
const NOON = T('2026-12-11T12:00:00Z');
const NIGHT = T('2026-12-11T22:30:00Z');

function war(state, now, extra = {}) {
  return Object.assign({
    state, teamSize: 15, preparationStartTime: stamp(now - 26 * 3600000),
    startTime: stamp(now - 3 * 60000), endTime: stamp(now + 23 * 3600000),
    clan: { tag: '#A', name: 'Fenice <Nera>', stars: 30, destructionPercentage: 90.25 },
    opponent: { tag: '#B', name: 'Rivali', stars: 25, destructionPercentage: 80 }
  }, extra);
}
function setup(w) {
  const db = dbm.open(':memory:');
  db.setGroup('-100', '#A');
  const sent = [];
  const tg = { sendMessage: async (chat, text) => { sent.push({ chat, text }); } };
  const coc = { getCurrentWar: async () => w.current };
  return { db, sent, tg, coc, w };
}
const opts = { pauseMs: 0 };

test('fascia notturna 23-8 ora italiana', () => {
  assert.equal(W.isQuiet(T('2026-12-11T22:00:00Z')), true);   // 23:00
  assert.equal(W.isQuiet(T('2026-12-11T21:59:00Z')), false);  // 22:59
  assert.equal(W.isQuiet(T('2026-12-11T06:59:00Z')), true);   // 07:59
  assert.equal(W.isQuiet(T('2026-12-11T07:00:00Z')), false);  // 08:00
  assert.equal(W.isQuiet(NOON, 5, 5), false);                 // from == to: mai silenzio
});

test('guerra iniziata: un solo messaggio anche con più giri', async () => {
  const s = setup({ current: war('inWar', NOON) });
  await W.runOnce({ db: s.db, coc: s.coc, tg: s.tg, now: NOON, opts });
  await W.runOnce({ db: s.db, coc: s.coc, tg: s.tg, now: NOON + 180000, opts });
  assert.equal(s.sent.length, 1);
  assert.match(s.sent[0].text, /guerra è iniziata/);
  assert.match(s.sent[0].text, /Fenice &lt;Nera&gt;/); // caratteri speciali protetti
});

test('la preparazione non manda nulla', async () => {
  const s = setup({ current: war('preparation', NOON) });
  const r = await W.runOnce({ db: s.db, coc: s.coc, tg: s.tg, now: NOON, opts });
  assert.equal(r.queued, 0);
  assert.equal(s.sent.length, 0);
});

test('guerra finita: esito e punteggio', async () => {
  const s = setup({ current: war('warEnded', NOON, { endTime: stamp(NOON - 60000) }) });
  await W.runOnce({ db: s.db, coc: s.coc, tg: s.tg, now: NOON, opts });
  assert.equal(s.sent.length, 1);
  assert.match(s.sent[0].text, /Vittoria/);
  assert.match(s.sent[0].text, /30★ \(90,3%\)/);
});

test('esito: sconfitta, pareggio e spareggio a percentuale', () => {
  const mk = (a, pa, b, pb) => ({ clan: { stars: a, destructionPercentage: pa }, opponent: { stars: b, destructionPercentage: pb } });
  assert.equal(W.outcome(mk(10, 50, 20, 50)), 'lose');
  assert.equal(W.outcome(mk(20, 90, 20, 80)), 'win');
  assert.equal(W.outcome(mk(20, 80, 20, 90)), 'lose');
  assert.equal(W.outcome(mk(20, 80, 20, 80)), 'tie');
});

test('una guerra vecchia non genera avvisi al primo avvio', async () => {
  const s = setup({ current: war('warEnded', NOON, { endTime: stamp(NOON - 10 * 3600000) }) });
  const r = await W.runOnce({ db: s.db, coc: s.coc, tg: s.tg, now: NOON, opts });
  assert.equal(r.queued, 0);
});

test('di notte i messaggi restano in coda e partono al mattino', async () => {
  const s = setup({ current: war('inWar', NIGHT) });
  const r1 = await W.runOnce({ db: s.db, coc: s.coc, tg: s.tg, now: NIGHT, opts });
  assert.equal(r1.queued, 1); assert.equal(r1.sent, 0);
  assert.equal(s.db.pending().length, 1);
  // Mattino dopo, 08:05 a Roma: la guerra è ancora recente per la coda perché il messaggio c'è già
  const morning = T('2026-12-12T07:05:00Z');
  const r2 = await W.runOnce({ db: s.db, coc: s.coc, tg: s.tg, now: morning, opts });
  assert.equal(r2.sent, 1);
  assert.equal(s.db.pending().length, 0);
});

test('interruttori: notifica spenta, nessun messaggio', async () => {
  const s = setup({ current: war('inWar', NOON) });
  s.db.setNotify('-100', 'start', false);
  const r = await W.runOnce({ db: s.db, coc: s.coc, tg: s.tg, now: NOON, opts });
  assert.equal(r.queued, 0);
});

test('guerra privata o errore dell\'API: nessun messaggio e nessun crash', async () => {
  const s = setup({ current: { state: 'private' } });
  assert.equal((await W.runOnce({ db: s.db, coc: s.coc, tg: s.tg, now: NOON, opts })).queued, 0);
  const bad = { getCurrentWar: async () => { throw new Error('rete'); } };
  assert.equal((await W.runOnce({ db: s.db, coc: bad, tg: s.tg, now: NOON, opts })).queued, 0);
});

test('invio fallito: resta in coda; errore definitivo: scartato', async () => {
  const s = setup({ current: war('inWar', NOON) });
  const flaky = { sendMessage: async () => { const e = new Error('giù'); e.status = 502; throw e; } };
  await W.runOnce({ db: s.db, coc: s.coc, tg: flaky, now: NOON, opts });
  assert.equal(s.db.pending().length, 1);
  const kicked = { sendMessage: async () => { const e = new Error('bot tolto'); e.status = 403; throw e; } };
  await W.runOnce({ db: s.db, coc: s.coc, tg: kicked, now: NOON, opts });
  assert.equal(s.db.pending().length, 0);
  assert.equal(s.db.outbox()[0].sent_at, 0);
});

test('due gruppi sullo stesso clan: un messaggio per gruppo, una sola lettura', async () => {
  const s = setup({ current: war('inWar', NOON) });
  s.db.setGroup('-200', '#A');
  let calls = 0;
  const coc = { getCurrentWar: async () => { calls++; return s.w.current; } };
  await W.runOnce({ db: s.db, coc, tg: s.tg, now: NOON, opts });
  assert.equal(s.sent.length, 2);
  assert.equal(calls, 1);
});
