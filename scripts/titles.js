// I titoli del vecchio sito sono in gran parte tutti in maiuscolo: qui diventano
// maiuscole/minuscole normali, conservando sigle e nomi propri. Cambiano solo
// maiuscole, accenti e apostrofi; le parole restano quelle.

const KEEP = ['ASL', 'ECM', 'IVA', 'RSA', 'ADI', 'IBS', 'MMG', 'ROC', 'SIS', 'GISE', 'SIMCRI', 'AORN', 'PRP', 'HBSC', 'LILT', 'P.N.E.I.', 'A.I.',
  'SIUCP', 'ACN', '3D', 'ALR', 'TRANSIT', 'SSN', 'SSR', 'PNRR', 'DM77', 'WEB', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'XXII', 'SS', 'C3', 'NH'];
const PROPER = ['Caserta', 'Campania', 'Puglia', 'Lazio', 'Matera', 'Aversa', 'Napoli', 'Nola', 'Lavoro', 'Terra', 'Carmine', 'Donisi', 'Covid',
  'Avellino', 'Benevento', 'Bologna', 'Capodrise', 'Villaricca', 'Paternò', 'Vanvitelli', 'Diocleziano', 'Leucio', 'Carlo', 'Clara', 'Chiara',
  'Bramante', 'Ferraris', 'Galileo', 'Evangelista', 'Marco', 'Anna', 'Sebastiano', 'Giordano', 'Bruno', 'Ferrari', 'Monaldi', 'Vincenzo',
  'Colli', 'Confindustria', 'Caracciolo', 'Giovanna', 'Sorrento', 'Hilton', 'Plaza', 'Royal', 'Europa', 'Ramada', 'Cristina', 'Novotel',
  'Carpe', 'Diem', 'Mater', 'Sannitica', 'Montespina', 'Lanterna', 'Magnolie', 'Federico', 'Unità', 'Italiana'];
const SPECIAL = new Map([...KEEP.map((w) => [w.toLowerCase(), w]), ...PROPER.map((w) => [w.toLowerCase(), w])]);

const isShouted = (s) => {
  const letters = s.replace(/[^\p{L}]/gu, '');
  return letters.length > 3 && letters.replace(/[^\p{Lu}]/gu, '').length / letters.length > 0.6;
};

const accents = (s) => s
  .replace(/PERCHE'/g, 'PERCHÉ')
  .replace(/([AEIOU])'(?=[\s,.:;)?!-]|$)/g, (m, v) => ({ A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù' })[v]);

function calm(s, proper) {
  let start = true;
  return accents(s).replace(/([\p{L}\d][\p{L}\d.]*\.(?=\s|$)|[\p{L}\d]+)|([.?!]\s|[–:-]\s)/gu, (m, word, stop) => {
    if (stop) {
      start = start || /[.?!]/.test(stop);
      return stop;
    }
    const low = word.toLowerCase();
    const known = SPECIAL.get(low) ?? SPECIAL.get(low.replace(/\.$/, ''));
    const small = proper && /^(di|a|da|in|e|ed|dei|del|della|degli|delle|la|il|lo|l|d|dell|nel|via|viale|piazza)$/.test(low);
    const out = known ? (known.length < low.length ? `${known}.` : known)
      : start || (proper && !small) ? low.charAt(0).toUpperCase() + low.slice(1) : low;
    start = /\p{L}{3,}\.$/u.test(word);
    return out;
  });
}

const FIXES = {
  // Casi in cui la regola non basta, per numero del vecchio sito.
  73: 'CIDSM16',
  77: 'CIDMS16',
  84: 'Terapie nutrizionali: a chi, come e perché',
  85: 'PNRR Missione 6 e DM77: un’occasione per il territorio',
  94: 'Giornate Gastroenterologiche Casertane - I edizione',
  117: 'Progetto TRANSIT. Training to raise acknowledge needs and inclusione of transgender',
  126: 'Update sulla gestione della CRSwNP',
  127: "Il microbiota, la dieta mediterranea e la salute dell'individuo oggi alle soglie del terzo millennio: gut and beyond nell'ottica del One Health",
  128: 'Antimicrobial resistance - Approccio One Health',
  130: 'Giornate Gastroenterologiche Casertane - II edizione',
  131: 'Giornate Gastroenterologiche Casertane, II edizione - Corso di formazione infermieri',
  169: '2nd Hot Topics in Functional Digestive Surgery Meeting and SIUCP Annual Congress',
  180: "SIMCRI School - La medicina rigenerativa nell'ambulatorio medico: come fare, cosa fare, quando fare",
  195: 'IV edizione Giornate Gastroenterologiche Casertane - Innovazioni in gastroenterologia: dalla diagnosi alla terapia e salute sistemica',
  205: "VIII SIMCRI School - La medicina rigenerativa nell'ambulatorio medico. Come fare, cosa fare, quando fare - II edizione",
  209: "X Congresso Regionale dei Notai della Campania - La funzione notarile nell'evoluzione normativa - Opinioni a confronto",
  218: "L'evoluzione del trattamento chirurgico nei 20 anni della Società Chirurgica di Terra di Lavoro",
};

export function tidyTitle(title, id) {
  const text = title.replace(/\s+/g, ' ').trim();
  if (FIXES[id]) return FIXES[id];
  // Ogni parte separata da " - ", ". " o ": " può essere maiuscola per conto suo.
  const parts = text.split(/((?:\s[-–]\s|[.?!:]\s))/);
  if (isShouted(text)) return calm(text, false);
  return parts.map((p, i) => (i % 2 === 0 && isShouted(p) ? calm(p, false) : p)).join('');
}

export function tidyPlace(place) {
  return place.replace(/\s+/g, ' ').trim().split(/(\s-\s|,\s|\s?\()/)
    .map((p, i) => (i % 2 === 0 && isShouted(p) ? calm(p, true) : p)).join('')
    .replace('Mater dei ', 'Mater Dei ').replace(/ ?- ?(?=[A-Z])/g, ' - ');
}
