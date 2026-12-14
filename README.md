# Schiaccia PDF (e JPG, e video, e tutto insieme; e moduli da compilare)

Compressore di PDF a fumetti che gira tutto nel browser: carichi i PDF pieni di immagini, scegli la forza, salvi le versioni leggere. In tutte le modalità le forze sono tre: Carezza (predefinita: qualità alta, misure originali), Stretta (più leggera, misure originali) e Martellata (come Stretta, e in più riduce immagini, foto e video più grandi). I file non lasciano mai il dispositivo; l'app conta statistiche d'uso anonime e senza cookie (GoatCounter), disattivabili dalla riga in fondo alla pagina, e sul sito pubblicato mostra annunci di Google AdSense nella schermata di lavoro e in «3 · Salva», con il consenso gestito dal messaggio di Google (R-PRI-08). Alla prima apertura si accettano una volta le condizioni d'uso (strumento fornito «così com'è», rischio per la qualità e i contenuti, responsabilità dell'utente); condizioni, privacy e licenze delle librerie sono sempre in fondo alla pagina (R-PRI-06/07).

- **PDF**: ricomprime in JPEG le immagini dentro il documento; testo, link e pagine restano come sono.
- **JPG**: toccando la parola «PDF» nel titolo, che ruota come un rullo, l'app passa alle foto: le foto si ricomprimono con la forza scelta, e data, luogo e profilo colore restano sempre. Con «Rendi nitide le foto sfocate» l'app misura la sfocatura di ogni foto e corregge solo quelle sfocate o mosse, ricavando la forma della sfocatura (R-JPG-04); in Cattura lo stesso passaggio è automatico sulle pagine sfocate (R-SCN-55).
- **Video**: un altro giro del rullo porta ai video (MP4, MOV, M4V; anche WebM e MKV, salvati come MP4). Come per PDF e foto si preme subito «Schiaccia!»: per ogni video l'app legge codifica e bitrate, stima la compressione giusta e la verifica misurando quanto il risultato somiglia all'originale (i video corti li prova interi, quelli lunghi su qualche spezzone); la forza decide la qualità minima (97% o 95% di somiglianza), poi ricodifica in HEVC o H.264 lasciando invariati i fotogrammi al secondo e, salvo in Martellata (dove oltre il Full HD si scende a 1080p), la risoluzione. Le misure fatte restano salvate sul dispositivo (solo i numeri, non i video): ricomprimendo gli stessi video non si rimisura. Serve un browser che sappia codificare video (Chrome, Edge, Safari aggiornati); i video HDR restano come sono. I video grandi vengono scritti a pezzi su disco, in una cartella privata del browser che l'app svuota da sola (al più tardi alla riapertura), così non riempiono la memoria del telefono.
- **Tutto**: il quarto giro del rullo prende insieme PDF, foto JPG e video di una cartella (gli altri file si saltano e si contano). Un solo livello vale per tutti i tipi, e «Regola per tipo» permette di cambiarne uno solo; prima si schiacciano PDF e foto, poi i video, con le stesse regole delle loro modalità. Ha un aspetto olografico, con colori che si muovono come un gas.
- **Pausa**: durante la compressione una schermata mostra l'avanzamento; si può annullare o mettere in pausa. Un lavoro in pausa (anche quando si cambia modalità) resta sul dispositivo con i file già pronti: alla riapertura l'app lo propone da riprendere o eliminare.
- **Cattura**: toccando il verbo del titolo («Schiaccia → Cattura → Compila → Modifica») o il pulsante della fotocamera si passa a una schermata per fotografare fogli. L'app propone da sola angoli e curvatura dei lati (con un reticolato che mostra il raddrizzamento), raddrizza e pulisce la luce, gira la pagina perché il testo si legga dritto nella sua lingua (con Tesseract, sul dispositivo, scaricato al primo uso) e raddrizza le righe storte. Il PDF salvato ha il testo selezionabile e ricercabile (si può spegnere); i dati della lingua, 0,7–3 MB, si scaricano solo la prima volta che servono. Gli angoli si agganciano al bordo del foglio e, se un lato lascia vedere lo sfondo, si corregge da solo; le pagine si ruotano, si rifanno, si spostano, si eliminano e hanno uno stile (Documento, Bianco e nero, Colore) comune o proprio. In PDF si salvano in un unico file, in JPG una foto per pagina. Al telefono la schermata è a tre passi, al computer una griglia di schede. Non c'è per i video.
- **Compila**: un altro giro del verbo trasforma un modulo stampato (un PDF, una foto o le pagine appena fatte in Cattura) in un PDF compilabile. L'app trova da sola righe, puntini, caselle e caselle in fila, legge le etichette accanto (testo del PDF o Tesseract) e propone nome e tipo di ogni campo: testo, numero, data, lista (anche province e altri elenchi pronti), casella, firma. I campi si correggono, si spostano e si aggiungono; con «Prova» si compila nell'app; poi si salvano due file separati, il modello vuoto e la prova compilata. Le parole che dicono il tipo di un campo ci sono per tutte le 39 lingue; elenchi e caselle fisse (codice fiscale, CAP…) per i paesi più comuni. Se Cattura vede che le pagine sono un modulo, propone «Rendi compilabile».
- **Modifica**: il quarto giro del verbo apre un PDF già fatto (o una foto) per cambiarlo. I testi si cambiano, si spostano, si tolgono e se ne aggiungono, con carattere (anche quello originale), corpo, colore, grassetto e corsivo; nelle scansioni le righe si leggono con Tesseract e si riscrivono sopra la carta. Le immagini si spostano, si ingrandiscono, si ruotano, si raddrizzano (con l'algoritmo di Cattura) e, se un'immagine contiene più foto, «Separa» le stacca una per una, dritte. Annulla e Rifai, anteprima vera della pagina, lavoro ripreso se l'app si chiude.
- **Benvenuto**: al primo avvio la mascotte fa un giro di cinque fumetti; dopo un aggiornamento con funzioni nuove le presenta una volta. Si può saltare e si rivede dal fondo della pagina.
- **Colori**: tema scuro automatico col telefono scuro, alto contrasto con «Aumenta contrasto», colori per daltonici dal fondo della pagina. Se la tocchi, la mascotte risponde in un fumetto.
- Funziona su file singoli, su più file o su una cartella intera (sottocartelle comprese).
- Con un solo file si salva con nome o si sovrascrive l'originale; con più file si salva in un'altra cartella mantenendo la struttura, accanto agli originali con un prefisso o un suffisso, oppure si sovrascrive, sempre dopo conferma. Scrivere nelle cartelle richiede Chrome o Edge da computer; altrove si scarica il file o uno ZIP.
- Si installa come app su Android e iPhone e funziona anche senza rete dopo la prima apertura. Su Android può continuare a lavorare mentre usi altre app, con l'avanzamento nella tendina delle notifiche e un avviso alla fine; su iPhone il lavoro si ferma finché non torni nell'app.

## Lingue

L'interfaccia sceglie da sola la lingua del browser e si può cambiare dal menu in alto; la scelta viene ricordata. Sono disponibili: italiano, inglese, cinese, hindi, spagnolo, francese, arabo, bengalese, portoghese, russo, urdu, indonesiano, tedesco, giapponese, coreano e turco, e tutte le altre lingue europee: albanese, bielorusso, bosniaco, bulgaro, ceco, croato, danese, estone, finlandese, greco, irlandese, islandese, lettone, lituano, macedone, maltese, norvegese, olandese, polacco, rumeno, serbo, slovacco, sloveno, svedese, ucraino e ungherese (39 in tutto). Se la lingua del browser non è tra queste, si usa l'inglese.

I testi stanno in `i18n/`, un file per lingua: l'app scarica solo quello della lingua in uso. Per aggiungere una lingua basta copiare un file, cambiare la sigla, tradurre i valori e aggiungerla all'elenco `i18n/index.js`.

## Installazione

- **Android (Chrome):** apri la pagina, menu ⋮, «Aggiungi a schermata Home» / «Installa app».
- **iPhone (Safari):** apri la pagina, Condividi, «Aggiungi alla schermata Home».

## Librerie incluse

[pdf-lib](https://github.com/Hopding/pdf-lib) 1.17.1 (MIT), [JSZip](https://github.com/Stuk/jszip) 3.10.1 (MIT o GPLv3), [Mediabunny](https://github.com/Vanilagy/mediabunny) 1.59.1 (MPL-2.0), [Tesseract.js](https://github.com/naptha/tesseract.js) 7.0.0 (Apache-2.0) e [pdf.js](https://github.com/mozilla/pdf.js) 4.10.38 (Apache-2.0), in `vendor/`. Si scaricano solo quando servono e restano sul dispositivo.

## Sviluppo

Il sito non ha build né dipendenze: si modifica e si apre. Per provarlo in locale basta `python3 -m http.server` nella cartella del progetto.

- [`docs/REQUISITI.md`](docs/REQUISITI.md): cosa deve fare l'app, secondo le decisioni prese finora.
- [`docs/ARCHITETTURA.md`](docs/ARCHITETTURA.md): come funziona la compressione e come è organizzato il codice.
- [`docs/AGENTI.md`](docs/AGENTI.md): come lavorare al progetto con un agente di programmazione (skill, agenti, strumenti).
- `node tools/check-i18n.mjs` controlla le traduzioni; `node --test tests/*.test.mjs` prova i calcoli senza browser; `node tools/smoke-test.mjs` prova l'app in un browser vero; `node tools/motore-test.mjs` prova da solo `motore.js`, il motore di compressione riusabile da altre app (per esempio SuriClean).

## Pubblicazione

Ogni push su `main` controlla le traduzioni e pubblica il sito su GitHub Pages tramite `.github/workflows/pages.yml`. Cambiare il numero in `VERSION` crea il tag corrispondente. Serve una sola impostazione iniziale: in **Settings → Pages**, alla voce «Source», scegliere **GitHub Actions**.

## Usare Schiaccia da un'altra app

Un'altra app può chiedere a Schiaccia di schiacciare, catturare, compilare o modificare, passandogli i file:
- con un indirizzo: `…/pdf-tiny-tools/?fai=schiaccia&tipo=pdf&forza=2&da=<indirizzo del file>&avvia=1`;
- con i messaggi tra finestre (`postMessage`), ricevendo indietro i file alleggeriti;
- con «Condividi» di Android e «Apri con» del computer, per l'app installata.

Una pagina web non può leggere un percorso del disco: si passa il file stesso o un indirizzo web. Il protocollo completo è in `docs/ARCHITETTURA.md` («Chiamate da altre app»); `tools/chiama.html` è una pagina di prova.

## Licenza

Il codice dell'app è distribuito con licenza MIT (`LICENSE`). Le librerie in `vendor/` hanno ciascuna la propria licenza, elencata sopra.
