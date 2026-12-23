import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function slugify(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'convegno';
}

export function openDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'meeting.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT,
      place TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      cover TEXT,
      published INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS photos (
      id INTEGER PRIMARY KEY,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      file TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS photos_event ON photos(event_id);
  `);

  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const get = (sql, ...p) => db.prepare(sql).get(...p);
  const run = (sql, ...p) => db.prepare(sql).run(...p);
  const order = 'ORDER BY start_date DESC, id DESC';

  function freeSlug(title) {
    const base = slugify(title);
    let slug = base;
    for (let n = 2; get('SELECT 1 FROM events WHERE slug = ?', slug); n++) slug = `${base}-${n}`;
    return slug;
  }

  return {
    close: () => db.close(),
    published: () => all(`SELECT * FROM events WHERE published = 1 ${order}`),
    allEvents: () => all(`SELECT * FROM events ${order}`),
    bySlug: (slug) => get('SELECT * FROM events WHERE slug = ?', slug),
    byId: (id) => get('SELECT * FROM events WHERE id = ?', id),
    photos: (eventId) => all('SELECT * FROM photos WHERE event_id = ? ORDER BY id', eventId),

    /** Crea (id nullo) o aggiorna un convegno insieme alle sue foto. */
    save(id, e, { addPhotos = [], removePhotoIds = [] } = {}) {
      db.exec('BEGIN');
      try {
        const values = [e.title, e.start_date, e.end_date, e.place, e.description, e.cover, e.published];
        if (id) {
          run('UPDATE events SET title=?, start_date=?, end_date=?, place=?, description=?, cover=?, published=? WHERE id=?', ...values, id);
        } else {
          // Lo slug non cambia più dopo la creazione, così i link restano validi.
          id = Number(run('INSERT INTO events (title,start_date,end_date,place,description,cover,published,slug) VALUES (?,?,?,?,?,?,?,?)', ...values, freeSlug(e.title)).lastInsertRowid);
        }
        for (const file of addPhotos) run('INSERT INTO photos (event_id, file) VALUES (?, ?)', id, file);
        for (const pid of removePhotoIds) run('DELETE FROM photos WHERE id = ? AND event_id = ?', pid, id);
        db.exec('COMMIT');
        return id;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    remove: (id) => run('DELETE FROM events WHERE id = ?', id),
  };
}
