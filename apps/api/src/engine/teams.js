export const TEAMS = [
  {
    name: 'Harbor Hawks',
    players: ['A. Rao', 'K. Mehta', 'S. Iyer', 'D. Nair', 'R. Sen', 'V. Pillai', 'T. Das', 'M. Khan', 'P. Joshi', 'N. Bose', 'L. Menon'],
  },
  {
    name: 'Summit Strikers',
    players: ['J. Brown', 'C. Okafor', 'H. Lindqvist', 'E. Duarte', 'F. Haddad', 'G. Novak', 'B. Mensah', 'O. Tanaka', 'I. Petrov', 'Y. Costa', 'Z. Walsh'],
  },
];

export const BOWLERS_PER_TEAM = 5;
export const bowlersOf = (squad) => squad.players.slice(6);
export const DEMO_TITLE = `${TEAMS[0].name} vs ${TEAMS[1].name} (Demo)`;
