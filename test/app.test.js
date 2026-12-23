import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { formatDates } from '../src/dates.js';
import { tidyTitle, tidyPlace } from '../scripts/titles.js';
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
  const f = (start_date, end_date) => formatDates({ start_date, end_date });
  assert.equal(f('2025-03-10', null), '10 marzo 2025');
  assert.equal(f('2025-03-10', '2025-03-10'), '10 marzo 2025');
  assert.equal(f('2025-03-10', '2025-03-11'), '10 e 11 marzo 2025');
  assert.equal(f('2025-03-10', '2025-03-12'), 'dal 10 al 12 marzo 2025');
  assert.equal(f('2026-05-08', '2026-09-11'), "dall'8 maggio all'11 settembre 2026");
  assert.equal(f('2026-12-31', '2027-01-01'), '31 dicembre 2026 e 1 gennaio 2027');
});

test('i titoli importati cambiano solo maiuscole e accenti', () => {
  assert.equal(tidyTitle("ATTUALITA' IN MEDICINA TERRITORIALE", 1), 'Attualità in medicina territoriale');
  assert.equal(tidyTitle('LA GERIATRIA NELLE RSA', 1), 'La geriatria nelle RSA');
  assert.equal(tidyTitle('La Breast Unit oggi', 1), 'La Breast Unit oggi');
  assert.equal(tidyPlace('HOTEL PLAZA, CASERTA'), 'Hotel Plaza, Caserta');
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
  assert.doesNotMatch(await (await get('/convegni')).text(), /Città/);

  // pubblica, cambia copertina, elimina una foto
  const [first] = ctx.db.photos(e.id);
  await post(`/admin/convegni/${e.id}`, await form({ title: '<b>Nuovo</b>', published: '1', remove_photos: String(first.id) }, { cover: [img] }));
  assert.equal(media(), 4);
  assert.notEqual(ctx.db.byId(e.id).cover, e.cover);
  const html = await (await get('/convegni')).text();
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
    await form({ registration_url: 'javascript:alert(1)' }),
    await form({}, { program: [img] }),
    await form({}, { cover: [img], program: [Buffer.from('%PDF-1.4')], photos: [Buffer.from('x')] }),
    await form({}, { cover: [img], photos: [Buffer.from('non immagine')] }),
    await form({}, { photos: [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')] }),
    await form({}, { photos: Array(21).fill(img) }),
    await form({}, { photos: [Buffer.alloc(16 * 1024 * 1024)] }),
  ]) assert.equal((await post('/admin/convegni/nuovo', body)).status, 400);
  assert.equal(ctx.db.allEvents().length, 0);
  assert.equal(media(), 0);
});

test('programma PDF, iscrizioni e ricerca', async () => {
  const pdf = Buffer.from('%PDF-1.4 prova');
  await post('/admin/convegni/nuovo', await form({ published: '1', start_date: '2999-01-01', place: 'Caserta', registration_url: 'https://example.com/i' }, { program: [pdf] }));
  await post('/admin/convegni/nuovo', await form({ published: '1', title: 'Passato', registration_url: 'https://example.com/i' }));
  const [next, past] = ctx.db.allEvents();
  const page = await (await get(`/convegni/${next.slug}`)).text();
  assert.match(page, /https:\/\/example\.com\/i/);
  assert.equal((await get(page.match(/\/media\/[\w-]+\.pdf/)[0])).headers.get('content-type'), 'application/pdf');
  assert.doesNotMatch(await (await get(`/convegni/${past.slug}`)).text(), /example\.com\/i/);

  const search = async (qs) => (await (await get(`/convegni?${qs}`)).text()).match(/class="poster"/g)?.length ?? 0;
  assert.equal(await search(''), 2);
  assert.equal(await search('q=citta+CASERTA'), 1);
  assert.equal(await search('anno=2025'), 1);
  assert.equal(await search('anno=2025&q=caserta'), 0);
  assert.equal(await search('anno[]=x&q[]=y'), 2);

  await post(`/admin/convegni/${next.id}`, await form({ published: '1', remove_program: 'on' }));
  assert.equal(ctx.db.byId(next.id).program, null);
  assert.equal(media(), 0);
  for (const e of [next, past]) await post(`/admin/convegni/${e.id}/elimina`, '');
});

test('i vecchi indirizzi portano alle pagine nuove', async () => {
  const id = ctx.db.save(null, { title: 'Vecchio', start_date: '2024-01-01', published: 1 }, { legacyId: 189 });
  const to = async (url) => {
    const res = await get(url);
    return [res.status, res.headers.get('location')];
  };
  assert.deepEqual(await to('/eventi/la-responsabilita-medica-189.html'), [301, '/convegni/vecchio']);
  assert.deepEqual(await to('/eventi-ecm/la-responsabilita-medica-189.html'), [301, '/convegni/vecchio']);
  assert.deepEqual(await to('/chi-siamo.html'), [301, '/chi-siamo']);
  assert.equal((await get('/eventi/mai-visto-999.html')).status, 404);
  assert.match(await (await get('/sitemap.xml')).text(), /\/convegni\/vecchio</);
  for (const page of ['/', '/chi-siamo', '/contatti', '/contatti?evento=vecchio']) assert.equal((await get(page)).status, 200);
  ctx.db.remove(id);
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
