/* Soglie e parametri dell'app, tutti qui (R-DOC-03). Ogni valore dice a quale requisito si riferisce (docs/REQUISITI.md).
   Cambiando un numero cambia il comportamento: dopo, esegui la skill `verifica`. Le frazioni sono «quanto del peso originale». */
window.CONFIG = {
  /* i tre livelli di forza, uguali in tutte le modalità (R-CMP-01); Carezza è il predefinito. I sottotitoli prendono i numeri da qui.
     pdf: qualità JPEG e lato lungo massimo in pixel delle immagini ricompresse (R-CMP-04)
     jpg: qualità JPEG e lato lungo massimo delle foto, 0 = misure originali (R-JPG-01)
     video: qualità minima (SSIM sulla luminosità) e riquadro massimo [lato lungo, lato corto], 0 = risoluzione originale (R-VID-06/23) */
  levels: {
    soft: { pdf: { q: 0.68, max: 4000 }, jpg: { q: 0.82, side: 0 }, video: { ssim: 0.97, box: 0 } },
    mid: { pdf: { q: 0.5, max: 4000 }, jpg: { q: 0.68, side: 0 }, video: { ssim: 0.95, box: 0 } },
    hard: { pdf: { q: 0.5, max: 1800 }, jpg: { q: 0.68, side: 2048 }, video: { ssim: 0.95, box: [1920, 1080] } }
  },
  pdf: {
    /* un'immagine dentro il PDF si sostituisce solo se la nuova pesa meno di questa frazione della vecchia (R-CMP-02) */
    imageKeep: 0.95,
    /* il PDF intero conta come alleggerito sotto questa frazione del peso originale (R-CMP-03) */
    fileKeep: 0.98
  },
  jpg: {
    /* la foto conta come alleggerita sotto questa frazione del peso originale (R-CMP-03) */
    fileKeep: 0.98
  },
  video: {
    /* il video si ricodifica solo se stima e risultato stanno sotto questa frazione del peso originale (R-VID-07) */
    fileKeep: 0.9,
    /* l'audio passa ad AAC solo se fa risparmiare almeno questa frazione del file (R-VID-08), al bitrate qui sotto */
    audioGain: 0.05,
    aacBitrate: 160000,
    /* scarto rapido: sotto questi bit per pixel e fotogramma il video è già leggero, niente codifiche di prova (R-VID-21) */
    lightBpp: { avc: 0.035, other: 0.05 },
    /* tentativi (R-VID-04): frazione minima e massima del bitrate d'origine; ci si ferma quando un punto promosso e uno bocciato
       distano meno di fstep, o quando il punto promosso più leggero supera la soglia di meno di near; slope = quanto sale la qualità
       (SSIM) a ogni raddoppio del bitrate diviso ln 2, per stimare il salto; al massimo maxSteps tentativi sugli spezzoni */
    search: { fmin: 0.035, fmax: 0.85, fstep: 1.45, near: 0.006, slope: 0.02, maxSteps: 6 },
    /* primo tentativo mirato (R-VID-04): il minore tra bit per pixel e fotogramma (bpp, per HEVC) e una frazione del bitrate d'origine
       secondo la sua codifica (modern = HEVC/VP9/AV1, avc = H.264, old = le altre); hi vale per qualità ≥ hiFrom, lo per le altre;
       con H.264 in uscita i valori si moltiplicano per avcMul */
    guess: { hiFrom: 0.965, bpp: { hi: 0.06, lo: 0.04 }, ratio: { hi: { modern: 0.7, avc: 0.45, old: 0.3 }, lo: { modern: 0.5, avc: 0.32, old: 0.22 } }, avcMul: 1.5 },
    /* video corti (R-VID-04): fino a shortSecs secondi si prova il video intero, al massimo wholeTries volte, misurando wholeFrames fotogrammi */
    shortSecs: 20, wholeTries: 4, wholeFrames: 6,
    /* margine sul bitrate trovato, perché la qualità reale non scenda sotto la soglia (R-VID-06) */
    planMargin: 1.05,
    /* video grandi (R-VID-14): soglia sicura = memoria del dispositivo × memPerGbMB, al massimo maxMB; se la memoria non è nota, defaultMB */
    safe: { memPerGbMB: 128, maxMB: 1024, defaultMB: 300 }
  },
  scan: {
    ocrIdleMs: 60000,      // R-APP-17: dopo quanto tempo senza usarli si spengono i motori di Tesseract
    display: { side: 400, luce: 110, sat: 45, verde: 25, rosso: 10, minPx: 150, largo: 1.6, pieno: .3, outW: 1400, soglia: .8, segmenti: 70 }, // R-SCN-47: display retroilluminato
    zeri: { vita: .11, lato: .4 }, // R-SCN-49: zero barrato letto 8 (senza «vita»), 9 o 6 (lato pieno)
    uniMax: 2400,        // R-SCN-48: lato massimo di ogni foto preparata in unisciFoto (basta per il testo, molto più veloce)
    sideSureConf: 4,     // R-SCN-41: sotto questa fiducia dell'OSD il verso di una pagina coricata lo decide una lettura vera
    sideReadW: 1000,     // R-SCN-41: larghezza della fascia letta per la prova del verso
    orientMs: 25000,       // R-SCN-39: attesa massima della domanda sull orientamento, poi la pagina va avanti dritta
    /* bordi dai lati dritti (R-SCN-31), tutto su una copia con il lato lungo di size px (misure in px di quella copia):
       - contorno = pendenza oltre minGrad; si prendono le lines rette più forti; gli angoli possono uscire dalla foto fino a outside,
         il foglio occupa almeno minArea della foto;
       - punteggio di un lato: perde miss per ogni tratto senza contorno, unseen per ogni tratto fuori dalla foto, cont per ogni tratto
         oltre il quale il foglio continua (entro contReach della foto: carta al più contPaper più scura di quella dentro, senza colori
         oltre growSat, con tratti più scuri di contInk);
       - dei keep quadrilateri migliori ogni lato si sposta fino a sideRange della profondità, inclinandosi di ±sideTilt px, dove il
         punteggio sale: in fuori solo su carta con scritte (colori sotto paperSat), in dentro solo se fuori restano tratti scuri in meno
         di cutInk dei punti;
       - un lato con contorno sotto trimFrom passa dove finisce il contorno di un lato vicino, se manca almeno trimMin prima dell'angolo,
         ruotando fino a trimTurn gradi perché fuori restino tratti scuri in meno di trimInk dei punti;
       - cornice: un lato va sul contorno esterno parallelo entro frame della profondità se ha almeno frameSup di contorno e la striscia
         in mezzo ha colori oltre frameSat;
       - alla fine i lati rientrano di inset px e si curvano solo se così il contorno sotto di loro cresce di almeno curveGain;
       - bordi della maschera (R-SCN-09/28): punteggio × segBias (× segGoodBias se ogni lato ha almeno segGood di contorno); vincono anche
         se contengono quelli dei lati dritti e ogni loro lato ha almeno segMin di contorno;
       - pagina finita: lo sfondo scuro (sotto cleanDark, senza colore) attaccato ai bordi entro cleanBand diventa bianco; se la carta è
         chiara (luce almeno cleanPaper), da ogni lato le righe di bordo con più di cleanRow di pixel fuori dalla carta (sotto cleanShade
         della sua luce o colorati oltre cleanSat: legno, ombra di un bordo arricciato) diventano carta fino alla prima pulita (R-SCN-35) */
    /* immagini che sono già una scansione (R-SCN-33): se almeno share del contorno (fascia del 2%) è carta chiara (tutti i canali
       almeno white, differenza tra i canali al massimo sat), la pagina è l'immagine intera */
    flat: { share: 0.97, white: 215, sat: 30 },
    /* proporzioni riportate ad A4 solo tra a4[0] e a4[1] (lato lungo / lato corto, R-SCN-04) */
    a4: [1.36, 1.47],
    /* lati sul bordo vero (R-SCN-35): copia con il lato lungo di size px; n punti per lato, cercati fino a band (parte del lato lungo)
       dentro e fuori; carta = luce − sat × colore; il foglio si tocca solo se la mediana della carta dentro vale almeno paper; un punto vale se dentro vale almeno inner volte quella mediana e supera lo sfondo fuori di almeno step;
       un lato si sposta solo se valgono almeno min dei suoi punti; alla fine i lati rientrano di inset px della copia */
    fit: { on: true, size: 1000, n: 28, band: 0.035, sat: 1.2, paper: 160, inner: 0.7, step: 30, min: 0.6, inset: 2 },
    /* unisci (R-SCN-43): lato dei pezzi per i punti caratteristici, quanti punti, corrispondenze minime per un lato e per una
       giunta «sicura», passo delle fasce, misure massime del foglio unito, quanto sposta una freccia (frazione del pezzo) */
    unisci: { side: 1200, punti: 2000, copre: 20, minIn: 12, sicura: 40, passo: 6, maxSide: 16000, maxArea: 16000000, riga: 0.018, hintMax: 8, dritto: true, drittoQuota: 0.3, rifila: 0.97 }, // R-SCN-52: lato senza rotazione se mette d'accordo almeno drittoQuota dei punti
    edges: { size: 480, minGrad: 3, lines: 28, outside: 0.15, minArea: 0.08,
      miss: 1, unseen: 0.3, cont: 2, contReach: 0.1, contPaper: 60, contInk: 50, growSat: 60,
      keep: 5, sideRange: 0.3, sideTilt: 12, paperSat: 35, cutInk: 0.4,
      trimFrom: 0.3, trimMin: 0.1, trimTurn: 30, trimInk: 0.03,
      frame: 0.1, frameSup: 0.7, frameSat: 35, inset: 2, curveGain: 0.005,
      segBias: 1.1, segGood: 0.8, segGoodBias: 1.35, segMin: 0.3, cleanBand: 0.03, cleanDark: 90, cleanPaper: 200, cleanShade: 0.82, cleanSat: 45, cleanRow: 0.02,
      /* foglio colorato (R-SCN-34): vince se dentro è più luminoso dello sfondo attorno di almeno vividGap (0–255) e copre almeno vividArea della foto */
      vividGap: 60, vividArea: 0.2 },
    /* ombre delle pieghe (R-SCN-29): analisi su una copia con il lato lungo di size px; luce fine con raggio fine, luce del foglio con
       raggio coarse (frazioni della pagina); bordo netto = pendenza della luce oltre sharp per pixel; la luce fine parte dal foglio pulito
       (luce ≥ seed di quella del foglio) e si allarga solo cambiando di meno di step per pixel; schiarimento al massimo maxGain;
       attorno ai tratti la luce si prende dal foglio raggiunto entro fill px (niente aloni) */
    ombre: { soglia: 1.4, lato: 1000, raggio: 0.02, bianco: 245, maxGain: 3 }, // R-SCN-51: ombre nette (il telefono sul foglio): luce irregolare oltre soglia (sfondo chiaro/scuro), sfondo per chiusura (massimo poi minimo) su una copia con il lato corto di «lato» px e raggio «raggio» del lato corto; guadagno fino a maxGain per portarlo a «bianco»
    shade: { on: true, size: 1000, fine: 0.006, coarse: 0.04, sharp: 0.015, step: 0.005, seed: 0.97, maxGain: 1.5, fill: 6 },
    /* distensione delle pieghe (R-SCN-27): analisi su una copia con il lato lungo di size px; una linea conta se lunga almeno minLen della pagina
       e piatta (larga almeno 4 volte l'altezza, alta al massimo maxH); la mappa si calcola su una griglia grid×grid con pesi gaussiani
       stretti lungo la linea (along) e larghi di traverso (across), in frazioni della pagina; spostamenti al massimo maxShift della pagina;
       servono almeno minLines linee, altrimenti la pagina resta com'è; passes = passate di correzione, composte in una sola; una linea vale se
       ha inchiostro su almeno cover della sua lunghezza; una pagina con più di maxColor di colori decisi non si distende;
       né una pagina le cui linee tremano (scarto mediano dalla loro parabola) più di maxWobble px: è scritta a mano */
    unfold: { maxColor: 0.15, maxWobble: 2.2, passes: 2, size: 1000, minLen: 0.1, cover: 0.65, maxH: 0.06, along: 0.02, across: 0.12, grid: 48, maxShift: 0.04, minLines: 3,
      /* linee già dritte che la mappa piegherebbe (R-SCN-27): lunghe almeno straightLen della pagina, scarto dalla retta sotto straightRms px;
         se la mappa ne piega una di più di straight px (copia di analisi) la pagina non si distende */
      straight: 1.5, straightRms: 0.6, straightLen: 0.35 }
  },
  /* Compila (R-CPL): minWords = parole del testo vero del PDF sotto cui si legge la pagina con Tesseract; maxPages = pagine lette al massimo;
     listShow = voci di una lista mostrate prima di «… altre N»; fontMin/fontMax = grandezza del testo nei campi (punti);
     money = simbolo degli importi; formMin = spazi vuoti (righe e caselle) che Cattura deve vedere in una pagina per proporre
     «Rendi compilabile» (R-CPL-13); regions = paesi dell'elenco pronto «Paesi», nomi dalla lingua dell'app */
  fill: { minWords: 8, maxPages: 12, listShow: 8, fontMin: 9, fontMax: 12, money: " €", formMin: 6,
    regions: "ad ae af al am ao ar at au az ba bd be bf bg bh bi bj bo br bt bw by bz ca cd cf cg ch ci cl cm cn co cr cu cv cy cz de dj dk do dz ec ee eg er es et fi fj fr ga gb ge gh gm gn gq gr gt gw gy hn hr ht hu id ie il in iq ir is it jm jo jp ke kg kh km kp kr kw kz la lb li lk lr ls lt lu lv ly ma mc md me mg mk ml mm mn mr mt mu mv mw mx my mz na ne ng ni nl no np nz om pa pe pg ph pk pl pt py qa ro rs ru rw sa sb sc sd se sg si sk sl sm sn so sr ss st sv sy sz td tg th tj tl tm tn to tr tt tw tz ua ug us uy uz va ve vn vu ws ye za zm zw" },
  /* Modifica (R-EDT): maxPages = pagine aperte al massimo; dpi = anteprima delle pagine (punti per pollice, moltiplicati per
     l'ingrandimento dello schermo fino a dpiMax); ocrDpi = pagina letta con Tesseract; scanCover = parte della pagina che un'immagine
     deve coprire perché una pagina senza testo visibile si legga con Tesseract; joinGap = distanza massima tra due pezzi dello stesso
     testo (in corpi); tilt = gradi oltre i quali un'immagine messa storta si raddrizza girandola (sotto, si cerca il foglio dentro);
     dpiMax = risoluzione massima delle immagini rifatte; jpgQ = qualità dei JPEG nuovi; undo = passi di Annulla.
     split (R-EDT-09, Separa): size = lato della copia piccola; minDiff/noise = differenza minima dallo sfondo (livelli; o volte il rumore
     del bordo); close/open = pulizia della maschera (pixel della copia); minArea = foto più piccola (parte dell'immagine);
     fill = sotto questa parte del rettangolo minimo una macchia si divide; grow = margine tolto intorno alle foto (pixel della copia) */
  edit: { maxPages: 30, dpi: 110, dpiMax: 300, ocrDpi: 200, scanCover: 0.25, joinGap: 1.2, tilt: 0.4, jpgQ: 0.88, undo: 60,
    split: { size: 600, minDiff: 10, noise: 1.5, close: 4, open: 2, minArea: 0.02, fill: 0.88, grow: 10 } },
  /* novità per versione (R-BEN-03): una voce per funzione nuova, con i testi (chiavi <key>T e <key>P) e dove porta «Provalo!».
     Le versioni con sole correzioni non hanno voci: per loro niente fumetti */
  news: [ { v: "4.0.0", key: "newsFill", go: "fill" }, { v: "4.2.0", key: "newsEdit", go: "edit" }, { v: "4.7.0", key: "newsLook" }, { v: "4.9.0", key: "newsCall" }, { v: "4.10.0", key: "newsJoin", go: "capture" }, { v: "4.12.0", key: "newsNit", go: "jpg" }, { v: "4.13.0", key: "newsMos", go: "jpg" } ],
  /* mascotte che reagisce (R-UI-19): quanto resta il fumetto, dopo quanto parla durante un lavoro */
  mascot: { bubbleMs: 2500, waitMs: 8000 },
  /* condizioni d'uso e note legali (R-PRI-06/07): version = versione delle condizioni accettate (cambiandola, la finestra torna una
     volta); repo = dove sta il codice dell'app (contatti, Issues) */
  legal: { version: 2, // 2: privacy con gli annunci (R-PRI-08), si riaccetta
    repo: "https://github.com/Marketto/pdf-tiny-tools" },
  /* statistiche d'uso anonime (R-PRI-05): codice del sito GoatCounter, scritto qui dal flusso di pubblicazione
     dalla variabile GC_CODE del repository; vuoto = nessun conteggio. host = solo su questo sito, mai in locale */
  stats: { code: "", host: "marketto.github.io" },
  /* nitidezza (R-JPG-04, R-SCN-55, nitido.js): soglia = σ della sfocatura (px) da cui si corregge; iter = passate di
     Richardson–Lucy; max = σ massimo usato; fattore = quanto spingere il σ stimato (i documenti reggono un po' di più);
     zone = sfocatura della zona, in frazioni del σ trovato, sotto cui la zona si lascia com'è e sopra cui si corregge
     del tutto (in mezzo sfuma: soggetti già a fuoco, carta liscia); finestra = raggio minimo (px) della zona */
  /* 4.13.0: lavoro = lato della copia su cui si misura la sfocatura (soglia in px di quella copia) e si stima la sua forma
     (mosso o fuori fuoco); traccia = usare la forma (false = solo la gaussiana di prima); k = lato massimo della forma a
     1000 px di lavoro; mu = freno della correzione; limite = correzione massima per pixel (livelli di grigio) */
  nitido: { soglia: 1.2, iter: 6, max: 4, campione: 1200, zone: [0.25, 0.6], finestra: 6, lavoro: 1000, traccia: true, k: 41, mu: 0.004, limite: 60, cattura: true, doc: { fattore: 1.25 }, jpg: { fattore: 1 } },
  /* R-PRI-08: annunci Google AdSense, solo sul sito pubblicato; gli slot sono quelli delle due unità «display» create in AdSense (vuoti = riquadro assente) */
  ads: { client: "ca-pub-1784664232445762", host: "marketto.github.io", slotLavoro: "", slotRisultati: "" },
  ui: {
    /* il riquadro del lettore si aggiorna al massimo ogni tanti millisecondi (R-APP-07) */
    mediaEvery: 20000,
    /* salvataggio automatico del lavoro, al massimo ogni tanti millisecondi (R-APP-12) */
    autosaveEvery: 4000,
    /* Cattura e Compila (R-APP-18): riaprendo l'app entro tanti millisecondi dall'ultimo salvataggio si torna da soli dove si era */
    resumeWithin: 900000
  }
};
