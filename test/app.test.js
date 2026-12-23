import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createApp, formatDates } from '../src/app.js';
import { loadConfig } from '../src/config.js';

let base, server, ctx, dir, cookie;
const sent = [];
let mailFails = false;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meeting-'));
  const config = loadConfig({ ADMIN_PASSWORD: 'password-di-prova', CONTACT_EMAIL: 'info@example.com', DATA_DIR: dir });
  ctx = createApp(config, {
    mailer: { sendMail: async (m) => { if (mailFails) throw new Error('smtp'); sent.push(m); } },
  });
  await new Promise((ok) => { server = ctx.app.listen(0, ok); });
  base = `http://localhost:${server.address().port}`;
});
after(() => {
  server.close();
  server.closeAllConnections();
  ctx.db.close();
  fs.rmSync(dir, { recursive: true });
});

const get = (url, headers = {}) => fetch(base + url, { headers, redirect: 'manual' });
const post = (url, body, headers = {}) =>
  fetch(base + url, { method: 'POST', body, redirect: 'manual', headers: { origin: base, ...(cookie && { cookie }), ...headers } });
const media = () => { try { return fs.readdirSync(path.join(dir, 'media')).length; } catch { return 0; } };
async function form(fields, files = {}) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ title: 'Città & salute', start_date: '2025-03-10', description: 'Testo', ...fields })) f.append(k, v);
  for (const [k, list] of Object.entries(files)) for (const b of list) f.append(k, new Blob([b]), 'a.png');
  return f;
}
const png = () => sharp({ create: { width: 40, height: 30, channels: 3, background: 'red' } }).png().toBuffer();

test('senza password valida il server non parte', () => {
  assert.throws(() => loadConfig({}));
  assert.throws(() => loadConfig({ ADMIN_PASSWORD: 'corta' }));
});

test('date in italiano', () => {
  assert.equal(formatDates({ start_date: '2025-03-10', end_date: null }), '10 marzo 2025');
  assert.match(formatDates({ start_date: '2025-03-10', end_date: '2025-03-12' }), /^10.12 marzo 2025$/);
});

test("l'area admin richiede l'accesso", async () => {
  assert.equal((await get('/admin')).headers.get('location'), '/admin/login');
  assert.equal((await post('/admin/convegni/nuovo', await form({}))).headers.get('location'), '/admin/login');
  assert.equal((await get('/admin', { cookie: `meeting_admin=${Date.now() + 1e6}.abc` })).status, 303);
  assert.equal(ctx.db.allEvents().length, 0);
  assert.equal((await post('/admin/login', new URLSearchParams({ password: 'sbagliata' }))).status, 401);
  const ok = await post('/admin/login', new URLSearchParams({ password: 'password-di-prova' }));
  cookie = ok.headers.get('set-cookie').split(';')[0];
  assert.equal((await get('/admin', { cookie })).status, 200);
});

test('POST da altri siti rifiutate', async () => {
  const refused = await post('/admin/logout', '', { origin: 'https://evil.example' });
  assert.equal(refused.status, 403);
  assert.match(await refused.text(), /Richiesta non valida/);
  assert.equal((await post('/admin/logout', '', { origin: 'null' })).status, 403);
});

test('ciclo di vita di un convegno', async () => {
  const img = await png();
  assert.equal((await post('/admin/convegni/nuovo', await form({}, { cover: [img], photos: [img, img] }))).status, 303);
  const [e] = ctx.db.allEvents();
  assert.equal(e.slug, 'citta-salute');
  assert.equal(media(), 6);

  // bozza: nascosta al pubblico, visibile all'admin
  assert.equal((await get('/convegni/citta-salute')).status, 404);
  assert.equal((await get('/convegni/citta-salute', { cookie })).status, 200);
  assert.doesNotMatch(await (await get('/')).text(), /Città/);

  // pubblica, cambia copertina, elimina una foto
  const [first] = ctx.db.photos(e.id);
  await post(`/admin/convegni/${e.id}`, await form({ title: '<b>Nuovo</b>', published: '1', remove_photos: String(first.id) }, { cover: [img] }));
  assert.equal(media(), 4);
  assert.notEqual(ctx.db.byId(e.id).cover, e.cover);
  const html = await (await get('/')).text();
  assert.match(html, /&lt;b&gt;Nuovo/);
  assert.match(html, /citta-salute/);
  assert.equal((await get(`/media/${ctx.db.byId(e.id).cover}.webp`)).headers.get('content-type'), 'image/webp');

  await post(`/admin/convegni/${e.id}/elimina`, '');
  assert.equal(ctx.db.allEvents().length, 0);
  assert.equal(media(), 0);
});

test('dati e immagini non validi non lasciano residui', async () => {
  const img = await png();
  for (const body of [
    await form({ title: '' }),
    await form({ start_date: '2025-02-31' }),
    await form({ end_date: '2025-01-01' }),
    await form({}, { cover: [img], photos: [Buffer.from('non immagine')] }),
    await form({}, { photos: [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')] }),
    await form({}, { photos: Array(21).fill(img) }),
    await form({}, { photos: [Buffer.alloc(16 * 1024 * 1024)] }),
  ]) assert.equal((await post('/admin/convegni/nuovo', body)).status, 400);
  assert.equal(ctx.db.allEvents().length, 0);
  assert.equal(media(), 0);
});

test('modulo contatti', async () => {
  const send = (o) => post('/contatti', new URLSearchParams({ name: 'Anna', email: 'anna@example.com', message: 'Ciao', ...o }));
  assert.equal((await send({})).headers.get('location'), '/contatti?inviato');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'info@example.com');
  assert.equal(sent[0].replyTo.address, 'anna@example.com');
  assert.equal((await send({ email: 'a@b.it,c@d.it' })).status, 400);
  await send({ website: 'spam' });
  assert.equal(sent.length, 1);
  mailFails = true;
  const failed = await send({ message: 'da conservare' });
  assert.equal(failed.status, 502);
  assert.match(await failed.text(), /da conservare/);
});
