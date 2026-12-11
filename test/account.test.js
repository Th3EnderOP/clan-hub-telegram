const test = require('node:test');
const assert = require('node:assert/strict');
const dbm = require('../src/db');
const C = require('../src/commands');
const R = require('../src/roles');

const DAY = 86400000;
const T0 = 1_000_000_000_000;
const TOKEN = 'SEGRETISSIMO123';

// Mondo finto: un clan del gruppo (#CL8) con un capo, un co-capo e due membri, più un clan fuori dal gruppo (#CL9)
function world() {
  const players = {
    '#LQ0': { tag: '#LQ0', name: 'Capo', role: 'leader', townHallLevel: 16, clan: { tag: '#CL8', name: 'Fenice' } },
    '#CQ2': { tag: '#CQ2', name: 'Cocapo', role: 'coLeader', townHallLevel: 15, clan: { tag: '#CL8', name: 'Fenice' } },
    '#PY8': { tag: '#PY8', name: 'Membro1', role: 'member', townHallLevel: 14, clan: { tag: '#CL8', name: 'Fenice' } },
    '#PY9': { tag: '#PY9', name: 'Membro2', role: 'admin', townHallLevel: 13, clan: { tag: '#CL8', name: 'Fenice' } },
    '#UU0': { tag: '#UU0', name: 'Esterno', role: 'member', townHallLevel: 12, clan: { tag: '#CL9', name: 'Altri' } }
  };
  const tokens = { '#LQ0': 'tk-ll1', '#CQ2': 'tk-cc1', '#PY8': TOKEN, '#PY9': 'tk-mm2', '#UU0': 'tk-out' };
  const w = { players, tokens, down: false, apiCalls: 0 };
  w.coc = {
    getPlayer: async (t) => { if (w.down) throw new Error('giù'); return players[t] || null; },
    verifyToken: async (t, tok) => { if (w.down) throw new Error('giù'); return tokens[t] === tok; },
    getClan: async (t) => {
      w.apiCalls++;
      if (w.down) throw new Error('giù');
      if (t === '#PPP') return null;
      return { tag: t, name: t === '#CL8' ? 'Fenice' : 'Clan ' + t, clanLevel: 10, members: 3, memberList: Object.values(players).filter((p) => p.clan && p.clan.tag === t).map((p) => ({ tag: p.tag, name: p.name, role: p.role, trophies: 4000, clanRank: 1 })) };
    },
    getCurrentWar: async () => ({ state: 'notInWar' })
  };
  return w;
}

function setup() {
  const db = dbm.open(':memory:');
  db.setGroup('-100', '#CL8');
  const w = world();
  const ctx = { db, coc: w.coc, botUsername: 'ClanBot', cache: new Map(), cooldown: new Map(), fails: new Map(), now: T0, roleOpts: { adminIds: ['999'] } };
  let mid = 1;
  const say = (from, text, at, chatType = 'private') => {
    if (at) ctx.now = at;
    const chat = chatType === 'private' ? { id: from, type: 'private' } : { id: -100, type: 'supergroup' };
    return C.handle({ message: { message_id: mid++, chat, from: { id: from, is_bot: false }, text } }, ctx);
  };
  const press = (from, data, at) => {
    if (at) ctx.now = at;
    return C.handle({ callback_query: { id: 'cb' + mid++, from: { id: from, is_bot: false }, data, message: { chat: { id: from }, message_id: 50 } } }, ctx);
  };
  const dump = () => JSON.stringify(['links', 'approvals', 'leaders', 'follows', 'kv', 'groups', 'outbox'].map((t) => db.raw.prepare('SELECT * FROM ' + t).all()));
  return { db, w, ctx, say, press, dump };
}
const sent = (r) => (r && r.effects ? r.effects.filter((e) => e.type === 'send') : []);
const has = (r, type) => (r && r.effects ? r.effects.some((e) => e.type === type) : false);

/* ---------- token ---------- */
test('token giusto: collegato, messaggio cancellato, token mai salvato', async () => {
  const s = setup();
  const r = await s.say(1, '/account #py8 ' + TOKEN);
  assert.match(r.text, /verificato col token/);
  assert.ok(has(r, 'delete'));
  const link = s.db.getLink('#PY8');
  assert.equal(link.telegram_id, '1'); assert.equal(link.method, 'token'); assert.equal(link.clan_tag, '#CL8');
  assert.ok(!s.dump().includes(TOKEN), 'il token non deve comparire in nessuna tabella');
  assert.ok(!JSON.stringify(r).includes(TOKEN), 'e nemmeno nella risposta');
  assert.equal(R.levelOf(s.db, 1, T0, s.ctx.roleOpts).level, 'membro');
});

test('token sbagliato: rifiutato, cancellato lo stesso, e dopo 5 errori si blocca', async () => {
  const s = setup();
  for (let i = 0; i < 5; i++) {
    const r = await s.say(1, '/account #PY8 sbagliato' + i, T0 + i * 1000);
    assert.match(r.text, /Token non valido/); assert.ok(has(r, 'delete'));
  }
  const blocked = await s.say(1, '/account #PY8 ' + TOKEN, T0 + 6000);
  assert.match(blocked.text, /Troppi tentativi/); assert.ok(has(blocked, 'delete'));
  assert.equal(s.db.getLink('#PY8'), undefined);
  const later = await s.say(1, '/account #PY8 ' + TOKEN, T0 + 16 * 60000);
  assert.match(later.text, /verificato/);
});

test('/account con il token in un gruppo: rifiutato e messaggio cancellato', async () => {
  const s = setup();
  const r = await s.say(1, '/account #PY8 ' + TOKEN, T0, 'group');
  assert.match(r.text, /solo in privato/); assert.ok(has(r, 'delete'));
  assert.equal(s.db.getLink('#PY8'), undefined);
});

test('due /account ravvicinati: nessun limite di tempo, così il token non resta mai in chat', async () => {
  const s = setup();
  const a = await s.say(1, '/account #PY8 errato', T0);
  const b = await s.say(1, '/account #PY8 errato2', T0 + 100);
  assert.ok(has(a, 'delete')); assert.ok(has(b, 'delete'));
});

test('Supercell giù durante la verifica: messaggio gentile, niente collegamento', async () => {
  const s = setup(); s.w.down = true;
  const r = await s.say(1, '/account #PY8 ' + TOKEN);
  assert.match(r.text, /non risponde/); assert.equal(s.db.getLink('#PY8'), undefined);
});

test('il token sposta un collegamento da un altro utente, che viene avvisato', async () => {
  const s = setup();
  s.db.upsertLink('#PY8', '5', 'approval', T0, '#CL8', 'member');
  const r = await s.say(1, '/account #PY8 ' + TOKEN);
  assert.equal(s.db.getLink('#PY8').telegram_id, '1');
  assert.equal(sent(r)[0].chatId, '5');
});

test('massimo 5 account per persona', async () => {
  const s = setup();
  for (let i = 0; i < 5; i++) s.db.upsertLink('#X' + i, '1', 'token', T0, '#CL8', 'member');
  assert.match((await s.say(1, '/account #PY8 ' + TOKEN)).text, /al massimo 5/);
});

/* ---------- approvazione del capo ---------- */
async function withCapo(s) {
  s.db.setLeader('#CL8', '#LQ0', T0);
  await s.say(10, '/account #LQ0 tk-ll1');      // il capo si collega col token
  await s.say(11, '/account #CQ2 tk-cc1');      // il co-capo anche
}

test('approvazione: la richiesta arriva a capo e co-capo, con un tocco il membro è collegato', async () => {
  const s = setup(); await withCapo(s);
  const r = await s.say(1, '/account #PY8', T0 + 1000);
  assert.match(r.text, /Richiesta inviata/);
  const to = sent(r);
  assert.deepEqual(to.map((e) => e.chatId).sort(), ['10', '11', '999']); // capo, co-capo e amministratore
  assert.match(to[0].markup.inline_keyboard[0][0].callback_data, /^ap:\d+:y$/);
  const id = s.db.pendingApproval(1, '#PY8').id;
  const ok = await s.press(10, 'ap:' + id + ':y', T0 + 2000);
  const link = s.db.getLink('#PY8');
  assert.equal(link.method, 'approval'); assert.equal(link.telegram_id, '1');
  assert.equal(sent(ok)[0].chatId, '1');
  assert.equal(R.levelOf(s.db, 1, T0 + 2000, s.ctx.roleOpts).level, 'membro');
  // il secondo capo che tocca dopo trova la richiesta già gestita
  const again = await s.press(11, 'ap:' + id + ':y', T0 + 3000);
  assert.match(again.effects.find((e) => e.type === 'answer').text, /già stata gestita/);
});

test('rifiuto: nessun collegamento, il richiedente viene avvisato', async () => {
  const s = setup(); await withCapo(s);
  await s.say(1, '/account #PY8', T0 + 1000);
  const id = s.db.pendingApproval(1, '#PY8').id;
  const r = await s.press(11, 'ap:' + id + ':n', T0 + 2000);
  assert.equal(s.db.getLink('#PY8'), undefined);
  assert.match(sent(r)[0].text, /non è stata approvata/);
});

test('chi non può approvare: sconosciuto, semplice membro, il richiedente stesso, capo di un altro clan', async () => {
  const s = setup(); await withCapo(s);
  await s.say(20, '/account #PY9 tk-mm2');       // un membro verificato dello stesso clan
  s.db.upsertLink('#UU0', '30', 'token', T0, '#CL9', 'leader'); // "capo" di un clan fuori dal gruppo
  await s.say(1, '/account #PY8', T0 + 1000);
  const id = s.db.pendingApproval(1, '#PY8').id;
  for (const who of [77, 20, 1, 30]) {
    const r = await s.press(who, 'ap:' + id + ':y', T0 + 2000);
    assert.ok(r.effects.find((e) => e.type === 'answer').alert);
    assert.equal(s.db.getLink('#PY8'), undefined, 'utente ' + who + ' non deve poter approvare');
  }
});

test('un collegamento per approvazione non dà mai poteri da capo o co-capo', async () => {
  const s = setup();
  s.db.upsertLink('#CQ2', '40', 'approval', T0, '#CL8', 'coLeader'); // per esempio promosso dopo il collegamento
  assert.equal(R.levelOf(s.db, 40, T0, s.ctx.roleOpts).level, 'membro');
  assert.equal(R.canApprove(s.db, 40, '#CL8', T0, s.ctx.roleOpts), false);
});

test('capi e co-capi senza token: rifiutati', async () => {
  const s = setup(); s.db.setLeader('#CL8', '#LQ0', T0);
  assert.match((await s.say(1, '/account #CQ2', T0 + 1000)).text, /devono collegarsi con il token/);
  assert.match((await s.say(1, '/account #LQ0', T0 + 2000)).text, /devono collegarsi con il token/);
});

test('nessun capo collegato: la richiesta non parte', async () => {
  const s = setup(); s.ctx.roleOpts.adminIds = [];
  const r = await s.say(1, '/account #PY8');
  assert.match(r.text, /Nessun capo o co-capo/); assert.equal(sent(r).length, 0);
  assert.equal(s.db.pendingApproval(1, '#PY8'), undefined);
});

test('approvazione: giocatore di un clan fuori dal gruppo, già collegato, richiesta doppia', async () => {
  const s = setup(); await withCapo(s);
  assert.match((await s.say(1, '/account #UU0')).text, /non è in uno dei clan/);
  s.db.upsertLink('#PY9', '60', 'token', T0, '#CL8', 'admin');
  assert.match((await s.say(1, '/account #PY9', T0 + 1000)).text, /già collegato a un altro/);
  await s.say(1, '/account #PY8', T0 + 2000);
  assert.match((await s.say(1, '/account #PY8', T0 + 3000)).text, /già una richiesta/);
});

test('conferma dopo che il giocatore ha lasciato il clan: richiesta non più valida', async () => {
  const s = setup(); await withCapo(s);
  await s.say(1, '/account #PY8', T0 + 1000);
  const id = s.db.pendingApproval(1, '#PY8').id;
  s.w.players['#PY8'].clan = { tag: '#CL9', name: 'Altri' };
  const r = await s.press(10, 'ap:' + id + ':y', T0 + 2000);
  assert.match(r.effects.find((e) => e.type === 'answer').text, /non più valida/);
  assert.equal(s.db.getLink('#PY8'), undefined);
});

/* ---------- ruoli ---------- */
test('livelli: base, membro, co-capo, capo, amministratore', async () => {
  const s = setup(); await withCapo(s);
  const lv = (id) => R.levelOf(s.db, id, T0, s.ctx.roleOpts).level;
  assert.equal(lv(10), 'capo');
  assert.equal(lv(11), 'cocapo');
  await s.say(1, '/account #PY8 ' + TOKEN);
  assert.equal(lv(1), 'membro');
  assert.equal(lv(555), 'base');
  assert.equal(lv(999), 'admin');
  await s.say(2, '/account #UU0 tk-out');
  assert.equal(lv(2), 'base'); // collegato, ma il suo clan non è tra quelli dei gruppi
});

test('il capo del gioco conta come co-capo, e si diventa capo solo se assegnati', async () => {
  const s = setup();
  await s.say(10, '/account #LQ0 tk-ll1');
  assert.equal(R.levelOf(s.db, 10, T0, s.ctx.roleOpts).level, 'cocapo');
  s.db.setLeader('#CL8', '#LQ0', T0);
  assert.equal(R.levelOf(s.db, 10, T0, s.ctx.roleOpts).level, 'capo');
});

/* ---------- scadenza dopo l'uscita dal clan ---------- */
test('uscita dal clan: autorizzazioni per 3 giorni, poi livello base', async () => {
  const s = setup();
  await s.say(1, '/account #PY8 ' + TOKEN);
  const lv = (at) => R.levelOf(s.db, 1, at, s.ctx.roleOpts).level;
  await R.refreshLinks({ db: s.db, coc: s.w.coc, now: T0 + 1000 });
  assert.equal(s.db.getLink('#PY8').left_at, null);
  s.w.players['#PY8'].clan = { tag: '#CL9', name: 'Altri' };
  await R.refreshLinks({ db: s.db, coc: s.w.coc, now: T0 + DAY });
  assert.equal(s.db.getLink('#PY8').left_at, T0 + DAY);
  assert.equal(lv(T0 + 3 * DAY), 'membro');           // dopo 2 giorni: ancora valido
  assert.equal(lv(T0 + 4 * DAY), 'membro');           // esattamente 3 giorni: ancora valido
  assert.equal(lv(T0 + 4 * DAY + 1000), 'base');      // oltre i 3 giorni: scaduto
  // un secondo controllo non sposta la data di uscita
  await R.refreshLinks({ db: s.db, coc: s.w.coc, now: T0 + 2 * DAY });
  assert.equal(s.db.getLink('#PY8').left_at, T0 + DAY);
  // se rientra, tutto torna com'era
  s.w.players['#PY8'].clan = { tag: '#CL8', name: 'Fenice' };
  await R.refreshLinks({ db: s.db, coc: s.w.coc, now: T0 + 6 * DAY });
  assert.equal(lv(T0 + 6 * DAY), 'membro');
});

test('un errore dell\'API non fa "uscire" nessuno', async () => {
  const s = setup();
  await s.say(1, '/account #PY8 ' + TOKEN);
  s.w.down = true;
  const r = await R.refreshLinks({ db: s.db, coc: s.w.coc, now: T0 + DAY });
  assert.equal(r.skipped, true);
  assert.equal(s.db.getLink('#PY8').left_at, null);
});

test('la perdita del ruolo di co-capo nel gioco si vede al controllo successivo', async () => {
  const s = setup();
  await s.say(11, '/account #CQ2 tk-cc1');
  assert.equal(R.levelOf(s.db, 11, T0, s.ctx.roleOpts).level, 'cocapo');
  s.w.players['#CQ2'].role = 'member';
  await R.refreshLinks({ db: s.db, coc: s.w.coc, now: T0 + 1000 });
  assert.equal(R.levelOf(s.db, 11, T0 + 1000, s.ctx.roleOpts).level, 'membro');
});

/* ---------- /io, /scollega ---------- */
test('/io e /scollega', async () => {
  const s = setup();
  assert.match((await s.say(1, '/io')).text, /Base/);
  await s.say(1, '/account #PY8 ' + TOKEN, T0 + 10000);
  const io = await s.say(1, '/io', T0 + 20000);
  assert.match(io.text, /Membro/); assert.match(io.text, /#PY8/);
  assert.match((await s.say(2, '/scollega #PY8', T0 + 30000)).text, /Non hai collegato/); // non è suo
  assert.match((await s.say(1, '/scollega', T0 + 40000)).text, /ho cancellato 1/);
  assert.equal(s.db.getLink('#PY8'), undefined);
  assert.match((await s.say(1, '/io', T0 + 50000)).text, /Base/);
});

test('/io e /scollega non funzionano in un gruppo', async () => {
  const s = setup();
  assert.match((await s.say(1, '/io', T0, 'group')).text, /solo in privato/);
  assert.match((await s.say(1, '/scollega', T0, 'group')).text, /solo in privato/);
});

/* ---------- clan seguiti e vista base ---------- */
test('clan seguiti: aggiungi, doppione, sconosciuto, elenco, rimuovi', async () => {
  const s = setup();
  assert.match((await s.say(1, '/segui #CL9')).text, /Ora segui/);
  assert.match((await s.say(1, '/segui #CL9', T0 + 10000)).text, /già/);
  assert.match((await s.say(1, '/segui #PPP', T0 + 20000)).text, /Non trovo/);
  assert.match((await s.say(1, '/segui boh', T0 + 30000)).text, /Scrivi il tag/);
  assert.match((await s.say(1, '/seguiti', T0 + 40000)).text, /Clan #CL9/);
  assert.match((await s.say(1, '/non_seguire #CL9', T0 + 50000)).text, /Non segui più/);
  assert.match((await s.say(1, '/seguiti', T0 + 60000)).text, /Non segui nessun clan/);
});

test('clan seguiti: massimo 10', async () => {
  const s = setup();
  for (let i = 0; i < 10; i++) s.db.addFollow(1, '#F' + i, T0);
  assert.match((await s.say(1, '/segui #CL9')).text, /al massimo 10/);
});

test('/clan #TAG e /membri funzionano per qualsiasi clan, anche in privato', async () => {
  const s = setup();
  assert.match((await s.say(1, '/clan #CL9')).text, /Clan #CL9/);
  assert.match((await s.say(1, '/membri #CL8', T0 + 10000)).text, /Capo · Capo|Capo · /);
  assert.match((await s.say(1, '/clan #PPP', T0 + 20000)).text, /Non trovo/);
  assert.match((await s.say(1, '/clan zzz', T0 + 30000)).text, /non sembra valido/);
  assert.match((await s.say(1, '/membri', T0 + 40000, 'group')).text, /Membri · Fenice/); // senza tag: clan del gruppo
});
