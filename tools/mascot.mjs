import { readFileSync } from "node:fs";
// Disegno della mascotte: unica fonte per pagina, loader e icone.
// Dopo ogni modifica: `node tools/build-icons.mjs` rigenera tutto.
export const INK = "#3b2a4a";

// Viso «Mochi» (R-UI-21): occhi con riflesso a stella e velo rosa, bocca «ω», guance a tratteggio, riflesso a mezzaluna.
const star4 = (x, y, r) =>
  `<path d="M${x} ${y - r}l${r * .28} ${r * .72}l${r * .72} ${r * .28}l-${r * .72} ${r * .28}l-${r * .28} ${r * .72}l-${r * .28} -${r * .72}l-${r * .72} -${r * .28}l${r * .72} -${r * .28}z" fill="#fff"/>`;
const eye = (cx) =>
  `<ellipse cx="${cx}" cy="224" rx="31" ry="34" fill="${INK}"/>` +
  `<ellipse cx="${cx}" cy="240" rx="21" ry="13" fill="#ff8fb8" opacity=".7"/>` +
  star4(cx - 9, 208, 15) +
  `<circle cx="${cx + 12}" cy="236" r="5" fill="#fff"/>`;

const LINE = `fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"`;

// Gli occhi hanno tre stati: aperti (e-open), strizzati a > < (e-c) e ad arco sorridente (e-d).
// I due stati chiusi nascono nascosti (display="none"); la pagina li mostra a caso
// mettendo per un attimo la classe wink-c o wink-d su <body>. Nelle icone non servono.
export const face = (blink = true) =>
  `<path d="M170 150q40 -26 100 -22" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" opacity=".7"/><circle cx="292" cy="130" r="6" fill="#fff" opacity=".7"/>` +
  `<g class="e-open">${eye(198)}${eye(314)}</g>` +
  (blink
    ? `<g class="e-c" display="none"><path d="M178 200l40 22l-40 22M334 200l-40 22l40 22" ${LINE}/></g>` +
      `<g class="e-d" display="none"><path d="M168 234q30 -32 60 0M284 234q30 -32 60 0" ${LINE}/></g>`
    : "") +
  `<g class="blush"><ellipse cx="152" cy="270" rx="22" ry="12" fill="#ff7fa3" opacity=".75"/><ellipse cx="360" cy="270" rx="22" ry="12" fill="#ff7fa3" opacity=".75"/>` +
  `<path d="M142 274l8 -10M152 274l8 -10M162 274l8 -10M350 274l8 -10M360 274l8 -10M370 274l8 -10" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".9"/></g>` +
  `<path d="M234 258q11 13 22 0q11 13 22 0" fill="none" stroke="${INK}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`;

// Accessori di Cattura (R-UI-07, proposta E): occhialoni (dentro la testa, così la seguono), macchina fotografica
// davanti ai fogli e flash al posto della scintilla. Nascono invisibili: li mostra la classe act-cap su <body>.
const glasses = () =>
  `<g class="m-glasses"><g fill="#fff" fill-opacity=".22" stroke="${INK}" stroke-width="9"><circle cx="198" cy="224" r="50"/><circle cx="314" cy="224" r="50"/></g>` +
  `<path d="M248 218q8 -8 16 0M148 214l-22 -8M364 214l22 -8" fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round"/>` +
  `<path d="M176 196l22 -14M292 196l22 -14" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".8"/></g>`;
const camera = () =>
  `<g class="m-camera"><g stroke="${INK}" stroke-width="9" stroke-linejoin="round"><rect x="214" y="304" width="44" height="24" rx="8" fill="#cdb8ff"/>` +
  `<rect x="186" y="318" width="140" height="88" rx="22" fill="#e3d6ff"/><circle cx="256" cy="362" r="30" fill="${INK}"/></g>` +
  `<circle cx="256" cy="362" r="16" fill="#8f6bd9"/><circle cx="248" cy="354" r="6" fill="#fff"/><circle cx="302" cy="336" r="7" fill="#ff7fa3" stroke="${INK}" stroke-width="5"/></g>`;
const flash = () =>
  `<g class="m-flash"><path transform="translate(432 104) scale(1.1)" d="M0 -30l9 20l22 -6l-14 18l16 16l-22 -2l-4 22l-9 -20l-20 10l8 -21l-20 -12l23 -2z" fill="#fff36b" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/></g>`;

// Accessori di Compila (R-UI-14, proposta C): occhialini a mezzaluna e penna infilata di lato (dentro la testa, così la
// seguono), timbro davanti ai fogli e bollino con la spunta al posto della scintilla. Li mostra la classe act-fill su <body>.
const halfGlasses = () =>
  `<g class="m-fglasses"><g stroke="${INK}" stroke-width="8" stroke-linecap="round"><path d="M164 236h68q-4 30 -34 30q-30 0 -34 -30z" fill="#fff" fill-opacity=".3"/>` +
  `<path d="M280 236h68q-4 30 -34 30q-30 0 -34 -30z" fill="#fff" fill-opacity=".3"/><path d="M232 238q24 -10 48 0" fill="none"/></g></g>`;
const pen = () =>
  `<g class="m-pen"><g transform="translate(118 150) rotate(-24) scale(.85)" stroke="${INK}" stroke-width="8" stroke-linejoin="round">` +
  `<rect x="-14" y="-80" width="28" height="120" rx="8" fill="#9ad7ff"/><rect x="-14" y="-80" width="28" height="26" rx="8" fill="#7b5cff"/>` +
  `<path d="M-14 40h28l-14 34z" fill="#fff6dc"/><path d="M-5 62l5 12l5-12z" fill="${INK}" stroke-width="4"/><path d="M14 -64v44" stroke-width="7" fill="none"/></g></g>`;
const stamp = () =>
  `<g class="m-stamp"><g transform="translate(256 376)" stroke="${INK}" stroke-width="9" stroke-linejoin="round">` +
  `<circle cx="0" cy="-58" r="22" fill="#ff7fa3"/><rect x="-11" y="-42" width="22" height="30" fill="#cdb8ff"/>` +
  `<rect x="-62" y="-14" width="124" height="40" rx="12" fill="#e3d6ff"/><rect x="-54" y="26" width="108" height="14" rx="4" fill="#ef5b8b"/>` +
  `<circle cx="-9" cy="-64" r="6" fill="#fff" stroke="none"/></g></g>`;
const checkBadge = () =>
  `<g class="m-check"><g transform="translate(432 104)"><circle r="28" fill="#3ddc97" stroke="${INK}" stroke-width="6"/>` +
  `<path d="M-12 1l8 9l16 -18" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></g></g>`;

// Oggetto sotto la pressa, uno per modalità (R-UI-09): foglio (PDF), Polaroid (JPG), ciak (video). La pagina mostra
// quello giusto con le classi s-pdf / s-jpg / s-vid; nelle icone c'è solo il foglio.
const UNDER = {
  pdf: `<rect x="176" y="330" width="160" height="70" rx="12" fill="#fff"/><path d="M198 353h116M198 375h116" fill="none" stroke="#f0b6c8" stroke-width="7"/>`,
  jpg: `<rect x="176" y="326" width="160" height="74" rx="8" fill="#fff"/><rect x="190" y="336" width="132" height="54" rx="3" fill="#9ad7ff" stroke="none"/>` +
    `<circle cx="300" cy="352" r="9" fill="#ffd23f" stroke="none"/><path d="M190 390l36-30l22 18l18-14l56 26z" fill="#3ddc97" stroke="none"/>` +
    `<rect x="190" y="336" width="132" height="54" rx="3" fill="none" stroke-width="5"/>`,
  vid: `<rect x="180" y="348" width="152" height="52" rx="8" fill="${INK}"/><path d="M176 330l150 -14l4 22l-150 14z" fill="#fff"/>` +
    `<path d="M204 328l12 18M236 325l12 18M268 322l12 18M300 319l12 18" fill="none"/>` +
    `<path d="M200 366h90M200 382h56" stroke="#fff" stroke-width="7" fill="none"/><circle cx="312" cy="386" r="7" fill="#ff5a4e" stroke="none"/>`,
};
const under = (icon) => icon ? UNDER.pdf : Object.entries(UNDER).map(([k, v]) => `<g class="s-${k}">${v}</g>`).join("");

// Aspetto olografico di TUTTO (R-TUT-02): sopra la pelle un velo che si muove come un gas, alternando «Marea»
// (gradiente che ruota) e «Nebbia» (quattro nuvole che si spostano, opacità 0 → 1 → 0 su 30 s); corno dorato
// dietro la testa e tre stelline. Nascono nascosti (display="none"): li mostra la classe mode-all su <body>.
// p è il prefisso degli id, diverso per ogni disegno della pagina.
export const HOLO = ["#ff8fd1", "#9ef0ff", "#c9a6ff", "#ffd36b"];
const BLOBS = [[HOLO[0], "150;330;200;150", "130;280;240;130", "9s"], [HOLO[1], "350;180;300;350", "290;150;130;290", "11s"],
  [HOLO[3], "260;360;150;260", "300;200;150;300", "13s"], ["#b98cff", "180;260;360;180", "150;300;260;150", "10s"]];
const holoDefs = (p) => `<defs><linearGradient id="${p}hm" x1="0" y1="0" x2="1" y2="1">` +
  HOLO.map((c, i) => `<stop offset="${[0, .35, .65, 1][i]}" stop-color="${c}"/>`).join("") +
  `<animateTransform attributeName="gradientTransform" type="rotate" values="0 .5 .5;360 .5 .5" dur="16s" repeatCount="indefinite"/></linearGradient>` +
  BLOBS.map(([c, xs, ys, d], i) => `<radialGradient id="${p}hb${i}" gradientUnits="userSpaceOnUse" cx="200" cy="200" r="120"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/>` +
    `<animate attributeName="cx" values="${xs}" dur="${d}" repeatCount="indefinite"/><animate attributeName="cy" values="${ys}" dur="${d}" repeatCount="indefinite"/></radialGradient>`).join("") + `</defs>`;
const SKIN_IN = `x="133" y="117" width="246" height="196" rx="83"`;
const gas = (p) => `<g class="m-gas" display="none" stroke="none"><rect ${SKIN_IN} fill="url(#${p}hm)"/><g class="m-neb" opacity="0"><rect ${SKIN_IN} fill="#e6d8ff"/>` +
  BLOBS.map((_, i) => `<rect ${SKIN_IN} fill="url(#${p}hb${i})"/>`).join("") +
  `<animate attributeName="opacity" values="0;0;1;1;0" keyTimes="0;.4;.5;.9;1" dur="30s" repeatCount="indefinite"/></g></g>`;
const horn = () => `<g class="m-horn" display="none" stroke="${INK}" stroke-width="8" stroke-linejoin="round"><path d="M228 132L256 56L284 132Z" fill="#ffe14d"/>` +
  `<path d="M243 98l24 -8M237 116l32 -10" fill="none" stroke="#e8a400" stroke-width="6" stroke-linecap="round"/></g>`;
const star = (x, y, k, c) => `<path transform="translate(${x} ${y}) scale(${k})" d="M0 -24l7 17l17 7l-17 7l-7 17l-7 -17l-17 -7l17 -7z" fill="${c}" stroke="${INK}" stroke-width="${6 / k}" stroke-linejoin="round"/>`;
const stars = () => `<g class="m-stars" display="none">${star(92, 120, .6, HOLO[0])}${star(440, 300, .5, HOLO[1])}${star(96, 340, .45, "#ffe14d")}</g>`;

// icon: base più stretta e niente scintilla, per stare nel ritaglio tondo di Android.
// hand: manina che si allunga verso l'archivio (solo nel loader).
// gear: accessori di Cattura e di Compila (solo nella testata della pagina).
// holo: prefisso degli id per l'aspetto olografico di TUTTO (pagina e loader); vuoto = niente.
export function mascot({ icon = false, hand = false, gear = false, holo = "" } = {}) {
  const [bx, bw] = icon ? [116, 280] : [84, 344];
  const spark = icon ? "" :
    `<path class="p-spark" d="M424 84l7 17l17 7l-17 7l-7 17l-7 -17l-17 -7l17 -7z" fill="#fff6a8" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>`;
  const paw = hand ? `<circle class="p-hand m-skin" cx="112" cy="250" r="24" fill="#ffb3c7" stroke="${INK}" stroke-width="9"/>` : "";
  return `<g stroke="${INK}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">` +
    `<rect x="100" y="150" width="36" height="250" rx="18" fill="#cdb8ff"/><rect x="376" y="150" width="36" height="250" rx="18" fill="#cdb8ff"/>` +
    `<g class="p-sheets">${under(icon)}</g>` +
    `<rect x="${bx}" y="392" width="${bw}" height="50" rx="25" fill="#a48cf0"/></g>` +
    `${holo ? holoDefs(holo) : ""}<g class="p-head">${holo ? horn() : ""}<rect class="m-skin" x="128" y="112" width="256" height="206" rx="88" fill="#ffb3c7" stroke="${INK}" stroke-width="9"/>` +
    `${holo ? gas(holo) : ""}${face(!icon)}${gear ? glasses() + halfGlasses() + pen() : ""}</g>` +
    `${gear ? camera() + stamp() : ""}${paw}${spark}${gear ? flash() + checkBadge() : ""}${holo && gear ? stars() : ""}`;
}

export const pageSvg = () =>
  `<svg viewBox="70 48 400 404" xmlns="http://www.w3.org/2000/svg">${mascot({ gear: true, holo: "p" })}</svg>`;

// Pressa della schermata di lavoro (R-APP-10): la mascotte della testata senza accessori di Cattura.
export const workPressSvg = () =>
  `<svg viewBox="70 48 400 404" xmlns="http://www.w3.org/2000/svg">${mascot({ holo: "q" })}</svg>`;

// Scena del loader: la mascotte prende i fogli da uno schedario (pre: prefisso degli id, "w" nella schermata di lavoro).
export function loaderSvg(pre = "l") {
  /* oggetti che volano, uno per modalità (R-UI-08): foglio (PDF), Polaroid (JPG), ciak (video). La pagina mostra quello giusto. */
  const items = {
    pdf: `<rect x="86" y="74" width="46" height="58" rx="6" fill="#fff" stroke="${INK}" stroke-width="5"/><path d="M96 92h26M96 106h26M96 120h16" stroke="#f0b6c8" stroke-width="4" stroke-linecap="round"/>`,
    jpg: `<rect x="86" y="72" width="48" height="60" rx="5" fill="#fff" stroke="${INK}" stroke-width="5"/><rect x="92" y="78" width="36" height="36" rx="2" fill="#9ad7ff"/>` +
      `<circle cx="119" cy="87" r="5" fill="#ffd23f"/><path d="M92 114l11-14l8 8l6-6l11 12z" fill="#3ddc97"/><path d="M92 78h36v36h-36z" fill="none" stroke="${INK}" stroke-width="3"/>`,
    vid: `<g stroke="${INK}" stroke-width="5" stroke-linejoin="round"><rect x="82" y="92" width="56" height="40" rx="5" fill="${INK}"/><path d="M80 78l54-10l4 14l-54 10z" fill="#fff"/></g>` +
      `<path d="M92 76l8 12M106 73l8 12M120 71l8 12" stroke="${INK}" stroke-width="6"/><path d="M92 104h36M92 114h24" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="128" cy="122" r="4" fill="#ff5a4e"/>`,
  };
  const sheet = (cls) => Object.entries(items).map(([k, v]) => `<g class="fly ${cls} k-${k}">${v}</g>`).join("");
  const drawer = (y) =>
    `<rect x="42" y="${y}" width="136" height="52" rx="8" fill="#e3d6ff"/><rect x="92" y="${y + 18}" width="36" height="14" rx="7" fill="#fff"/>`;
  return `<svg viewBox="0 0 520 300" xmlns="http://www.w3.org/2000/svg">` +
    `<g stroke="${INK}" stroke-width="6" stroke-linejoin="round">` +
    `<rect x="30" y="96" width="160" height="184" rx="14" fill="#cdb8ff"/>${drawer(156)}${drawer(216)}` +
    `<g class="drawer"><path d="M48 70h124l10 22H38z" fill="#fff"/><path d="M60 70v-8h34v8M104 70v-12h34v12" fill="#fff6a8"/>` +
    `<rect x="26" y="92" width="168" height="54" rx="10" fill="#e3d6ff"/><rect x="92" y="112" width="36" height="14" rx="7" fill="#fff"/></g></g>` +
    `<g transform="translate(250 50) scale(.52)">${mascot({ hand: true, holo: pre })}</g>` +
    sheet("f1") + sheet("f2") + sheet("f3") + `</svg>`;
}

// Scena della scansione: un foglio storto che si raddrizza sotto una barra di luce, la mascotte che controlla.
export function scanSvg() {
  const lines = [0, 1, 2, 3, 4, 5].map((i) => `<path d="M${92} ${92 + i * 26}h${i === 5 ? 70 : 126}" stroke="#c9bfe6" stroke-width="7" stroke-linecap="round"/>`).join("");
  return `<svg viewBox="0 0 520 300" xmlns="http://www.w3.org/2000/svg"><defs>` +
    `<linearGradient id="beamG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3ddc97" stop-opacity="0"/><stop offset=".55" stop-color="#3ddc97" stop-opacity=".45"/><stop offset="1" stop-color="#3ddc97" stop-opacity="0"/></linearGradient>` +
    `<clipPath id="pgClip"><rect x="62" y="56" width="186" height="226" rx="10"/></clipPath></defs>` +
    `<g class="pg"><rect x="62" y="56" width="186" height="226" rx="10" fill="#fff" stroke="${INK}" stroke-width="6"/>${lines}` +
    `<g clip-path="url(#pgClip)"><rect class="beam" x="56" y="40" width="198" height="46" fill="url(#beamG)"/><rect class="beamLine" x="56" y="74" width="198" height="5" rx="2.5" fill="#3ddc97"/></g></g>` +
    [[40, 60], [262, 46], [48, 262]].map(([x, y], i) => `<path class="tw t${i}" d="M${x} ${y - 13}l4 9l9 4l-9 4l-4 9l-4 -9l-9 -4l9 -4z" fill="#fff6a8" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`).join("") +
    `<g transform="translate(270 50) scale(.52)">${mascot({ hand: true })}</g></svg>`;
}

// Icona dell'app (R04): composta con app-forge sul modello di Ottoteca (proposte del 2026-12-08), dalla mascotte di
// questo file con rifinitura, gradiente e proporzioni comuni. I tre SVG in tools/icona-app/ sono la sua fonte:
// arrotondata (icona e favicon), piena con la mascotte nella zona sicura (icone 192/512, anche maskable), piena (Apple).
// Per rifarla: pagina di proposte in app-forge (skill mascotte-e-icone). `scale` resta per compatibilità.
const ICONA = name => readFileSync(new URL(`./icona-app/${name}.svg`, import.meta.url), "utf8");
export const iconSvg = (scale, rounded = false) => ICONA(rounded ? "icon" : scale < 1.1 ? "maskable" : "apple");

// Sagoma per la barra di stato di Android (badge delle notifiche, R-APP-07): bianca su trasparente; il filtro rende
// trasparenti i tratti scuri (contorni, occhi, bocca), così si riconoscono testa, occhi e pressa.
export const badgeSvg = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="60 50 392 410"><defs><filter id="w" color-interpolation-filters="sRGB">` +
  `<feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1 2 .4 0 -1.6"/></filter></defs>` +
  `<g filter="url(#w)">${mascot({ icon: true })}</g></svg>`;
