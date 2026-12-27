/**
 * The clubs in the game. All fictional: no real badges, kits or players.
 * Each side supplies its kit colours and an eleven, in formation order.
 */

export const FORMATION = [
  { role: 'GK', x: -48.5, z: 0 },
  { role: 'LB', x: -31, z: -22 },
  { role: 'CB', x: -35, z: -8 },
  { role: 'CB', x: -35, z: 8 },
  { role: 'RB', x: -31, z: 22 },
  { role: 'CM', x: -14, z: -16 },
  { role: 'CM', x: -17, z: 0 },
  { role: 'CM', x: -14, z: 16 },
  { role: 'LW', x: 7, z: -25 },
  { role: 'ST', x: 14, z: 0 },
  { role: 'RW', x: 7, z: 25 }
];

export const TEAMS = [
  {
    id: 'tsuki', name: 'Tsuki FC', short: 'TSK', city: 'Tsuki Stadium',
    primary: '#1f7bff', secondary: '#eaf4ff', pattern: 'stripes',
    shorts: '#0b2b57', sock: '#1f7bff',
    gkPrimary: '#22e08a', gkSecondary: '#08251a',
    crest: ['#4aa3ff', '#0b3f8f'],
    names: ['R. HASSAN', 'A. FATHY', 'M. SALEM', 'K. IBRAHIM', 'Y. NABIL', 'T. OMAR',
      'S. ADEL', 'H. ZAKI', 'D. RASHAD', 'A. KAMAL', 'F. MOUSSA']
  },
  {
    id: 'northgate', name: 'Northgate', short: 'NGT', city: 'Northgate Park',
    primary: '#e23a46', secondary: '#12161f', pattern: 'sash',
    shorts: '#12161f', sock: '#e23a46',
    gkPrimary: '#ffd34d', gkSecondary: '#3a2a00',
    crest: ['#ff7a83', '#8c1620'],
    names: ['J. BROWN', 'L. FOSTER', 'C. HALE', 'R. WARD', 'N. PRICE', 'E. BLAKE',
      'P. TURNER', 'G. REID', 'O. MARSH', 'S. QUINN', 'B. LOWE']
  },
  {
    id: 'riverton', name: 'Riverton', short: 'RIV', city: 'Riverside Ground',
    primary: '#0f9b5a', secondary: '#f2f7f4', pattern: 'hoops',
    shorts: '#f2f7f4', sock: '#0f9b5a',
    gkPrimary: '#ff8a3d', gkSecondary: '#2a1200',
    crest: ['#3ed08a', '#0a5c36'],
    names: ['D. KANE', 'M. DOLAN', 'S. BYRNE', 'T. WALSH', 'A. NOONAN', 'R. KELLY',
      'J. DUNNE', 'P. HOGAN', 'C. FLYNN', 'E. MURPHY', 'L. BRENNAN']
  },
  {
    id: 'aurora', name: 'Calcio Aurora', short: 'AUR', city: 'Stadio Aurora',
    primary: '#12141c', secondary: '#e8c25a', pattern: 'shoulders',
    shorts: '#12141c', sock: '#e8c25a',
    gkPrimary: '#7ad1ff', gkSecondary: '#062132',
    crest: ['#3a3f52', '#0a0b10'],
    names: ['L. FERRARI', 'M. ROMANO', 'A. COLOMBO', 'G. RICCI', 'S. MARINO', 'D. GRECO',
      'V. LOMBARDI', 'F. CONTI', 'N. GALLO', 'P. FONTANA', 'E. SERRA']
  }
];

export const DIFFICULTY = [
  { id: 'amateur', name: 'Amateur', aiSpeed: 0.88, aiReaction: 0.45, aiPass: 0.78, aiTackle: 0.55, aiPress: 0.72 },
  { id: 'pro', name: 'Professional', aiSpeed: 0.97, aiReaction: 0.24, aiPass: 0.88, aiTackle: 0.72, aiPress: 0.92 },
  { id: 'top', name: 'Top Player', aiSpeed: 1.03, aiReaction: 0.13, aiPass: 0.94, aiTackle: 0.85, aiPress: 1.05 },
  { id: 'legend', name: 'Legend', aiSpeed: 1.08, aiReaction: 0.06, aiPass: 0.98, aiTackle: 0.95, aiPress: 1.16 }
];

export const HALF_LENGTHS = [
  { id: 'short', name: 'Short', minutes: 3 },
  { id: 'normal', name: 'Normal', minutes: 5 },
  { id: 'long', name: 'Long', minutes: 8 }
];

export function teamById(id) {
  return TEAMS.find((t) => t.id === id) || TEAMS[0];
}
