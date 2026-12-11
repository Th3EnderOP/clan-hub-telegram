// Lettura dell'API ufficiale di Clash of Clans (solo lettura).
const { cfg } = require('./config');

class ApiError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

async function call(pathname, opts = {}) {
  const res = await fetch(cfg.cocApiBase + pathname, {
    method: opts.method || 'GET',
    headers: { Authorization: 'Bearer ' + cfg.cocApiKey, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new ApiError(res.status, 'API Supercell ' + res.status + ' su ' + pathname + ' ' + text.slice(0, 200));
  }
  return res.json();
}

// Guerra in corso del clan. Se il registro guerre è privato il gioco risponde 403: lo trattiamo come "nessuna guerra visibile".
async function getCurrentWar(clanTag) {
  try { return await call('/clans/' + encodeURIComponent(clanTag) + '/currentwar'); }
  catch (e) { if (e.status === 403 || e.status === 404) return { state: 'private' }; throw e; }
}

// Scheda del clan (con l'elenco dei membri). null se il clan non esiste.
async function getClan(clanTag) {
  try { return await call('/clans/' + encodeURIComponent(clanTag)); }
  catch (e) { if (e.status === 404) return null; throw e; }
}

// Profilo pubblico di un giocatore. null se non esiste.
async function getPlayer(playerTag) {
  try { return await call('/players/' + encodeURIComponent(playerTag)); }
  catch (e) { if (e.status === 404) return null; throw e; }
}

// Verifica che il giocatore possieda l'account, tramite il token API del gioco.
// Il token viene solo inoltrato a Supercell: non si salva e non compare mai nei messaggi di errore.
async function verifyToken(playerTag, token) {
  try {
    const r = await call('/players/' + encodeURIComponent(playerTag) + '/verifytoken', { method: 'POST', body: { token } });
    return r.status === 'ok';
  } catch (e) {
    if (e.status === 404) return false;
    const err = new Error('API Supercell ' + e.status + ' nella verifica del token'); // senza il testo originale della risposta
    err.status = e.status;
    throw err;
  }
}

// Formato data dell'API: 20261211T101500.000Z → millisecondi
function parseTime(t) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/.exec(t || '');
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
}

module.exports = { getCurrentWar, getClan, getPlayer, verifyToken, parseTime, ApiError };
