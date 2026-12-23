import { today } from './dates.js';

// Campi del modulo di iscrizione, nell'ordine in cui compaiono nella pagina e nel file CSV.
// group: 'person' sempre, 'ecm' solo per gli eventi con crediti, 'invoice' solo per quelli a pagamento.
export const FIELDS = [
  { group: 'person', name: 'first_name', label: 'Nome', required: true, autocomplete: 'given-name' },
  { group: 'person', name: 'last_name', label: 'Cognome', required: true, autocomplete: 'family-name' },
  { group: 'person', name: 'email', label: 'Email', type: 'email', required: true, autocomplete: 'email' },
  { group: 'person', name: 'mobile', label: 'Cellulare', type: 'tel', required: true, autocomplete: 'tel' },
  { group: 'ecm', name: 'tax_code', label: 'Codice fiscale', help: 'Se non hai un codice fiscale italiano, lascia vuoto.' },
  { group: 'ecm', name: 'date_of_birth', label: 'Data di nascita', type: 'date', required: true, autocomplete: 'bday' },
  { group: 'ecm', name: 'place_of_birth', label: 'Luogo di nascita', required: true },
  { group: 'ecm', name: 'qualification', label: 'Professione', required: true },
  { group: 'ecm', name: 'specialization', label: 'Specializzazione', required: true, help: 'Se non ne hai una, scrivi "nessuna".' },
  { group: 'ecm', name: 'institution', label: 'Ospedale o struttura', required: true, autocomplete: 'organization' },
  { group: 'ecm', name: 'address', label: 'Indirizzo', required: true, autocomplete: 'street-address' },
  { group: 'ecm', name: 'zip_code', label: 'CAP', required: true, autocomplete: 'postal-code' },
  { group: 'invoice', name: 'invoice_name', label: 'Intestatario' },
  { group: 'invoice', name: 'invoice_tax', label: 'Partita IVA o codice fiscale' },
  { group: 'invoice', name: 'invoice_address', label: 'Indirizzo completo' },
  { group: 'invoice', name: 'invoice_sdi', label: 'Codice destinatario (SDI) o PEC' },
];

/** Legge le tariffe scritte una per riga come "Nome: 549,00". Lancia un errore sulla prima riga sbagliata. */
export function parseFares(source) {
  return source.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = line.match(/^(.*\S)\s*:\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?\s*€?$/);
    if (!m) throw new Error(`Tariffa non valida: "${line}". Scrivi il nome, i due punti e l'importo, per esempio "Quota intera: 549,00".`);
    return { label: m[1], cents: Number(m[2].replaceAll('.', '')) * 100 + Number((m[3] ?? '').padEnd(2, '0')) };
  });
}

const money = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2 });
export const formatFare = ({ label, cents }) => `${label}: ${cents ? `${money.format(cents / 100)} €` : 'gratuita'}`;

/** 'open', 'closed', 'full' oppure null se il convegno non raccoglie iscrizioni sul sito. */
export function registrationStatus(event, count) {
  if (!event.registration_open || event.registration_url || !event.published) return null;
  if (today() > (event.registration_deadline || event.start_date)) return 'closed';
  return event.capacity && count >= event.capacity ? 'full' : 'open';
}

export function fieldsFor(event) {
  const groups = ['person'];
  if (event.credits) groups.push('ecm');
  if (parseFares(event.fares).some((f) => f.cents)) groups.push('invoice');
  return FIELDS.filter((f) => groups.includes(f.group));
}

const line = (v, max = 200) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function readRegistration(event, body, { isDate, isEmail }) {
  const values = {};
  const errors = [];
  for (const f of fieldsFor(event)) {
    values[f.name] = line(body[f.name]);
    if (f.required && !values[f.name]) errors.push(`Compila il campo "${f.label}".`);
  }
  if (values.email && !isEmail(values.email)) errors.push('Inserisci un indirizzo email valido.');
  if (values.mobile && !/^\+?[\d\s./-]{6,20}$/.test(values.mobile)) errors.push('Inserisci un numero di cellulare valido.');
  if (values.date_of_birth && (!isDate(values.date_of_birth) || values.date_of_birth >= today())) errors.push('Inserisci una data di nascita valida.');
  if (values.tax_code) {
    values.tax_code = values.tax_code.replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z]{6}[\dLMNP-V]{2}[A-EHLMPRST][\dLMNP-V]{2}[A-Z][\dLMNP-V]{3}[A-Z]$/.test(values.tax_code)) errors.push('Il codice fiscale non è valido.');
  }

  const fares = parseFares(event.fares);
  if (fares.length) {
    const fare = fares.find((f) => formatFare(f) === body.fare);
    if (fare) Object.assign(values, { fare_label: formatFare(fare), fare_cents: fare.cents });
    else errors.push('Scegli la tariffa.');
  }

  if (event.credits) {
    values.recruited = ['N', 'Y'].includes(body.recruited) ? body.recruited : '';
    values.recruited_company = values.recruited === 'Y' ? line(body.recruited_company) : '';
    values.formative_duty = body.formative_duty ? 'Y' : '';
    if (!values.recruited) errors.push('Indica se sei stato reclutato da un\'azienda.');
    if (values.recruited === 'Y' && !values.recruited_company) errors.push('Indica l\'azienda che ti ha reclutato.');
    if (!values.formative_duty) errors.push('Conferma la dichiarazione sull\'obbligo formativo.');
  }

  values.privacy = body.privacy ? 'Y' : '';
  values.marketing = body.marketing ? 'Y' : '';
  if (!values.privacy) errors.push('Per iscriverti devi accettare la privacy policy.');
  return { values, errors };
}

const COLUMNS = [
  ['Iscritto il', (r) => new Date(r.created_at).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })],
  ...FIELDS.map((f) => [f.label, (r) => r[f.name]]),
  ['Tariffa', (r) => r.fare_label],
  ['Reclutato', (r) => ({ Y: 'Sì', N: 'No' })[r.recruited]],
  ['Azienda reclutante', (r) => r.recruited_company],
  ['Obbligo formativo confermato', (r) => (r.formative_duty ? 'Sì' : '')],
  ['Consenso marketing', (r) => (r.marketing ? 'Sì' : 'No')],
];

/** CSV per Excel in italiano: separatore ";" e BOM per gli accenti. */
export function toCsv(registrations) {
  const cell = (value) => {
    let v = String(value ?? '');
    // Un testo che inizia così verrebbe eseguito da Excel come formula.
    if (/^[=+\-@\t\r]/.test(v) && !/^\+[\d\s./-]+$/.test(v)) v = `'${v}`;
    return `"${v.replaceAll('"', '""')}"`;
  };
  const rows = [COLUMNS.map(([name]) => name), ...registrations.map((r) => COLUMNS.map(([, read]) => read(r)))];
  return `\ufeff${rows.map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`;
}
