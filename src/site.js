// Testi e recapiti dell'azienda, ripresi dal sito precedente.
export const company = {
  email: 'info@meetingwords.it',
  phone: { label: '0823 437898', href: 'tel:+390823437898' },
  whatsapp: 'https://wa.me/393351051113',
  facebook: 'https://www.facebook.com/meetingandwords',
  instagram: 'https://www.instagram.com/_meetingwords_/',
  privacy: 'https://www.iubenda.com/privacy-policy/50689317',
  fad: 'https://www.formeeting.it/fad/index.fmp',
  vat: '02344190612',
  provider: '1037',
  offices: [
    { name: 'Sede operativa', address: 'Via Caudina, 20', city: 'Maddaloni (CE)' },
    { name: 'Sede operativa', address: 'Piazza Tasso', city: 'Sorrento (NA)' },
    { name: 'Sede legale', address: "Via Francesco d'Assisi, 37", city: '81024 Maddaloni (CE)' },
  ],
};

export const services = [
  {
    name: 'Congress planning',
    items: ['coordinamento scientifico, tecnico e logistico', 'ricerca della sede', 'linea grafica', 'assistenza amministrativa e finanziaria', 'ospitalità'],
  },
  {
    name: 'Accreditamento ECM',
    items: ['progettazione degli eventi formativi', 'accreditamento secondo le norme ministeriali', 'crediti assegnati direttamente ai professionisti sanitari'],
  },
  {
    name: 'Allestimenti',
    items: ['progettazione di sale', 'spazi espositivi e stand', 'scenografie e arredamenti', 'sedi storiche', 'luci e diffusione sonora', 'segnaletica e cartellonistica', 'addobbi floreali'],
  },
  {
    name: 'Comunicazione',
    items: ['campagne pubblicitarie', 'siti web', 'affissione di manifesti', 'gadget personalizzati', 'cataloghi', 'spazi pubblicitari', 'mailing'],
  },
];

export const history = [
  ['1996', 'Nasce Meeting & Words, per organizzare meeting e congressi su misura.'],
  ['2006', "L'azienda diventa Provider ECM."],
  ['2011', "Ottiene l'accreditamento provvisorio come Provider ECM nazionale."],
  ['2015', "L'accreditamento diventa definitivo: Provider nazionale standard n. 1037."],
];

export const clients = [
  'Abbott', 'Astellas', 'AstraZeneca', 'Bayer', 'Boehringer Ingelheim', 'Bristol-Myers Squibb', 'Camera di Commercio di Caserta',
  'Comune di Caserta', 'Condé Nast', 'Confesercenti', 'Daiichi Sankyo', 'Dompé', 'Foodation', 'Gilead', 'GlaxoSmithKline', 'Grünenthal',
  'INAIL', 'Juvecaserta', 'Magaldi Life', 'Named', 'Novartis', 'Novo Nordisk', 'O2life', 'P&G Pharmaceuticals', 'Pfizer',
  'Provincia di Caserta', 'Roche', 'Sanofi Aventis', 'TBWA',
];

/** Pagine del vecchio sito e il loro nuovo indirizzo. */
export const oldPages = {
  '/chi-siamo.html': '/chi-siamo',
  '/servizi.html': '/chi-siamo#servizi',
  '/contatti.html': '/contatti',
  '/lavora-con-noi.html': '/contatti',
  '/eventi.html': '/convegni',
  '/eventi-ecm.html': '/convegni',
  '/archivio.html': '/convegni',
  '/portfolio.html': '/convegni',
  '/virtual-meeting.html': company.fad,
  '/privacy-policy.html': company.privacy,
};
