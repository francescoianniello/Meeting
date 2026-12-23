import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

export class ImageError extends Error {}

const FORMATS = ['jpeg', 'png', 'webp'];

/** Ogni immagine viene ricodificata in WebP: grande (<nome>.webp) e piccola (<nome>-s.webp). */
export function imageStore(dir) {
  const files = (name) => [`${name}.webp`, `${name}-s.webp`].map((f) => path.join(dir, f));

  async function remove(names) {
    await Promise.all(names.filter(Boolean).flatMap(files).map((f) => fs.rm(f, { force: true })));
  }

  async function saveOne(upload) {
    const name = randomUUID();
    try {
      const { format } = await sharp(upload.buffer).metadata();
      if (!FORMATS.includes(format)) throw new Error('formato');
      const image = sharp(upload.buffer).rotate();
      const [large, small] = files(name);
      await image.clone().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(large);
      await image.clone().resize({ width: 900, height: 900, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toFile(small);
      return name;
    } catch (cause) {
      await remove([name]);
      if (cause.code) throw cause; // errore del disco, non dell'immagine
      throw new ImageError(`"${upload.originalname}" non è un'immagine valida. Usa JPG, PNG o WebP.`, { cause });
    }
  }

  /** Salva tutte le immagini oppure nessuna. */
  async function saveAll(uploads) {
    await fs.mkdir(dir, { recursive: true });
    const saved = [];
    try {
      for (const u of uploads) saved.push(await saveOne(u));
      return saved;
    } catch (err) {
      await remove(saved);
      throw err;
    }
  }

  return { saveAll, remove };
}
