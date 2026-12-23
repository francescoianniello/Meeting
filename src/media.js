import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

/** Errore dovuto al file scelto: il messaggio va mostrato a chi lo carica. */
export class MediaError extends Error {}

const FORMATS = ['jpeg', 'png', 'webp'];
const SIZES = [['', 2000, 82], ['-s', 900, 78]];

/** Immagini ricodificate in WebP (<nome>.webp grande, <nome>-s.webp piccola) e programmi in PDF (<nome>.pdf). */
export function mediaStore(dir) {
  const files = (name) => [`${name}.webp`, `${name}-s.webp`, `${name}.pdf`].map((f) => path.join(dir, f));

  async function remove(names) {
    await Promise.all(names.filter(Boolean).flatMap(files).map((f) => fs.rm(f, { force: true })));
  }

  async function saveImage({ buffer, originalname }) {
    const name = randomUUID();
    await fs.mkdir(dir, { recursive: true });
    try {
      const { format } = await sharp(buffer).metadata();
      if (!FORMATS.includes(format)) throw new Error('formato');
      const [large] = await Promise.all(SIZES.map(([suffix, side, quality]) => sharp(buffer).rotate()
        .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
        .webp({ quality }).toFile(path.join(dir, `${name}${suffix}.webp`))));
      return { name, width: large.width, height: large.height };
    } catch (cause) {
      await remove([name]);
      if (cause.code) throw cause; // errore del disco, non dell'immagine
      throw new MediaError(`"${originalname}" non è un'immagine valida. Usa JPG, PNG o WebP.`, { cause });
    }
  }

  async function savePdf({ buffer, originalname }) {
    if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') throw new MediaError(`"${originalname}" non è un PDF.`);
    const name = randomUUID();
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${name}.pdf`), buffer);
    return { name };
  }

  return { saveImage, savePdf, remove };
}
