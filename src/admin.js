// Pagine dell'area riservata, composte con i componenti Astryx e generate sul server:
// i moduli sono normali moduli HTML e non serve JavaScript nel browser.
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Theme, defineTheme, generateThemeCSS } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Field } from '@astryxdesign/core/Field';
import { FormLayout } from '@astryxdesign/core/FormLayout';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Link } from '@astryxdesign/core/Link';
import { Section } from '@astryxdesign/core/Section';
import { Table } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { formatDates } from './dates.js';

const FONT = '"Archivo", system-ui, sans-serif';
const CRIMSON = '#b11739';
const theme = defineTheme({
  name: 'meeting-words',
  extends: neutralTheme,
  tokens: {
    '--color-accent': [CRIMSON, CRIMSON],
    '--color-on-accent': ['#ffffff', '#ffffff'],
    '--font-family-body': FONT,
    '--font-family-heading': FONT,
  },
});
export const themeCSS = Object.values(generateThemeCSS(theme)).filter((v) => typeof v === 'string').join('\n');

function page({ title, site, signedIn = true, width = 1100 }, ...children) {
  const body = h(Theme, { theme },
    signedIn && h(Section, { dividers: ['bottom'], paddingInline: 4, paddingBlock: 2 },
      h(HStack, { hAlign: 'between', vAlign: 'center', gap: 4 },
        h(HStack, { gap: 4, vAlign: 'center' },
          h(Link, { href: '/admin' }, h(Text, { weight: 'bold' }, site.name)),
          h(Link, { href: '/' }, 'Vai al sito')),
        h('form', { method: 'post', action: '/admin/logout' }, h(Button, { label: 'Esci', type: 'submit', variant: 'ghost' })))),
    h('main', { className: 'admin-main', style: { maxWidth: width } }, h(VStack, { gap: 6 }, ...children)));
  return `<!doctype html>
<html lang="it" data-theme="light">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${title} | Area riservata</title>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/vendor/astryx/reset.css">
  <link rel="stylesheet" href="/vendor/astryx/astryx.css">
  <link rel="stylesheet" href="/admin/theme.css">
  <link rel="stylesheet" href="/admin.css">
</head>
<body>${renderToStaticMarkup(body)}</body>
</html>`;
}

const errorBanner = (errors) => errors.length > 0
  && h(Banner, { status: 'error', title: errors.length === 1 ? errors[0] : 'Controlla questi campi', description: errors.length > 1 ? errors.join(' ') : undefined });

// Astryx ha campi propri per date e file, ma richiedono React nel browser:
// qui si usano quelli nativi dentro la sua cornice Field.
const nativeField = (label, input, description) =>
  h(Field, { label, inputID: input.name, description, descriptionID: `${input.name}-help` },
    h('input', { id: input.name, className: 'native-input', 'aria-describedby': description && `${input.name}-help`, ...input }));

const textField = (label, name, event, extra) => h(TextInput, { label, htmlName: name, value: String(event[name] ?? ''), ...extra });

export function login({ site, error }) {
  return page({ title: 'Accesso', site, signedIn: false, width: 420 },
    h(Heading, { level: 1 }, 'Area riservata'),
    errorBanner(error ? [error] : []),
    h('form', { method: 'post', action: '/admin/login' },
      h(FormLayout, null,
        h(TextInput, { label: 'Password', type: 'password', htmlName: 'password', value: '', autoComplete: 'current-password', hasAutoFocus: true }),
        h(Button, { label: 'Accedi', type: 'submit', variant: 'primary' }))),
    h(Link, { href: '/' }, `Torna al sito di ${site.name}`));
}

export function list({ site, events }) {
  const drafts = events.filter((e) => !e.published).length;
  return page({ title: 'Convegni', site },
    h(HStack, { hAlign: 'between', vAlign: 'center', gap: 4, wrap: 'wrap' },
      h(VStack, { gap: 1 },
        h(Heading, { level: 1 }, 'Convegni'),
        h(Text, { color: 'secondary' }, `${events.length} in archivio${drafts ? `, di cui ${drafts} in bozza` : ''}`)),
      h(Button, { label: 'Aggiungi convegno', href: '/admin/convegni/nuovo', variant: 'primary' })),
    h('div', { className: 'admin-events' }, h(Table, {
      data: events,
      idKey: 'id',
      hasHover: true,
      columns: [
        {
          key: 'cover', header: 'Locandina', width: { type: 'pixel', value: 110 },
          renderCell: (e) => e.cover && h('img', { className: 'admin-thumb', src: `/media/${e.cover}-s.webp`, alt: '', loading: 'lazy' }),
        },
        { key: 'title', header: 'Titolo', renderCell: (e) => h(Link, { href: `/admin/convegni/${e.id}`, hasUnderline: true }, e.title) },
        {
          key: 'registrations', header: 'Iscritti', width: { type: 'pixel', value: 90 },
          renderCell: (e) => (e.registrations || e.registration_open) ? h(Link, { href: `/admin/convegni/${e.id}/iscritti`, hasUnderline: true, label: `Iscritti a ${e.title}: ${e.registrations}` }, String(e.registrations)) : null,
        },
        { key: 'start_date', header: 'Data', width: { type: 'pixel', value: 180 }, renderCell: (e) => formatDates(e) },
        {
          key: 'published', header: 'Sul sito', width: { type: 'pixel', value: 110 },
          renderCell: (e) => h(Link, { href: `/convegni/${e.slug}`, label: `${e.published ? 'Vedi la pagina di' : 'Anteprima di'} ${e.title}` }, e.published ? 'Visibile' : 'Bozza'),
        },
      ],
      emptyState: h(EmptyState, { title: "Non c'è ancora nessun convegno", description: 'Aggiungi il primo con il pulsante in alto.' }),
    })));
}

export function form({ site, id, event, errors, photos, registrations = 0, maxFiles, maxMb }) {
  const title = id ? 'Modifica convegno' : 'Nuovo convegno';
  const images = 'image/jpeg,image/png,image/webp';
  return page({ title, site, width: 760 },
    h(Heading, { level: 1 }, title),
    errorBanner(errors),
    errors.length > 0 && h(Text, null, 'Se avevi scelto dei file, selezionali di nuovo.'),
    h('form', { method: 'post', encType: 'multipart/form-data', action: `/admin/convegni/${id ?? 'nuovo'}` },
      h(FormLayout, null,
        textField('Titolo', 'title', event),
        h('div', { className: 'admin-pair' },
          nativeField('Data di inizio', { name: 'start_date', type: 'date', required: true, defaultValue: event.start_date }),
          nativeField('Data di fine (facoltativa)', { name: 'end_date', type: 'date', defaultValue: event.end_date ?? '' })),
        h('div', { className: 'admin-pair' },
          textField('Orario (facoltativo)', 'time', event, { placeholder: '8:30' }),
          textField('Luogo (facoltativo)', 'place', event)),
        h('div', { className: 'admin-pair' },
          textField('Crediti ECM (facoltativo)', 'credits', event),
          textField('Codice ECM (facoltativo)', 'ecm_code', event)),
        h(TextArea, { label: 'Descrizione (facoltativa)', htmlName: 'description', rows: 12, value: event.description ?? '' }),
        h(Heading, { level: 2 }, 'Iscrizioni'),
        h(CheckboxInput, { label: 'Raccogli le iscrizioni sul sito', description: event.credits ? undefined : 'Se indichi i crediti ECM, il modulo chiede anche i dati e le dichiarazioni ECM.', htmlName: 'registration_open', value: Boolean(event.registration_open) }),
        h('div', { className: 'admin-pair' },
          nativeField('Ultimo giorno per iscriversi (facoltativo)', { name: 'registration_deadline', type: 'date', defaultValue: event.registration_deadline ?? '' }, 'Se è vuoto, si chiude il giorno di inizio.'),
          nativeField('Posti disponibili (facoltativo)', { name: 'capacity', type: 'number', min: 1, defaultValue: event.capacity ?? '' }, 'Se è vuoto, nessun limite.')),
        h(TextArea, { label: 'Tariffe (facoltative)', htmlName: 'fares', rows: 3, value: event.fares ?? '', placeholder: 'Quota intera: 549,00', description: 'Una per riga: nome, due punti, importo in euro. Per una quota gratuita scrivi 0.' }),
        h(TextArea, { label: 'Istruzioni per il pagamento (facoltative)', htmlName: 'payment_info', rows: 3, value: event.payment_info ?? '', description: 'Per esempio IBAN e causale. Chi si iscrive con una quota a pagamento le riceve dopo l\'iscrizione.' }),
        textField('Link esterno per iscriversi (facoltativo)', 'registration_url', event, {
          type: 'url', placeholder: 'https://', description: 'Se le iscrizioni si raccolgono su un altro sito. Sostituisce il modulo interno.',
        }),
        h(Heading, { level: 2 }, 'Immagini e programma'),
        event.cover && h('img', { className: 'admin-cover', src: `/media/${event.cover}-s.webp`, alt: 'Copertina attuale' }),
        nativeField(event.cover ? 'Sostituisci copertina' : 'Copertina', { name: 'cover', type: 'file', accept: images }, 'La locandina o una foto. JPG, PNG o WebP.'),
        nativeField(event.program ? 'Sostituisci programma' : 'Programma (facoltativo)', { name: 'program', type: 'file', accept: 'application/pdf' }, 'Un file PDF.'),
        event.program && h(HStack, { gap: 4, vAlign: 'center' },
          h(Link, { href: `/media/${event.program}.pdf` }, 'Apri il programma attuale'),
          h(CheckboxInput, { label: 'Rimuovi il programma', htmlName: 'remove_program', value: false })),
        photos.length > 0 && h(Field, { label: 'Foto caricate', inputID: 'photos-list', isGroupLabel: true, description: 'Seleziona quelle da eliminare.' },
          h('div', { id: 'photos-list', className: 'admin-photos' }, photos.map((p, i) =>
            h('label', { key: p.id },
              h('input', { type: 'checkbox', name: 'remove_photos', value: p.id }),
              h('img', { src: `/media/${p.file}-s.webp`, alt: `Foto ${i + 1}` }))))),
        nativeField('Aggiungi foto', { name: 'photos', type: 'file', multiple: true, accept: images }, `Fino a ${maxFiles} foto alla volta, ${maxMb} MB ciascuna.`),
        h(CheckboxInput, { label: 'Visibile sul sito', description: 'Se non è selezionato, il convegno resta in bozza.', htmlName: 'published', value: Boolean(event.published) }),
        h(HStack, { gap: 3, vAlign: 'center' },
          h(Button, { label: 'Salva convegno', type: 'submit', variant: 'primary' }),
          h(Button, { label: 'Annulla', href: '/admin', variant: 'ghost' })))),
    id && h(Card, null,
      h('details', null,
        h('summary', null, 'Elimina convegno'),
        h('form', { method: 'post', action: `/admin/convegni/${id}/elimina` },
          h(VStack, { gap: 3, paddingBlock: 3, hAlign: 'start' },
            h(Text, null, `Verranno eliminati anche la copertina, il programma, tutte le foto${registrations ? ` e i dati di ${registrations} ${registrations === 1 ? 'iscritto' : 'iscritti'}` : ''}. Non si può annullare.`),
            h(Button, { label: 'Elimina definitivamente', type: 'submit', variant: 'destructive' }))))));
}

export function registrations({ site, event, people }) {
  return page({ title: 'Iscritti', site },
    h(HStack, { hAlign: 'between', vAlign: 'center', gap: 4, wrap: 'wrap' },
      h(VStack, { gap: 1 },
        h(Heading, { level: 1 }, 'Iscritti'),
        h(Link, { href: `/admin/convegni/${event.id}`, hasUnderline: true }, event.title),
        h(Text, { color: 'secondary' }, `${formatDates(event)}, ${people.length}${event.capacity ? ` su ${event.capacity} posti` : people.length === 1 ? ' iscritto' : ' iscritti'}`)),
      people.length > 0 && h(Button, { label: 'Scarica per Excel (CSV)', href: `/admin/convegni/${event.id}/iscritti.csv`, variant: 'primary' })),
    h('div', { className: 'admin-people' }, h(Table, {
      data: people,
      idKey: 'id',
      columns: [
        { key: 'last_name', header: 'Nome', renderCell: (p) => `${p.last_name} ${p.first_name}` },
        { key: 'email', header: 'Contatti', renderCell: (p) => h(VStack, { gap: 0 }, h(Link, { href: `mailto:${p.email}` }, p.email), h(Text, { color: 'secondary' }, p.mobile)) },
        { key: 'fare_label', header: 'Tariffa', renderCell: (p) => p.fare_label ?? '' },
        {
          key: 'id', header: 'Elimina', width: { type: 'pixel', value: 130 },
          renderCell: (p) => h('details', null,
            h('summary', { 'aria-label': `Elimina ${p.first_name} ${p.last_name}` }, 'Elimina'),
            h('form', { method: 'post', action: `/admin/convegni/${event.id}/iscritti/${p.id}/elimina` },
              h(Button, { label: 'Conferma', type: 'submit', variant: 'destructive', size: 'sm' }))),
        },
      ],
      emptyState: h(EmptyState, { title: 'Ancora nessun iscritto', description: 'Le iscrizioni ricevute dal sito compariranno qui.' }),
    })));
}
