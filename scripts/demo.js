// Riempie un archivio vuoto con convegni inventati, per vedere il sito in funzione.
import sharp from 'sharp';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';

const { db, images } = createApp(loadConfig());
if (db.allEvents().length) {
  console.error("L'archivio contiene già dei convegni: non aggiungo gli esempi.");
  process.exit(1);
}

const palettes = [['#1d5753', '#ffc83d'], ['#8c2f39', '#f3d9b1'], ['#28407a', '#b9d6f2'], ['#5b3a6b', '#f2b8a0'], ['#2f5d34', '#e6e29a']];
async function picture(n) {
  const [bg, fg] = palettes[n % palettes.length];
  const seats = Array.from({ length: 60 }, (_, i) => {
    const row = Math.floor(i / 12);
    return `<circle cx="${100 + (i % 12) * 128 + (row % 2) * 40}" cy="${620 + row * 105}" r="${34 + row * 5}" fill="${fg}" opacity="${0.35 + row * 0.13}"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1067"><rect width="1600" height="1067" fill="${bg}"/><rect x="${330 + (n % 3) * 80}" y="120" width="780" height="380" fill="${fg}"/>${seats}</svg>`;
  return { buffer: await sharp(Buffer.from(svg)).png().toBuffer(), originalname: 'demo.png' };
}

const samples = [
  ['Esempio: Congresso di cardiologia', '2026-10-15', '2026-10-17', 'Roma'],
  ['Esempio: Giornata della ricerca clinica', '2026-05-08', null, 'Napoli'],
  ['Esempio: Forum sulla sanità digitale', '2026-03-20', '2026-03-21', 'Milano'],
  ['Esempio: Convegno di architettura e paesaggio', '2025-09-26', '2025-09-27', 'Firenze'],
  ['Esempio: Incontro nazionale di pediatria', '2024-11-14', '2024-11-16', 'Bologna'],
];
let n = 0;
for (const [title, start_date, end_date, place] of samples) {
  const [cover, ...addPhotos] = await images.saveAll(await Promise.all([n, n + 1, n + 2, n + 3].map(picture)));
  db.save(null, {
    title, start_date, end_date, place, cover, published: 1,
    description: "Questo è un convegno di esempio.\n\nQui comparirà la descrizione inserita dall'area riservata: il tema, i relatori, il pubblico e il lavoro svolto dall'agenzia.",
  }, { addPhotos });
  n++;
}
db.close();
console.log('Convegni di esempio aggiunti. Puoi eliminarli dall\'area riservata.');
