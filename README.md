# Meeting

Sito di Meeting Group: archivio dei convegni organizzati, area riservata per gestirli e pagina contatti.

## Avvio

Serve Node.js 22.13 o successivo.

```bash
npm install
cp .env.example .env   # poi imposta almeno ADMIN_PASSWORD
npm start
```

Il sito è su http://localhost:3000, l'area riservata su http://localhost:3000/admin.

- `npm run demo` aggiunge convegni di esempio a un archivio vuoto
- `npm run dev` riavvia il server a ogni modifica
- `npm test` esegue i test

## Contatti via email

Con `CONTACT_EMAIL` il sito mostra l'indirizzo. Per attivare anche il modulo compila i valori `SMTP_*` in `.env`, forniti dal gestore della casella email.

## Pubblicazione

Serve un hosting che esegua Node.js con un **disco persistente**: database e immagini stanno in `DATA_DIR` (GitHub Pages non è adatto). Imposta `NODE_ENV=production`, usa HTTPS e, dietro un proxy, `TRUST_PROXY=1`. Il proxy deve inoltrare l'header `Host` originale. Fai il backup di `DATA_DIR`.

## Struttura

- `src/app.js` pagine e area riservata
- `src/db.js` database SQLite
- `src/images.js` ridimensionamento e salvataggio immagini
- `src/auth.js` accesso admin
- `views/`, `public/` pagine e stile
