const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

const parts = (iso) => iso.split('-').map(Number);
const vowel = (day) => day === 8 || day === 11; // l'otto, l'undici

/** "10 marzo 2025", "10 e 11 marzo 2025", "dal 10 al 14 marzo 2025". */
export function formatDates({ start_date, end_date }) {
  const [y1, m1, d1] = parts(start_date);
  const full = (y, m, d) => `${d} ${MONTHS[m - 1]} ${y}`;
  if (!end_date || end_date === start_date) return full(y1, m1, d1);
  const [y2, m2, d2] = parts(end_date);
  const from = `${d1}${y1 !== y2 || m1 !== m2 ? ` ${MONTHS[m1 - 1]}` : ''}${y1 !== y2 ? ` ${y1}` : ''}`;
  if (Date.parse(end_date) - Date.parse(start_date) === 86400000) return `${from} e ${full(y2, m2, d2)}`;
  return `${vowel(d1) ? "dall'" : 'dal '}${from} ${vowel(d2) ? "all'" : 'al '}${full(y2, m2, d2)}`;
}

/** Data di oggi in Italia, come AAAA-MM-GG. */
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
