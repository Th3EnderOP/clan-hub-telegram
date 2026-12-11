// Controllore guerra: a ogni giro legge la guerra di ogni clan collegato, mette in coda un solo avviso
// per evento ("guerra iniziata" ai combattimenti, "guerra finita" col risultato) e spedisce la coda,
// tranne di notte (23-8 ora italiana): i messaggi restano in coda e partono al mattino.
const { cfg } = require('./config');
const { parseTime } = require('./coc');
const { esc } = require('./telegram');

const HOUR = 3600000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Ora (0-23) nel fuso indicato
function hourIn(ms, timeZone) {
  const h = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone }).format(new Date(ms));
  return Number(h) % 24;
}

// Vero se siamo nella fascia senza messaggi. from == to vuol dire "mai silenzio".
function isQuiet(ms, from = cfg.quietFrom, to = cfg.quietTo, timeZone = cfg.timeZone) {
  if (from === to) return false;
  const h = hourIn(ms, timeZone);
  return from < to ? h >= from && h < to : h >= from || h < to;
}

function clock(ms, timeZone = cfg.timeZone) {
  return new Intl.DateTimeFormat('it-IT', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(ms));
}

const pct = (n) => (Math.round(Number(n || 0) * 10) / 10).toString().replace('.', ',') + '%';

// Esito dal punto di vista del nostro clan: stelle, poi percentuale di distruzione
function outcome(w) {
  const a = w.clan || {}, b = w.opponent || {};
  if ((a.stars || 0) !== (b.stars || 0)) return (a.stars || 0) > (b.stars || 0) ? 'win' : 'lose';
  const pa = Number(a.destructionPercentage || 0), pb = Number(b.destructionPercentage || 0);
  if (pa !== pb) return pa > pb ? 'win' : 'lose';
  return 'tie';
}

function startText(w) {
  const end = parseTime(w.endTime);
  return '⚔️ <b>La guerra è iniziata!</b>\n' +
    esc(w.clan && w.clan.name) + ' contro <b>' + esc(w.opponent && w.opponent.name) + '</b>\n' +
    w.teamSize + ' contro ' + w.teamSize + (end ? ' · finisce ' + clock(end) : '');
}

function endText(w) {
  const o = outcome(w);
  const title = o === 'win' ? '🏆 <b>Vittoria!</b>' : o === 'lose' ? '🏁 <b>Guerra persa</b>' : '🤝 <b>Pareggio</b>';
  return title + '\n' +
    esc(w.clan && w.clan.name) + ' ' + (w.clan.stars || 0) + '★ (' + pct(w.clan.destructionPercentage) + ')\n' +
    esc(w.opponent && w.opponent.name) + ' ' + (w.opponent.stars || 0) + '★ (' + pct(w.opponent.destructionPercentage) + ')';
}

// Mette in coda gli avvisi dovuti per la guerra di un clan. Restituisce quanti ne ha creati.
function queueWar(db, group, war, now, opts = {}) {
  const maxAge = (opts.maxAgeHours !== undefined ? opts.maxAgeHours : cfg.maxAgeHours) * HOUR;
  if (!war || !['inWar', 'warEnded'].includes(war.state) || !war.opponent || !war.clan) return 0;
  const id = group.clan_tag + '|' + war.preparationStartTime;
  let n = 0;
  if (war.state === 'inWar' && group.notify_start) {
    const start = parseTime(war.startTime);
    // Se l'orario di inizio non è leggibile, meglio non mandare nulla che mandare un avviso vecchio
    if (start && now - start <= maxAge && db.enqueue('war|' + id + '|start|' + group.chat_id, group.chat_id, startText(war), now)) n++;
  }
  if (war.state === 'warEnded' && group.notify_end) {
    const end = parseTime(war.endTime);
    if (end && now - end <= maxAge && db.enqueue('war|' + id + '|end|' + group.chat_id, group.chat_id, endText(war), now)) n++;
  }
  return n;
}

// Spedisce i messaggi in coda (se non è notte). Ritorna quanti ne ha inviati.
async function flush(db, tg, now, opts = {}) {
  if (isQuiet(now, opts.quietFrom, opts.quietTo, opts.timeZone)) return 0;
  const pause = opts.pauseMs !== undefined ? opts.pauseMs : 1100; // Telegram: circa 1 messaggio al secondo per gruppo
  let sent = 0;
  for (const m of db.pending()) {
    try {
      await tg.sendMessage(m.chat_id, m.text);
      db.markSent(m.key, Date.now());
      sent++;
    } catch (e) {
      console.error('[bot] invio fallito (' + m.key + '): ' + e.message);
      if (e.status === 429) break;                          // troppe richieste: si riprova al prossimo giro
      if (e.status === 400 || e.status === 403) db.markSent(m.key, 0); // gruppo non valido o bot tolto: inutile riprovare
      continue;
    }
    if (pause) await sleep(pause);
  }
  return sent;
}

// Un giro completo: legge le guerre, mette in coda, spedisce
async function runOnce({ db, coc, tg, now = Date.now(), opts = {} }) {
  const groups = db.groups();
  const wars = new Map();
  let queued = 0;
  for (const g of groups) {
    if (!wars.has(g.clan_tag)) {
      try { wars.set(g.clan_tag, await coc.getCurrentWar(g.clan_tag)); }
      catch (e) { console.error('[bot] guerra non letta per ' + g.clan_tag + ': ' + e.message); wars.set(g.clan_tag, null); }
    }
    queued += queueWar(db, g, wars.get(g.clan_tag), now, opts);
  }
  const sent = await flush(db, tg, now, opts);
  return { groups: groups.length, queued, sent };
}

module.exports = { runOnce, queueWar, flush, isQuiet, outcome, startText, endText };
