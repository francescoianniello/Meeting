// Copia i convegni dal vecchio sito (www.meetingwords.it) nel nuovo archivio:
// testi, locandine e programmi. Va eseguito finché il vecchio sito è online.
// Si può ripetere: salta i convegni già importati.
import { openDb } from '../src/db.js';
import { mediaStore, MediaError } from '../src/media.js';
import path from 'node:path';
import { tidyTitle, tidyPlace } from './titles.js';

const SITE = 'https://www.meetingwords.it';
const FIRST_YEAR = 2018;
const SKIP = new Set([86]); // pagina di prova, intitolata "TITOLO"
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

const dataDir = path.resolve(process.env.DATA_DIR || './data');
const db = openDb(dataDir);
const media = mediaStore(path.join(dataDir, 'media'));

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(new URL(url, SITE), { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (err) {
      if (attempt === 3) throw new Error(`${url}: ${err.message}`);
      await new Promise((ok) => { setTimeout(ok, 1000 * attempt); });
    }
  }
}
const page = async (url) => (await get(url)).text();
const file = async (url) => ({ buffer: Buffer.from(await (await get(url)).arrayBuffer()), originalname: url });

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '–',
  hellip: '…', bull: '•', deg: '°', euro: '€', middot: '·', laquo: '«', raquo: '»', ordm: 'º', ordf: 'ª', reg: '®', trade: '™', shy: '' };
const ACCENTS = { grave: '\u0300', acute: '\u0301', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327' };
function decode(text) {
  return text.replace(/&(#x?[\da-f]+|\w+);/gi, (all, code) => {
    if (code[0] === '#') return String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)));
    if (code in ENTITIES) return ENTITIES[code];
    const m = code.match(/^(\w)(grave|acute|circ|tilde|uml|cedil)$/);
    return m ? (m[1] + ACCENTS[m[2]]).normalize('NFC') : all;
  });
}
const oneLine = (html) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

// Frasi di servizio sulle iscrizioni: ripetute ovunque e non più vere nel nuovo sito.
const BOILERPLATE = /^(iscrizioni:?|crediti:?|razionale:?|l[’']iscrizione,? .*|in caso di difficoltà nella corretta compilazione.*|le iscrizioni saranno accettate.*|è possibile iscriversi entro.*|sulla base di regole ministeriali non sarà possibile.*|l[’']ottenimento (dei|degli) .* crediti formativi .*)$/i;

function describe(html) {
  return decode(html
    .replace(/\s+/g, ' ')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<br[^>]*>/gi, '\n')
    .replace(/<\/?(p|div|ul|ol|h\d|table|tr)\b[^>]*>/gi, '\n\n')
    .replace(/<[^>]+>/g, ''))
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => !BOILERPLATE.test(l))
    .map((l) => (l.length > 120 ? `${l}\n` : l)) // nel vecchio sito i paragrafi sono spesso separati da un solo a capo
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function dates(text) {
  return [...text.matchAll(new RegExp(`(\\d{1,2}) (${MONTHS.join('|')}) (\\d{4})`, 'gi'))]
    .map(([, d, m, y]) => `${y}-${String(MONTHS.indexOf(m.toLowerCase()) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`);
}

function fares(html) {
  const options = html.match(/<select[^>]*name="fare_id"[\s\S]*?<\/select>/)?.[0] ?? '';
  return [...options.matchAll(/<option[^>]*>([\s\S]*?)<\/option>/g)]
    .map(([, option]) => oneLine(option).match(/^(.+?)\s*\(\s*([\d.,]+)\s*€\s*\)$/))
    .filter(Boolean)
    .map(([, name, amount]) => `${tidyTitle(name)}: ${amount}`)
    .join('\n');
}

function parse(html, id) {
  const field = (name) => {
    const m = html.match(new RegExp(`<h5 class="item-head">${name}</h5>\\s*</div>\\s*<div class="footer-item-right">([\\s\\S]*?)</div>`));
    return m ? oneLine(m[1]) : '';
  };
  const title = oneLine(html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] ?? '');
  const [start, end] = dates(oneLine(html.match(/<div class="p-2 data">([\s\S]*?)<\/div>/)?.[1] ?? ''));
  if (!title || !start) throw new Error('titolo o data non trovati');
  const body = html.match(/<div class="restaurant-about-content">\s*<h2>[\s\S]*?<\/h2>([\s\S]*?)<footer class="single-post-details__footer">/)?.[1] ?? '';
  const code = field('Codice ECM').replace(/\s/g, '');
  return {
    event: {
      title: tidyTitle(title, id),
      start_date: start,
      end_date: end && end > start ? end : null,
      time: field('Orario').replace(/(\d)[.,](\d\d)/g, '$1:$2').replace(/^0(?=\d:)/, ''),
      place: tidyPlace(field('Location')),
      credits: field('Crediti ECM').replace('.', ','),
      ecm_code: /^[\d-]+$/.test(code) ? code : '',
      description: describe(body),
      published: 1,
    },
    image: html.match(/<figure class="blog-thumbnail">\s*<img src="([^"]+)"/)?.[1],
    program: html.match(/href="([^"]+)" class="btn btn-event">\s*SCARICA/)?.[1],
  };
}

const today = new Date().toISOString().slice(0, 10);

async function importOne([id, url]) {
  const { event, image, program } = parse(await page(url), id);
  const saved = [];
  try {
    let cover;
    let pdf = null;
    if (program) {
      try {
        pdf = await media.savePdf(await file(program));
        saved.push(pdf.name);
      } catch (err) {
        if (!(err instanceof MediaError)) throw err;
        console.warn(`${id}: senza programma (${err.message})`);
      }
    }
    if (image) {
      const picture = await file(image);
      try {
        cover = await media.saveImage(picture);
        saved.push(cover.name);
      } catch (err) {
        if (!(err instanceof MediaError)) throw err;
        // In un caso al posto della locandina è stato caricato il PDF.
        if (!pdf && picture.buffer.subarray(0, 5).toString() === '%PDF-') {
          pdf = await media.savePdf(picture);
          saved.push(pdf.name);
        }
        console.warn(`${id}: senza copertina (${err.message})`);
      }
    }
    // Per i convegni futuri apre le iscrizioni sul nuovo sito, con le stesse tariffe.
    if ((event.end_date ?? event.start_date) >= today) {
      const signUp = await page(url.replace(/\.html$/, '/iscrizione.html'));
      if (signUp.includes('id="register-form"')) {
        event.registration_open = 1;
        event.fares = fares(signUp);
      }
    }
    db.save(null, { ...event, cover: cover?.name, cover_width: cover?.width, cover_height: cover?.height, program: pdf?.name }, { legacyId: id });
  } catch (err) {
    await media.remove(saved);
    throw err;
  }
}

const links = new Map();
const lastYear = new Date().getFullYear() + 1;
const lists = ['/', '/eventi.html', '/eventi-ecm.html'];
for (let y = FIRST_YEAR; y <= lastYear; y++) lists.push(`/archivio.html?year=${y}`);
for (const list of lists) {
  for (const [, url, id] of (await page(list)).matchAll(/href="(\/eventi(?:-ecm)?\/[a-z0-9-]*?-(\d+)\.html)"/g)) links.set(Number(id), url);
}
const todo = [...links].filter(([id]) => !SKIP.has(id) && !db.byLegacyId(id)).sort(([a], [b]) => a - b);
console.log(`${links.size} convegni sul vecchio sito, ${todo.length} da importare.`);

let done = 0;
let failed = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (todo.length) {
    const item = todo.shift();
    try {
      await importOne(item);
      done++;
    } catch (err) {
      failed++;
      console.error(`${item[0]}: non importato (${err.message})`);
    }
  }
}));
db.close();
console.log(`Importati ${done} convegni${failed ? `, ${failed} non riusciti: riesegui il comando per riprovare` : ''}.`);
process.exitCode = failed ? 1 : 0;
