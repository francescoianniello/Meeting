import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import nodemailer from 'nodemailer';
import { rateLimit } from 'express-rate-limit';
import { openDb } from './db.js';
import { imageStore, ImageError } from './images.js';
import { createAuth, sameOriginOnly } from './auth.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_FILES = 20;
const MAX_MB = 15;

const dateFormat = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export function formatDates({ start_date, end_date }) {
  const start = new Date(start_date);
  return end_date && end_date !== start_date
    ? dateFormat.formatRange(start, new Date(end_date))
    : dateFormat.format(start);
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const isEmail = (v) => /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/.test(v);

function readEvent(body) {
  const event = {
    title: text(body.title, 200),
    start_date: text(body.start_date, 10),
    end_date: text(body.end_date, 10) || null,
    place: text(body.place, 200),
    description: text(body.description, 20000),
    published: body.published ? 1 : 0,
  };
  const errors = [];
  if (!event.title) errors.push('Inserisci il titolo.');
  if (!isDate(event.start_date)) errors.push('Inserisci la data di inizio.');
  if (event.end_date && !isDate(event.end_date)) errors.push('La data di fine non è valida.');
  else if (event.end_date && event.end_date < event.start_date) errors.push('La data di fine precede quella di inizio.');
  if (!event.description) errors.push('Inserisci la descrizione.');
  return { event, errors };
}

export function createApp(config, { mailer } = {}) {
  const db = openDb(config.dataDir);
  const mediaDir = path.join(config.dataDir, 'media');
  const images = imageStore(mediaDir);
  const auth = createAuth(config);
  const { smtp } = config;
  mailer ??= smtp && nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
  });
  const formEnabled = Boolean(mailer && config.contactEmail);

  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(root, 'views'));
  app.set('trust proxy', config.trustProxy);
  app.locals.site = { name: config.siteName, email: config.contactEmail };
  app.locals.formatDates = formatDates;

  app.use(helmet({
    // "no-referrer" (predefinito) farebbe inviare Origin: null dai nostri moduli.
    referrerPolicy: { policy: 'same-origin' },
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: config.production ? [] : null } },
  }));
  app.use('/fonts', express.static(path.join(root, 'node_modules/@fontsource-variable/archivo/files'), { maxAge: '30d' }));
  app.use('/media', express.static(mediaDir, { maxAge: '365d', immutable: true }));
  app.use(express.static(path.join(root, 'public')));
  app.use((req, res, next) => {
    res.locals.path = req.path;
    next();
  });
  app.use(sameOriginOnly);
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  const limiter = (limit) => rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler(req, res, next) {
      res.status(429);
      next(new Error('Troppi tentativi. Riprova tra 15 minuti.'));
    },
  });

  // --- Sito pubblico ---

  app.get('/', (req, res) => {
    const years = new Map();
    for (const e of db.published()) {
      const year = e.start_date.slice(0, 4);
      years.set(year, [...(years.get(year) ?? []), e]);
    }
    res.render('home', { title: null, years: [...years] });
  });

  app.get('/convegni/:slug', (req, res, next) => {
    const event = db.bySlug(req.params.slug);
    // Le bozze sono visibili in anteprima solo all'admin.
    if (!event || (!event.published && !auth.isAdmin(req))) return next();
    res.render('event', { title: event.title, event, photos: db.photos(event.id) });
  });

  const contactPage = (res, extra = {}) =>
    res.render('contact', { title: 'Contatti', formEnabled, values: {}, errors: [], sent: false, ...extra });

  app.get('/contatti', (req, res) => contactPage(res, { sent: 'inviato' in req.query }));

  app.post('/contatti', limiter(10), async (req, res, next) => {
    if (!formEnabled) return next();
    // Campo nascosto: lo compilano solo i bot.
    if (req.body.website) return res.redirect(303, '/contatti?inviato');
    const values = {
      name: text(req.body.name, 100).replace(/\s+/g, ' '),
      email: text(req.body.email, 200),
      message: text(req.body.message, 5000),
    };
    const errors = [];
    if (!values.name) errors.push('Inserisci il tuo nome.');
    if (!isEmail(values.email)) errors.push('Inserisci un indirizzo email valido.');
    if (!values.message) errors.push('Scrivi un messaggio.');
    if (errors.length) return contactPage(res.status(400), { values, errors });
    try {
      await mailer.sendMail({
        from: smtp?.from || config.contactEmail,
        to: config.contactEmail,
        replyTo: { name: values.name, address: values.email },
        subject: `Richiesta dal sito: ${values.name}`,
        text: `Nome: ${values.name}\nEmail: ${values.email}\n\n${values.message}`,
      });
    } catch (err) {
      console.error('Invio email non riuscito:', err.message);
      return contactPage(res.status(502), {
        values,
        errors: [`Il messaggio non è partito. Riprova tra poco o scrivi a ${config.contactEmail}.`],
      });
    }
    res.redirect(303, '/contatti?inviato');
  });

  // --- Area admin ---

  const admin = express.Router();
  app.use('/admin', admin);
  admin.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  admin.get('/login', (req, res) => res.render('admin/login', { title: 'Accesso', error: null }));
  admin.post('/login', limiter(10), (req, res) => {
    if (!auth.checkPassword(req.body.password)) {
      return res.status(401).render('admin/login', { title: 'Accesso', error: 'Password errata.' });
    }
    auth.login(res);
    res.redirect(303, '/admin');
  });

  admin.use((req, res, next) => {
    if (!auth.isAdmin(req)) return res.redirect(303, '/admin/login');
    res.locals.admin = true;
    next();
  });

  admin.post('/logout', (req, res) => {
    auth.logout(res);
    res.redirect(303, '/');
  });

  admin.get('/', (req, res) => res.render('admin/list', { title: 'Convegni', events: db.allEvents() }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_MB * 1024 * 1024 },
  }).fields([{ name: 'cover', maxCount: 1 }, { name: 'photos', maxCount: MAX_FILES }]);

  const formPage = (res, id, event, errors = []) =>
    res.render('admin/form', {
      title: id ? 'Modifica convegno' : 'Nuovo convegno',
      id, event, errors, photos: id ? db.photos(id) : [], maxFiles: MAX_FILES, maxMb: MAX_MB,
    });

  function loadEvent(req, res, next) {
    req.event = /^\d+$/.test(req.params.id) ? db.byId(Number(req.params.id)) : undefined;
    next(req.event ? undefined : 'route');
  }

  function saveEvent(req, res, next) {
    upload(req, res, async (uploadError) => {
      try {
        const old = req.event;
        const { event, errors } = readEvent(req.body ?? {});
        if (uploadError) {
          if (!(uploadError instanceof multer.MulterError)) throw uploadError;
          // Il modulo può essere stato letto solo in parte: conta soltanto l'errore del file.
          errors.length = 0;
          errors.push(uploadError.code === 'LIMIT_FILE_SIZE'
            ? `Ogni immagine può pesare al massimo ${MAX_MB} MB.`
            : `Puoi caricare al massimo ${MAX_FILES} foto alla volta.`);
        }
        const fail = () => formPage(res.status(400), old?.id, { ...old, ...event }, errors);
        if (errors.length) return fail();

        const cover = req.files?.cover ?? [];
        let saved;
        try {
          saved = await images.saveAll([...cover, ...(req.files?.photos ?? [])]);
        } catch (err) {
          if (!(err instanceof ImageError)) throw err;
          errors.push(err.message);
          return fail();
        }
        const newCover = cover.length ? saved[0] : null;
        const removeIds = [req.body.remove_photos ?? []].flat().map(Number);
        const removed = old ? db.photos(old.id).filter((p) => removeIds.includes(p.id)) : [];
        try {
          db.save(old?.id, { ...event, cover: newCover ?? old?.cover ?? null }, {
            addPhotos: saved.slice(cover.length),
            removePhotoIds: removed.map((p) => p.id),
          });
        } catch (err) {
          await images.remove(saved);
          throw err;
        }
        await images.remove([...removed.map((p) => p.file), newCover && old?.cover]);
        res.redirect(303, '/admin');
      } catch (err) {
        next(err);
      }
    });
  }

  admin.get('/convegni/nuovo', (req, res) => formPage(res, null, { published: 1 }));
  admin.post('/convegni/nuovo', saveEvent);
  admin.get('/convegni/:id', loadEvent, (req, res) => formPage(res, req.event.id, req.event));
  admin.post('/convegni/:id', loadEvent, saveEvent);
  admin.post('/convegni/:id/elimina', loadEvent, async (req, res) => {
    const files = db.photos(req.event.id).map((p) => p.file);
    db.remove(req.event.id);
    await images.remove([req.event.cover, ...files]);
    res.redirect(303, '/admin');
  });

  // --- Errori ---

  app.use((req, res) => {
    res.status(404).render('error', { title: 'Pagina non trovata', message: 'Questa pagina non esiste o è stata spostata.' });
  });
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    // 403 e 429 li impostiamo noi, con un messaggio adatto al pubblico.
    const known = res.statusCode === 403 || res.statusCode === 429;
    const status = known ? res.statusCode : (err.status >= 400 && err.status < 500 ? err.status : 500);
    if (status === 500) console.error(err);
    res.status(status).render('error', {
      title: 'Qualcosa non ha funzionato',
      message: known ? err.message : 'La richiesta non è andata a buon fine. Riprova tra poco.',
    });
  });

  return { app, db, images };
}
