// Dati finti per provare il bot senza chiavi e senza chiamare Supercell (modalità --prova e comando "simula").
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '.000Z');

function fakeClan(tag) {
  const names = ['Alfa', 'Bruno', 'Carla', 'Dario', 'Elisa', 'Fabio', 'Gina', 'Hugo', 'Irene', 'Luca', 'Marta', 'Nico'];
  return {
    tag, name: 'Clan di prova', clanLevel: 12, members: names.length, clanPoints: 41250,
    warWins: 64, warLosses: 21, warTies: 3, warWinStreak: 4, warLeague: { name: 'Cristallo II' },
    memberList: names.map((name, i) => ({ name, tag: i === 0 ? '#2PP' : '#2P' + (i + 1) + 'Y', role: i === 0 ? 'leader' : i < 3 ? 'coLeader' : 'member', donations: 900 - i * 61, donationsReceived: 300 + i * 40, trophies: 5000 - i * 90 }))
  };
}

const fakeCoc = {
  getCurrentWar: async (tag) => ({
    state: 'inWar', teamSize: 15, attacksPerMember: 2,
    preparationStartTime: stamp(Date.now() - 25 * 3600000), startTime: stamp(Date.now() - 60000), endTime: stamp(Date.now() + 23 * 3600000),
    clan: { tag, name: 'Clan di prova', stars: 12, destructionPercentage: 71.4, attacks: 9 },
    opponent: { tag: '#PROVA', name: 'Avversari di prova', stars: 10, destructionPercentage: 66 }
  }),
  getClan: async (tag) => fakeClan(tag),
  // Nella prova il token giusto è la parola "prova"
  verifyToken: async (tag, token) => token === 'prova',
  getPlayer: async (tag) => ({ tag, name: 'Giocatore di prova', townHallLevel: 15, expLevel: 210, trophies: 5120, bestTrophies: 5400, warStars: 812, donations: 1500, donationsReceived: 900, role: 'coLeader', clan: { tag: '#CLANPROVA', name: 'Clan di prova' } })
};

module.exports = { fakeCoc };
