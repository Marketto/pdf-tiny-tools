# Schiaccia PDF (pdf-tiny-tools)

Web app statica che alleggerisce nel browser i PDF (ricomprimendo le immagini che contengono), le foto JPG e i video (ricodifica in HEVC o H.264 con qualità misurata). Le modalità si scambiano dal rullo nel titolo; la quarta, TUTTO, prende insieme PDF, foto e video di una cartella. Il verbo del titolo è un secondo rullo, Schiaccia → Cattura → Compila → Modifica: in Cattura (o dal pulsante della fotocamera), solo per PDF e JPG, fa da scanner con una schermata propria: scatto, angoli e lati proposti, raddrizzamento e pulizia della luce, pagine da sistemare, salvataggio. In Compila trasforma un modulo stampato (PDF o foto, anche direttamente da Cattura) in un PDF compilabile: trova righe, caselle ed etichette, propone i tipi dei campi, si prova e si salva. In Modifica cambia un PDF già fatto: testi (anche delle scansioni, letti con Tesseract) e immagini (spostare, ruotare, raddrizzare, separare più foto dentro un'immagine). Al primo avvio un giro con la mascotte spiega l'app; dopo un aggiornamento con funzioni nuove, un fumetto le presenta. Nessun server, nessuna build, nessun framework: quello che c'è nel repository è quello che viene pubblicato su GitHub Pages.

## Mappa

| File | Cosa contiene |
|---|---|
| `index.html` | Tutta l'app: markup, CSS e JavaScript in un file solo |
| `config.js` | Tutte le soglie e i parametri numerici (`window.CONFIG`), commentati con il requisito |
| `i18n/` | Tutti i testi: un file per lingua (`i18n/it.js`…, 42 lingue, `window.I18N`) e l'elenco `i18n/index.js`; se ne carica solo quella in uso |
| `motore.js` | Motore riusabile (R-APP-20): compressione di PDF, JPG e video, `window.Motore`; lo usa la pagina e lo usano altre app (SuriClean) |
| `scansione.js` | Scansione riusabile (R-APP-21): tutto il calcolo di Cattura (bordi, prospettiva, pieghe, ombre, orientamento), lettura delle parole a fasce (R-SCN-37), luce uniforme per l'OCR (R-SCN-38), display retroilluminati (R-SCN-47), Unisci per altre app (`unisciFoto`, R-SCN-48), zero barrato (`zeriBarrati`, R-SCN-49) e i motori di Tesseract, `window.Scansione`; lo usa la pagina e lo usa Kapibo (stesso dominio): non cambiare l'API senza aggiornare anche Kapibo |
| `sfondo.js` | Lavoro in secondo piano riusabile (R-APP-23): tono muto che tiene viva la pagina su Android e riquadro del lettore, `window.Sfondo`; lo usa la pagina e lo usa Kapibo |
| `engine.js` | Motore delle immagini di PDF e JPG, eseguito nei worker in parallelo (o nella pagina) |
| `compila.js` | Compila: ricerca dei campi, schermata e PDF compilabile; scaricato la prima volta che serve, parla con la pagina tramite `window.APP` |
| `modifica.js` | Modifica: testi e immagini di un PDF già fatto (lettura del contenuto, schermata, PDF modificato); scaricato la prima volta che serve, parla con la pagina tramite `window.APP` |
| `compila/` | Dati di Compila: parole chiave per lingua (`lingue/<sigla>.js`) ed elenchi per paese (`paesi/<sigla>.js`), scaricati solo quando servono |
| `sw.js` | Cache offline (service worker) |
| `manifest.webmanifest`, `icons/`, `favicon.ico` | Installazione come app |
| `vendor/` | pdf-lib, JSZip, Mediabunny (video), Tesseract (orientamento e testo delle scansioni) e pdf.js (pagine dei PDF in Compila), copiati così come sono: non modificarli. Si scaricano solo quando servono e restano sul dispositivo tra una versione e l'altra (R-APP-16) |
| `tools/` | Strumenti di sviluppo (controlli, prova nel browser, icone, `chiama.html` per provare le chiamate da altre app, R-APP-24) |
| `tests/` | Prove della logica pura senza browser (`node --test`, R-APP-22) |
| `.claude/` | Skill e agenti descritti sotto |
| `docs/` | Requisiti, architettura e guida al lavoro con gli agenti |

Cosa deve fare l'app: `docs/REQUISITI.md` (voci con codice `R-AREA-nn`). Come è fatta: `docs/ARCHITETTURA.md` (mappa sezione → funzioni → requisiti).

## Come cercare, spendendo poco

1. Requisito: `grep -n "R-SCN" docs/REQUISITI.md` (aree: PRI MOD CAR CMP JPG VID TUT SCN CPL EDT BEN LST SAV UI AUD I18N APP REL DOC).
2. Dove sta nel codice: tabella «Mappa del codice» in `docs/ARCHITETTURA.md`, poi `grep -n -- "---------- scansione" index.html` e leggi solo quella sezione.
3. Testi: `grep -n "chiave:" i18n/*.js` (una riga per lingua).
4. Non leggere `vendor/` né le parti SVG generate tra `<!-- mascot:… -->`.

## Smistamento: a chi tocca cosa

Prima di lavorare, guarda in quale riga cade la richiesta e usa la skill o l'agente indicato.

| La richiesta riguarda… | Usa |
|---|---|
| Testi, traduzioni, una lingua nuova | skill `traduzioni`; per rileggere una lingua, agente `traduttore` |
| Mascotte, icone, favicon, animazione di caricamento | skill `mascotte-e-icone` |
| Qualità o peso dei PDF, delle foto JPG o dei video, immagini non compresse, file che si rompono | agente `motore-pdf` |
| «Funziona ancora?», controllo prima di pubblicare | skill `verifica`; per un giro completo e un rapporto, agente `collaudo` |
| Nuova versione, tag, pubblicazione | skill `rilascio` |
| Layout, stile, suoni, installazione, cartelle, giro di benvenuto e novità | lavora direttamente su `index.html`, poi skill `verifica` |
| Compila: campi trovati male, tipi, parole di una lingua, elenchi di un paese | lavora su `compila.js` e `compila/`, poi skill `verifica` |
| Modifica: testi o immagini letti male, salvataggio del PDF modificato | lavora su `modifica.js`, poi skill `verifica` |
| Cattura: bordi, prospettiva, pieghe, ombre, orientamento, lettura del testo | lavora su `scansione.js` (API `window.Scansione` usata anche da Kapibo: non rinominare), poi skill `verifica` |

Se una richiesta tocca più righe, fai una cosa alla volta e chiudi sempre con `verifica`.

## Regole che valgono sempre

- **Niente build e niente dipendenze nel sito.** Non introdurre npm, bundler o CDN nell'app: le librerie stanno in `vendor/`. Le uniche dipendenze ammesse sono quelle di sviluppo in `tools/`. Unica eccezione: lo script degli annunci di Google AdSense (R-PRI-08), che per regola di Google non si può copiare.
- **Ogni testo visibile passa da `i18n/`**, in tutte le 42 lingue, con gli stessi segnaposto `{…}`. Mai stringhe scritte direttamente in `index.html` (fanno eccezione i testi italiani di riserva già presenti nel markup).
- **I file dell'utente non lasciano il dispositivo.** Nessuna chiamata di rete con contenuti o nomi dei file. L'unica telemetria ammessa sono le statistiche anonime di R-PRI-05 (GoatCounter, senza cookie, disattivabili); gli unici script di terzi sono gli annunci AdSense di R-PRI-08, nelle posizioni lì descritte e dentro le regole di Google (niente riquadri sopra lo schermo, niente timer, niente inviti a cliccare). Non aggiungerne altri senza una voce nei requisiti.
- **I file d'esempio del proprietario non si committano mai.** Foto, PDF e documenti che il proprietario manda per una prova restano fuori dal repository (nella cartella temporanea della sessione), anche quando servono per una prova automatica: le prove creano i loro file finti al volo. `.gitignore` blocca immagini, PDF, video e documenti (tranne le icone in `icons/`); non aggiungerli mai con `git add -f`.
- **Gli originali non si toccano** se non dopo la conferma esplicita già prevista (pulsante «Sovrascrivi gli originali»).
- **La mascotte ha una sola fonte**, `tools/mascot.mjs`. Non ritoccare a mano gli SVG dentro `index.html` o in `icons/`: si rigenerano.
- **Prima la documentazione, poi il codice.** Ogni richiesta del proprietario diventa prima una voce in `docs/REQUISITI.md` (nuovo codice o voce modificata) e, se cambia la struttura, il piano in `docs/ARCHITETTURA.md`; solo dopo si implementa, e alla fine si riallinea `ARCHITETTURA.md` a ciò che è stato fatto, con README e skill toccati. Una sola fonte per ogni informazione: rimanda invece di ripetere.
- **Scelte estetiche: prima le proposte.** Per colori, stile, mascotte, animazioni o musica nuove mostra al proprietario 2–4 proposte (schermate a larghezza telefono, PDF e JPG affiancate) e implementa solo quella scelta.
- **Novità per gli utenti:** una versione che aggiunge una funzione aggiunge anche la sua voce in `config.js` (`news`) con i due testi (R-BEN-03); le versioni di sole correzioni no.
- **Versionamento semantico**, sempre a tre cifre (`MAGGIORE.MINORE.CORREZIONE`); le regole sono nella skill `rilascio`.
- **I tag non si creano a mano**: basta cambiare `VERSION` (vedi skill `rilascio`).
- I percorsi nel sito sono relativi (l'app vive sotto `/pdf-tiny-tools/`).
- Commit e documentazione in italiano.

## Comandi

```bash
node tools/check-i18n.mjs      # controllo traduzioni, nessuna dipendenza
node --test tests/*.test.mjs   # prove della logica pura (R-APP-22), nessuna dipendenza
cd tools && npm install        # una volta sola, per i due comandi sotto
node tools/smoke-test.mjs      # prova nel browser: lingue, layout, compressione reale
node tools/motore-test.mjs     # prova motore.js da solo, come lo usa un'altra app
node tools/build-icons.mjs     # rigenera icone e disegni della mascotte
node tools/bench.mjs [nome]    # misura i tempi delle operazioni pesanti (prima/dopo)
python3 -m http.server 8000    # per provare l'app a mano
```

Se Playwright non trova il browser, indica l'eseguibile con `CHROMIUM_PATH=/percorso/di/chromium`.
