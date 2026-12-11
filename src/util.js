// Piccole funzioni condivise.
const { normTag } = require('./config');

// Un tag del gioco: cancelletto e 3-12 caratteri tra quelli che il gioco usa
const TAG_RE = /^#[0289PYLQGRJCUV]{3,12}$/;

// Primo argomento di un comando come tag, oppure null se non è valido
function tagArg(arg) {
  const first = String(arg || '').trim().split(/\s+/)[0];
  if (!first) return null;
  const tag = normTag(first);
  return TAG_RE.test(tag) ? tag : null;
}

const num = (n) => Number(n || 0).toLocaleString('it-IT');
const ROLE = { leader: 'Capo', coLeader: 'Co-capo', admin: 'Anziano', member: 'Membro' };

module.exports = { TAG_RE, tagArg, num, ROLE };
