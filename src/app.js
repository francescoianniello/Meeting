import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import nodemailer from 'nodemailer';
import { rateLimit } from 'express-rate-limit';
import { openDb } from './db.js';
import { mediaStore, MediaError } from './media.js';
import { createAuth, sameOriginOnly } from './auth.js';
import { formatDates, today } from './dates.js';
import { company, services, history, clients, oldPages } from './site.js';
import * as adminPages from './admin.js';
import { fieldsFor, formatFare, parseFares, readRegistration, registrationStatus, toCsv } from './registrations.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_FILES = 20;
const MAX_MB = 15;

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const isEmail = (v) => /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/.test(v);

function readEvent(body) {
  const event = {
    title: text(body.title, 200),
    start_date: text(body.start_date, 10),
    end_date: text(body.end_date, 10) || null,
    time: text(body.time, 50),
    place: text(body.place, 300),
    credits: text(body.credits, 20),
    ecm_code: text(body.ecm_code, 50),
    registration_url: text(body.registration_url, 500),
    registration_open: body.registration_open ? 1 : 0,
    registration_deadline: text(body.registration_deadline, 10) || null,
    capacity: text(body.capacity, 6) || null,
    fares: text(body.fares, 2000).replace(/\r/g, ''),
    payment_info: text(body.payment_info, 2000),
    description: text(body.description, 20000),
    published: body.published ? 1 : 0,
  };
  const errors = [];
  if (!event.title) errors.push('Inserisci il titolo.');
  if (!isDate(event.start_date)) errors.push('Inserisci la data di inizio.');
  if (event.end_date && !isDate(event.end_date)) errors.push('La data di fine non è valida.');
  else if (event.end_date && event.end_date < event.start_date) errors.push('La data di fine precede quella di inizio.');
  if (event.registration_url && !/^https?:\/\//.test(event.registration_url)) errors.push('Il link per iscriversi deve iniziare con https://');
  if (event.registration_deadline && !isDate(event.registration_deadline)) errors.push('La data di chiusura delle iscrizioni non è valida.');
  if (event.capacity) {
    if (/^[1-9]\d*$/.test(event.capacity)) event.capacity = Number(event.capacity);
    else errors.push('Il numero di posti deve essere un numero intero.');
  }
  try {
    parseFares(event.fares);
  } catch (err) {
    errors.push(err.message);
  }
  return { event, errors };
}

export function createApp(config, { mailer } = {}) {
  const db = openDb(config.dataDir);
  const mediaDir = path.join(config.dataDir, 'media');
  const media = mediaStore(mediaDir);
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
  Object.assign(app.locals, {
    site: { ...company, name: config.siteName, email: config.contactEmail },
    formatDates,
    /** "Nome - Tema del convegno" diventa ["Nome", "Tema del convegno"]. */
    splitTitle(title) {
      const i = title.indexOf(' - ');
      return i > 0 && i <= 70 ? [title.slice(0, i), title.slice(i + 3)] : [title, ''];
    },
    isUpcoming: (e) => (e.end_date || e.start_date) >= today(),
  });

  app.locals.registrationStatus = (event) => registrationStatus(event, db.countRegistrations(event.id));

  app.use(helmet({
    // "no-referrer" (predefinito) farebbe inviare Origin: null dai nostri moduli.
    referrerPolicy: { policy: 'same-origin' },
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: config.production ? [] : null } },
  }));
  app.use('/fonts', express.static(path.join(root, 'node_modules/@fontsource-variable/archivo/files'), { maxAge: '30d' }));
  app.use('/vendor/hairline.js', express.static(path.join(root, 'node_modules/@lucasmarkes/hairline/dist/index.js'), { maxAge: '1d' }));
  app.use('/vendor/astryx/reset.css', express.static(path.join(root, 'node_modules/@astryxdesign/core/src/reset.css'), { maxAge: '1d' }));
  app.use('/vendor/astryx/astryx.css', express.static(path.join(root, 'node_modules/@astryxdesign/core/dist/astryx.css'), { maxAge: '1d' }));
  app.use('/media', express.static(mediaDir, { maxAge: '365d', immutable: true }));
  app.use(express.static(path.join(root, 'public')));
  app.use((req, res, next) => {
    res.locals.path = req.path;
    res.locals.url = `${req.protocol}://${req.host}`;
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

  const countByYear = (events) => {
    const years = new Map();
    for (const e of events) {
      const year = e.start_date.slice(0, 4);
      years.set(year, (years.get(year) ?? 0) + 1);
    }
    return [...years];
  };

  app.get('/', (req, res) => {
    const events = db.published();
    const past = events.filter((e) => !app.locals.isUpcoming(e));
    // Alla parete stanno quattro locandine verticali, possibilmente non le stesse mostrate più sotto.
    const latest = past.slice(0, 4);
    const upright = past.filter((e) => e.cover && e.cover_width / e.cover_height < 0.75);
    const others = upright.filter((e) => !latest.includes(e));
    res.render('home', {
      title: null,
      upcoming: events.filter(app.locals.isUpcoming).reverse(),
      wall: (others.length >= 4 ? others : upright).slice(0, 4),
      latest,
      total: events.length,
      since: events.at(-1)?.start_date.slice(0, 4),
      services,
      history,
      clients,
    });
  });

  app.get('/convegni', (req, res) => {
    const events = db.published();
    const q = text(req.query.q, 100);
    const year = /^\d{4}$/.test(req.query.anno) ? req.query.anno : '';
    const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const words = plain(q).split(/\s+/).filter(Boolean);
    const found = events.filter((e) => {
      if (year && !e.start_date.startsWith(year)) return false;
      const haystack = plain(`${e.title} ${e.place} ${e.description}`);
      return words.every((w) => haystack.includes(w));
    });
    const groups = countByYear(found).map(([y]) => [y, found.filter((e) => e.start_date.startsWith(y))]);
    res.render('archive', { title: 'Convegni e corsi', q, year, groups, found: found.length, years: countByYear(events) });
  });

  app.get('/chi-siamo', (req, res) => res.render('about', { title: 'Chi siamo', services, history, clients }));

  app.get('/convegni/:slug', (req, res, next) => {
    const { event } = req;
    // Le bozze sono visibili in anteprima solo all'admin.
    if (!event || (!event.published && !auth.isAdmin(req))) return next();
    res.render('event', { title: event.title, event, photos: db.photos(event.id) });
  });

  // Iscrizioni agli eventi

  const registerPage = (res, event, extra = {}) => res.render('register', {
    title: `Iscrizione: ${event.title}`,
    event,
    status: app.locals.registrationStatus(event),
    fields: fieldsFor(event),
    fares: parseFares(event.fares).map(formatFare),
    emailSent: formEnabled,
    values: {},
    errors: [],
    done: false,
    ...extra,
  });

  app.param('slug', (req, res, next, slug) => {
    req.event = db.bySlug(slug);
    next();
  });

  app.get('/convegni/:slug/iscrizione', (req, res, next) => {
    if (!req.event || !app.locals.registrationStatus(req.event)) return next();
    registerPage(res, req.event, { done: 'inviata' in req.query });
  });

  app.post('/convegni/:slug/iscrizione', limiter(60), async (req, res, next) => {
    const { event } = req;
    const status = event && app.locals.registrationStatus(event);
    if (!status) return next();
    if (status !== 'open') return registerPage(res.status(409), event);
    const done = `/convegni/${event.slug}/iscrizione?inviata`;
    if (req.body.website) return res.redirect(303, done);
    const { values, errors } = readRegistration(event, req.body, { isDate, isEmail });
    if (errors.length) return registerPage(res.status(400), event, { values, errors });
    // Tra il controllo dei posti e questo salvataggio non ci sono attese: due richieste non possono prendere lo stesso posto.
    if (!db.register(event.id, values)) {
      return registerPage(res.status(409), event, { values, errors: ['Risulti già iscritto a questo evento. Per modificare i dati scrivici.'] });
    }
    res.redirect(303, done);

    if (!formEnabled) return;
    const what = `${event.title}\n${formatDates(event)}${event.place ? `\n${event.place}` : ''}`;
    const from = smtp?.from || config.contactEmail;
    const paid = values.fare_cents > 0;
    const payment = paid ? `\n\n${event.payment_info || 'Ti contatteremo con le istruzioni per il pagamento.'}` : '';
    const results = await Promise.allSettled([
      mailer.sendMail({
        from,
        to: values.email,
        replyTo: config.contactEmail,
        subject: `Iscrizione ricevuta: ${event.title}`,
        text: `Abbiamo ricevuto la tua iscrizione a:\n\n${what}${values.fare_label ? `\n\n${values.fare_label}` : ''}${payment}\n\nPer modifiche o informazioni rispondi a questa email.\n\n${config.siteName}`,
      }),
      mailer.sendMail({
        from,
        to: config.contactEmail,
        subject: `Nuova iscrizione: ${event.title}`,
        text: `${values.first_name} ${values.last_name} si è iscritto a:\n\n${what}\n\nTutti i dati sono nell'area riservata del sito.`,
      }),
    ]);
    for (const r of results) if (r.status === 'rejected') console.error('Email di iscrizione non inviata:', r.reason.message);
  });

  // Contatti

  const contactPage = (res, extra = {}) =>
    res.render('contact', { title: 'Contatti', formEnabled, values: {}, errors: [], sent: false, ...extra });

  app.get('/contatti', (req, res) => {
    const event = typeof req.query.evento === 'string' ? db.bySlug(req.query.evento) : null;
    const values = event?.published ? { message: `Vorrei informazioni su: ${event.title} (${formatDates(event)}).\n\n` } : {};
    contactPage(res, { sent: 'inviato' in req.query, values });
  });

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

  // --- Indirizzi del vecchio sito ---

  app.get(Object.keys(oldPages), (req, res) => res.redirect(301, oldPages[req.path]));
  app.get(/^\/eventi(?:-ecm)?\/.*?-(\d+)(\.html|\/iscrizione\.html)$/, (req, res, next) => {
    const event = db.byLegacyId(Number(req.params[0]));
    if (!event) return next();
    const register = req.params[1].startsWith('/') && app.locals.registrationStatus(event);
    res.redirect(register ? 302 : 301, `/convegni/${event.slug}${register ? '/iscrizione' : ''}`);
  });

  app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nDisallow: /admin\nSitemap: ${res.locals.url}/sitemap.xml\n`));
  app.get('/sitemap.xml', (req, res) => {
    const pages = ['/', '/convegni', '/chi-siamo', '/contatti', ...db.published().map((e) => `/convegni/${e.slug}`)];
    res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `<url><loc>${encodeURI(res.locals.url + p)}</loc></url>`).join('\n')}\n</urlset>`);
  });

  // --- Area admin ---

  const admin = express.Router();
  app.use('/admin', admin);
  admin.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  admin.get('/theme.css', (req, res) => res.set('Cache-Control', 'public, max-age=86400').type('css').send(adminPages.themeCSS));

  admin.get('/login', (req, res) => res.send(adminPages.login({ site: app.locals.site })));
  admin.post('/login', limiter(10), (req, res) => {
    if (!auth.checkPassword(req.body.password)) {
      return res.status(401).send(adminPages.login({ site: app.locals.site, error: 'Password errata.' }));
    }
    auth.login(res);
    res.redirect(303, '/admin');
  });

  admin.use((req, res, next) => {
    if (!auth.isAdmin(req)) return res.redirect(303, '/admin/login');
    next();
  });

  admin.post('/logout', (req, res) => {
    auth.logout(res);
    res.redirect(303, '/');
  });

  admin.get('/', (req, res) => res.send(adminPages.list({ site: app.locals.site, events: db.allEvents().map((e) => ({ ...e, registrations: db.countRegistrations(e.id) })) })));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_MB * 1024 * 1024 },
  }).fields([{ name: 'cover', maxCount: 1 }, { name: 'program', maxCount: 1 }, { name: 'photos', maxCount: MAX_FILES }]);

  const formPage = (res, id, event, errors = []) =>
    res.send(adminPages.form({
      site: app.locals.site, id, event, errors, photos: id ? db.photos(id) : [], registrations: id ? db.countRegistrations(id) : 0, maxFiles: MAX_FILES, maxMb: MAX_MB,
    }));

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
            ? `Ogni file può pesare al massimo ${MAX_MB} MB.`
            : `Puoi caricare al massimo ${MAX_FILES} foto alla volta.`);
        }
        const fail = () => formPage(res.status(400), old?.id, { ...old, ...event }, errors);
        if (errors.length) return fail();

        // Si salvano tutti i file oppure nessuno.
        const saved = [];
        let obsolete;
        const store = async (method, uploads = []) => {
          const done = [];
          for (const u of uploads) {
            const file = await media[method](u);
            saved.push(file.name);
            done.push(file);
          }
          return done;
        };
        try {
          const [cover] = await store('saveImage', req.files?.cover);
          const [program] = await store('savePdf', req.files?.program);
          const photos = await store('saveImage', req.files?.photos);
          const removeIds = [req.body.remove_photos ?? []].flat().map(Number);
          const removed = old ? db.photos(old.id).filter((p) => removeIds.includes(p.id)) : [];
          db.save(old?.id, {
            ...event,
            cover: cover?.name ?? old?.cover,
            cover_width: cover?.width ?? old?.cover_width,
            cover_height: cover?.height ?? old?.cover_height,
            program: program?.name ?? (req.body.remove_program ? null : old?.program),
          }, { addPhotos: photos.map((p) => p.name), removePhotoIds: removed.map((p) => p.id) });
          obsolete = [
            ...removed.map((p) => p.file),
            cover && old?.cover,
            (program || req.body.remove_program) && old?.program,
          ];
        } catch (err) {
          await media.remove(saved);
          if (!(err instanceof MediaError)) throw err;
          errors.push(err.message);
          return fail();
        }
        await media.remove(obsolete);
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
    await media.remove([req.event.cover, req.event.program, ...files]);
    res.redirect(303, '/admin');
  });

  admin.get('/convegni/:id/iscritti', loadEvent, (req, res) =>
    res.send(adminPages.registrations({ site: app.locals.site, event: req.event, people: db.registrations(req.event.id) })));
  admin.get('/convegni/:id/iscritti.csv', loadEvent, (req, res) => {
    res.attachment(`iscritti-${req.event.slug}.csv`).type('text/csv').send(toCsv(db.registrations(req.event.id)));
  });
  admin.post('/convegni/:id/iscritti/:person/elimina', loadEvent, (req, res) => {
    db.removeRegistration(req.event.id, Number(req.params.person) || 0);
    res.redirect(303, `/admin/convegni/${req.event.id}/iscritti`);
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

  return { app, db, media };
}
