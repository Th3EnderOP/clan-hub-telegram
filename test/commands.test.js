const test = require('node:test');
const assert = require('node:assert/strict');
const dbm = require('../src/db');
const C = require('../src/commands');
const { fakeCoc } = require('../src/prova');

function setup(extra = {}) {
  const db = dbm.open(':memory:');
  db.setGroup('-1', '#CLANPROVA');
  const calls = [];
  const coc = {
    getClan: async (t) => { calls.push('clan'); return fakeCoc.getClan(t); },
    getPlayer: async (t) => { calls.push('player'); return t === '#2QQ' ? null : fakeCoc.getPlayer(t); },
    getCurrentWar: async (t) => { calls.push('war'); return fakeCoc.getCurrentWar(t); },
    ...extra
  };
  const ctx = { db, coc, botUsername: 'ClanBot', cache: new Map(), cooldown: new Map(), now: 1_000_000 };
  const say = (text, chat = { id: -1, type: 'supergroup' }, at) =>
    C.handle({ message: { message_id: 7, chat, from: { is_bot: false }, text } }, Object.assign(ctx, at ? { now: at } : {}));
  return { db, calls, ctx, say };
}

test('parseCommand: nome del bot e argomenti', () => {
  assert.deepEqual(C.parseCommand('/clan', 'ClanBot'), { name: 'clan', arg: '' });
  assert.deepEqual(C.parseCommand('/player@clanbot #2PP', 'ClanBot'), { name: 'player', arg: '#2PP' });
  assert.equal(C.parseCommand('/clan@AltroBot', 'ClanBot'), null);
  assert.equal(C.parseCommand('ciao a tutti', 'ClanBot'), null);
});

test('i messaggi normali non ricevono risposta e non toccano l\'API', async () => {
  const s = setup();
  assert.equal(await s.say('ciao ragazzi, guerra stasera?'), null);
  assert.equal(await s.say('/comandoinventato'), null);
  assert.equal(s.calls.length, 0);
});

test('/clan, /guerra e /donazioni usano il clan del gruppo', async () => {
  const s = setup();
  const clan = await s.say('/clan');
  assert.match(clan.text, /Clan di prova/); assert.match(clan.text, /64 vinte/);
  assert.equal(clan.replyTo, 7);
  assert.match((await s.say('/guerra')).text, /Guerra in corso/);
  const don = await s.say('/donazioni');
  assert.match(don.text, /1\. Alfa – 900/);
  assert.ok(don.text.split('\n').filter((l) => /^\d+\. /.test(l)).length <= 10);
});

test('gruppo non collegato e chat privata', async () => {
  const s = setup();
  assert.match((await s.say('/clan', { id: -99, type: 'group' })).text, /non è ancora collegato/);
  assert.match((await s.say('/guerra', { id: 55, type: 'private' })).text, /funziona nei gruppi/);
});

test('/player: tag valido, non valido e non trovato', async () => {
  const s = setup();
  assert.match((await s.say('/player #2pp')).text, /Giocatore di prova/);
  assert.match((await s.say('/player', undefined, 1_100_000)).text, /Scrivi il tag/);
  assert.match((await s.say('/player #XYZ!!', undefined, 2_000_000)).text, /Scrivi il tag/);
  assert.match((await s.say('/player #2QQ', undefined, 3_000_000)).text, /Non trovo/);
});

test('/player funziona anche in un gruppo non collegato', async () => {
  const s = setup();
  assert.match((await s.say('/player #2PP', { id: -99, type: 'group' })).text, /Giocatore di prova/);
});

test('limite di una risposta ogni 5 secondi per comando e gruppo', async () => {
  const s = setup();
  assert.ok(await s.say('/clan', undefined, 1_000_000));
  assert.equal(await s.say('/clan', undefined, 1_002_000), null);
  assert.ok(await s.say('/clan', undefined, 1_006_000));
  assert.ok(await s.say('/guerra', undefined, 1_006_100)); // altro comando: ammesso
});

test('la cache evita di richiamare Supercell entro un minuto', async () => {
  const s = setup();
  await s.say('/clan', undefined, 1_000_000);
  await s.say('/donazioni', undefined, 1_010_000);
  assert.equal(s.calls.filter((c) => c === 'clan').length, 1);
  await s.say('/clan', undefined, 1_100_000); // dopo più di un minuto
  assert.equal(s.calls.filter((c) => c === 'clan').length, 2);
});

test('errore di Supercell: risposta gentile senza dettagli interni', async () => {
  const s = setup({ getClan: async () => { throw new Error('API Supercell 503 segreto'); } });
  const r = await s.say('/clan');
  assert.match(r.text, /Riprova tra poco/);
  assert.doesNotMatch(r.text, /segreto|503/);
});

test('caratteri speciali nei nomi sono protetti', async () => {
  const s = setup({ getClan: async (tag) => ({ ...(await fakeCoc.getClan(tag)), name: 'A<b>&Co' }) });
  assert.match((await s.say('/clan')).text, /A&lt;b&gt;&amp;Co/);
});

test('/guerra: preparazione, nessuna guerra e registro privato', async () => {
  const soon = new Date(Date.now() + 3 * 3600000).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '.000Z');
  for (const [war, re] of [
    [{ state: 'preparation', teamSize: 10, startTime: soon, clan: { name: 'A' }, opponent: { name: 'B' } }, /Preparazione/],
    [{ state: 'notInWar' }, /Nessuna guerra/],
    [{ state: 'private' }, /privato/]
  ]) {
    const s = setup({ getCurrentWar: async () => war });
    assert.match((await s.say('/guerra', undefined, Date.now())).text, re);
  }
});
