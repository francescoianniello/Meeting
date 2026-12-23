# Meeting & Words

Nuovo sito di Meeting & Words: archivio di congressi, eventi e corsi ECM, area riservata per gestirli e pagina contatti. Sostituisce www.meetingwords.it.

## Avvio

Serve Node.js 22.13 o successivo.

```bash
npm install
cp .env.example .env   # poi imposta almeno ADMIN_PASSWORD
npm run import         # copia i convegni dal vecchio sito
npm start
```

Il sito è su http://localhost:3000, l'area riservata su http://localhost:3000/admin.

- `npm run dev` riavvia il server a ogni modifica
- `npm test` esegue i test

## Importazione dal vecchio sito

`npm run import` copia testi, locandine e programmi PDF nella cartella `DATA_DIR`. Funziona **solo finché il vecchio sito è online**: eseguilo prima di spegnerlo e conserva una copia della cartella. Si può ripetere, salta ciò che c'è già. I titoli scritti tutti in maiuscolo vengono riportati a maiuscole/minuscole normali (`scripts/titles.js`).

I vecchi indirizzi (`/eventi/...-189.html`, `/chi-siamo.html`...) rimandano alle pagine nuove.

Per gli eventi futuri l'importazione apre le iscrizioni sul nuovo sito, con le stesse tariffe. **Gli iscritti già raccolti dal vecchio sito non vengono copiati.**

## Iscrizioni agli eventi

Si attivano nella scheda del convegno, con tariffe, posti, ultimo giorno e istruzioni per il pagamento. Se sono indicati i crediti ECM, il modulo chiede anche i dati e le dichiarazioni ECM. Gli iscritti si vedono dalla colonna "Iscritti" dell'area riservata e si scaricano in un file CSV per Excel.

- Il pagamento non avviene sul sito: chi sceglie una quota riceve le istruzioni scritte nella scheda.
- Senza i valori `SMTP_*` le iscrizioni vengono salvate, ma non parte nessuna email.
- `DATA_DIR` contiene dati personali: proteggi i backup ed elimina gli iscritti quando non servono più.

## Contatti via email

Il sito mostra `CONTACT_EMAIL`. Per attivare anche il modulo compila i valori `SMTP_*` in `.env`, forniti dal gestore della casella email.

## Pubblicazione

Serve un hosting che esegua Node.js con un **disco persistente**: database, immagini e PDF stanno in `DATA_DIR` (GitHub Pages non è adatto). Imposta `NODE_ENV=production`, usa HTTPS e, dietro un proxy, `TRUST_PROXY=1`. Il proxy deve inoltrare l'header `Host` originale. Fai il backup di `DATA_DIR`.

## Struttura

- `src/site.js` recapiti, servizi, storia, clienti
- `src/app.js` pagine pubbliche, salvataggi, redirect
- `src/admin.js` pagine dell'area riservata
- `src/registrations.js` modulo di iscrizione, tariffe, file CSV
- `src/db.js`, `src/media.js`, `src/auth.js` database, file caricati, accesso
- `views/`, `public/` pagine pubbliche e stile

Strumenti: [Astryx](https://github.com/meta/astryx) per l'area riservata, [Hairline](https://github.com/lucasmarkes/hairline) per lo schedario nella pagina dei convegni, [Hallmark](https://github.com/Nutlope/hallmark) (in `.claude/skills`) come guida per il design.
