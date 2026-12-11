// Impostazioni del bot. Le chiavi stanno solo nelle variabili d'ambiente (o nel file .env, mai nel repo).
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

// Legge .env se c'è, senza librerie esterne. Le variabili già presenti vincono.
function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadEnvFile(path.join(root, '.env'));

const env = process.env;
const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

const cfg = {
  root,
  botToken: env.TELEGRAM_BOT_TOKEN || '',
  cocApiKey: env.COC_API_KEY || '',
  cocApiBase: env.COC_API_BASE || 'https://api.clashofclans.com/v1',
  pollMinutes: num(env.POLL_MINUTES, 3),
  quietFrom: num(env.QUIET_FROM, 23),
  quietTo: num(env.QUIET_TO, 8),
  timeZone: env.TZ_BOT || 'Europe/Rome',
  // Una guerra già finita (o iniziata) da più di tante ore non genera messaggi: evita avvisi vecchi al primo avvio
  maxAgeHours: num(env.MAX_AGE_HOURS, 6),
  dataDir: path.resolve(root, env.DATA_DIR || './data'),
  // Amministratori del bot: identificativi numerici di Telegram, separati da virgola (non i nomi)
  adminIds: (env.ADMIN_TELEGRAM_IDS || '').split(',').map((x) => x.trim()).filter(Boolean),
  // Dopo l'uscita dal clan le autorizzazioni di quel clan durano ancora tanti giorni
  graceDays: num(env.GRACE_DAYS, 3),
  // Ogni quanti minuti controllare chi è ancora nel clan
  linkMinutes: num(env.LINK_MINUTES, 30)
};

// Tag nel formato del gioco: maiuscolo, "O" al posto dello zero, con il cancelletto
function normTag(t) {
  t = String(t || '').trim().toUpperCase().replace(/O/g, '0');
  return t.startsWith('#') ? t : '#' + t;
}

module.exports = { cfg, normTag };
