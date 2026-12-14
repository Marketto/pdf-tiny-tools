// Prove della logica pura (R-APP-22), senza browser: node --test tests/
// I moduli dell'app sono script classici per il browser: qui si eseguono in un contesto finto con il minimo indispensabile.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
function carica(...files) {
  const w = { location: { href: "https://example.org/pdf-tiny-tools/", search: "" }, navigator: {}, addEventListener() {}, APP: { t: (k) => k, nf: String } };
  w.window = w; w.self = w;
  const ctx = vm.createContext(w);
  for (const f of ["config.js", ...files]) vm.runInContext(readFileSync(root + f, "utf8"), ctx, { filename: f });
  return w;
}
// gli oggetti nati nel contesto finto hanno prototipi diversi: si confrontano come JSON
const json = (x) => JSON.parse(JSON.stringify(x));
const vicino = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);

const { Scansione: SC } = carica("scansione.js");
const { Compila: CP } = carica("compila.js");
const { Modifica: MD } = carica("modifica.js");

test("Scansione: l'omografia porta i quattro angoli dove deve", () => {
  const dst = [[10, 20], [410, 5], [430, 600], [0, 580]], src = [[0, 0], [400, 0], [400, 600], [0, 600]];
  const H = SC.homography(dst, src);
  dst.forEach((p, i) => { const q = SC.applyH(H, p[0], p[1]); vicino(q[0], src[i][0], 1e-6); vicino(q[1], src[i][1], 1e-6); });
});

test("Scansione: area, ordine e punto dentro un quadrilatero", () => {
  const Q = [[0, 0], [100, 0], [100, 50], [0, 50]];
  assert.equal(SC.quadArea(Q), 5000);
  const ord = json(SC.quadOrder([[100, 50], [0, 0], [0, 50], [100, 0]]));
  assert.deepEqual(ord[0], [0, 0], "si parte dall'angolo in alto a sinistra");
  assert.equal(SC.quadArea(ord), 5000);
  assert.ok(SC.inQuad(Q, [50, 25]));
  assert.ok(!SC.inQuad(Q, [150, 25]));
});

test("Scansione: retta tra punti con uno fuori posto e incrocio di due rette", () => {
  const P = []; for (let x = 0; x <= 100; x += 10) P.push([x, 2 * x + 1]);
  P.push([50, 115]); // punto fuori dalla retta: va scartato
  const l = SC.lineFit(P);
  assert.equal(l.n, 11);
  vicino(l.dy / l.dx, 2, 1e-6);
  const v = { x: 30, y: 0, dx: 0, dy: 1 }, c = SC.lineCross(l, v);
  vicino(c[0], 30, 1e-6); vicino(c[1], 61, 1e-6);
  assert.equal(SC.lineCross(l, { x: 0, y: 5, dx: l.dx, dy: l.dy }), null, "rette parallele: nessun incrocio");
});

test("Compila: una riga orizzontale scura diventa una riga da compilare", () => {
  const W = 400, H = 120, g = new Uint8Array(W * H).fill(255);
  for (let y = 60; y < 62; y++) for (let x = 40; x < 360; x++) g[y * W + x] = 20;
  const mm = 200 / 25.4, bw = CP._binarize(g, W, H);
  const m = CP._findMarks(bw, W, H, mm);
  assert.equal(m.segs.length, 1);
  vicino(m.segs[0].y, 60.5, 1.5);
  assert.ok(m.segs[0].x0 <= 42 && m.segs[0].x1 >= 357);
});

test("Compila: un foglio bianco non ha segni", () => {
  const W = 200, H = 200, g = new Uint8Array(W * H).fill(250);
  const m = CP._findMarks(CP._binarize(g, W, H), W, H, 200 / 25.4);
  assert.equal(m.segs.length + m.boxes.length + m.combs.length, 0);
});

test("Modifica: il contenuto di una pagina si divide in operatori con i loro argomenti", () => {
  const ops = json(MD._tokenize("BT /F1 12 Tf 72 700 Td (Ciao \\(mondo\\)) Tj [(A) -120 (B)] TJ ET"));
  assert.deepEqual(ops.map((o) => o.op), ["BT", "Tf", "Td", "Tj", "TJ", "ET"]);
  assert.deepEqual(ops[1].args.map((a) => a.raw), ["/F1", "12"]);
  assert.equal(ops[2].args[1].v, 700);
});

test("Modifica: immagine incorporata (BI … ID … EI) saltata per intero, anche se rovinata", () => {
  const ops = json(MD._tokenize("q BI /W 2 /H 1 /BPC 8 /CS /G ID ÿ\u0000 EI Q"));
  assert.deepEqual(ops.map((o) => o.op), ["q", "BI", "Q"]);
  // senza ID (flusso troncato) la lettura deve finire, non girare all'infinito
  const rotto = json(MD._tokenize("q BI /W 2 /H 1 EI q"));
  assert.ok(rotto.length <= 3 && rotto[1].op === "BI");
});

test("Unisci: similitudine da due coppie e ai minimi quadrati", () => {
  const T = { c: 0.98 * Math.cos(0.05), s: 0.98 * Math.sin(0.05), tx: 12, ty: -340 };
  const ap = (p) => ({ x: T.c * p.x - T.s * p.y + T.tx, y: T.s * p.x + T.c * p.y + T.ty });
  const B = [{ x: 10, y: 20 }, { x: 300, y: 40 }, { x: 120, y: 500 }, { x: 250, y: 610 }];
  const M = B.map((b) => [ap(b), b]);
  for (const R of [SC._uni.sim2(M[0], M[2]), SC._uni.fit(M)]) for (const k of ["c", "s", "tx", "ty"]) vicino(R[k], T[k], 1e-6);
  const I = SC._uni.comp(T, SC._uni.inv(T));
  vicino(I.c, 1, 1e-9); vicino(I.s, 0, 1e-9); vicino(I.tx, 0, 1e-6); vicino(I.ty, 0, 1e-6);
});

test("Unisci: RANSAC trova lo spostamento giusto tra molti accoppiamenti sbagliati", () => {
  let s = 3; const r = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const M = [];
  for (let i = 0; i < 60; i++) { const b = { x: r() * 400, y: r() * 800 }; M.push([{ x: b.x + 5, y: b.y + 620 }, b]); }
  // righe ripetute: accoppiamenti spostati di una riga (40 px), meno numerosi; più rumore a caso
  for (let i = 0; i < 25; i++) { const b = { x: r() * 400, y: r() * 800 }; M.push([{ x: b.x + 5, y: b.y + 660 }, b]); }
  for (let i = 0; i < 40; i++) M.push([{ x: r() * 400, y: r() * 1400 }, { x: r() * 400, y: r() * 800 }]);
  const R = SC._uni.ransac(M);
  assert.ok(R && R.n >= 55, "consenso");
  vicino(R.T.tx, 5, 0.5); vicino(R.T.ty, 620, 0.5); vicino(Math.hypot(R.T.c, R.T.s), 1, 1e-3);
});

test("Unisci: distanza di Hamming tra descrittori", () => {
  assert.equal(SC._uni.ham(new Uint32Array([0xff, 0]), new Uint32Array([0x0f, 1])), 5);
});

test("Unisci: quarti di giro di un pezzo (R-SCN-44), gli angoli finiscono negli angoli", () => {
  const W = 300, H = 800, ap = (T, p) => [T.c * p[0] - T.s * p[1] + T.tx, T.s * p[0] + T.c * p[1] + T.ty];
  const dim = [[W, H], [H, W], [W, H], [H, W]];
  for (let q = 0; q < 4; q++) {
    const T = SC._uni.giroT(W, H, q), [w, h] = dim[q];
    const got = [[0, 0], [W, 0], [W, H], [0, H]].map((p) => ap(T, p)).map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).sort();
    assert.deepEqual(got, [`0,0`, `${w},0`, `${w},${h}`, `0,${h}`].sort(), `quarto ${q}`);
  }
  // un quarto in senso orario: l'angolo in alto a sinistra va in alto a destra
  assert.deepEqual(ap(SC._uni.giroT(W, H, 1), [0, 0]), [H, 0]);
});

test("Unisci dal testo (R-SCN-45): parole uguali ai bordi danno lo spostamento, le ripetute non contano", () => {
  const P = (k, x, y) => ({ k, x, y, h: 20 });
  // pezzo A: in fondo «banane», «torrone amaretto», «esotici»; pezzo B: le stesse in cima, 900 px più su e 10 a destra
  const A = [P("setciotole", 100, 50), P("banane", 60, 900), P("torrone", 70, 950), P("amaretto", 220, 950), P("esotici", 200, 1000)];
  const B = [P("banane", 50, 0), P("torrone", 60, 50), P("amaretto", 210, 50), P("esotici", 190, 100), P("avocado", 80, 600)];
  const r = Scansione_testo(A, B);
  assert.ok(r && r.n >= 3);
  vicino(r.T.tx, 10, 1); vicino(r.T.ty, 900, 1); vicino(r.T.c, 1, 1e-3);
  assert.equal(Scansione_testo(A.slice(0, 2), B.slice(0, 1)), null, "una parola sola non basta");
  assert.deepEqual(json(SC._uni.parole([{ t: "Coupon", x: 0, y: 0, x1: 9, y1: 9, line: "1" }, { t: "Coupon", x: 0, y: 20, x1: 9, y1: 29, line: "2" }, { t: "Coupon", x: 0, y: 40, x1: 9, y1: 49, line: "3" }, { t: "BANANE", x: 0, y: 60, x1: 9, y1: 69, line: "4" }]).map((w) => w.k)), ["banane"]);
});
function Scansione_testo(A, B) { return SC._uni.testoLato(A, B); }

/* nitidezza (R-JPG-04, R-SCN-55): stima della sfocatura su un'immagine finta di bordi netti, sfocata di quantità note */
const NIT = (() => { const w = { }; w.self = w; vm.runInContext(readFileSync(root + "nitido.js", "utf8"), vm.createContext(w), { filename: "nitido.js" }); return w.Nitido; })();
function scacchi(W, H, sig) {
  const Y = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) Y[y * W + x] = ((x >> 4) + (y >> 4)) & 1 ? 220 : 40;
  const B = sig ? NIT._gauss(Y, W, H, sig) : Y, d = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = B[i]; d[i * 4 + 3] = 255; }
  return d;
}
test("Nitidezza: una foto nitida non si tocca, una sfocata sì", () => {
  const W = 200, H = 200, a = scacchi(W, H, 0), b = new Uint8ClampedArray(a);
  const r = NIT.migliora(a, W, H, {});
  assert.equal(r.fatto, false, `nitida scambiata per sfocata (σ=${r.sigma})`);
  assert.deepEqual(Array.from(a.slice(0, 400)), Array.from(b.slice(0, 400)));
  const s = scacchi(W, H, 2.5), r2 = NIT.migliora(s, W, H, {});
  assert.ok(r2.fatto && r2.sigma > 1.3 && r2.sigma < 4, `σ stimato ${r2.sigma}`);
});
test("Nitidezza: la metà già a fuoco di una foto resta com'è", () => {
  const W = 240, H = 160, a = scacchi(W, H, 0), b = scacchi(W, H, 3), m = new Uint8ClampedArray(a);
  for (let i = 0; i < m.length; i += 4) if ((i / 4) % W >= W / 2) for (let c = 0; c < 3; c++) m[i + c] = b[i + c];
  const c = new Uint8ClampedArray(m); NIT.migliora(c, W, H, { sigma: 3 });
  let e = 0, n = 0; for (let i = 0; i < c.length; i += 4) if ((i / 4) % W < W / 2 - 24) { e += (c[i] - a[i]) ** 2; n++; }
  assert.ok(e / n < 4, `la metà nitida è cambiata (errore medio ${(e / n).toFixed(1)})`);
});
test("Nitidezza: la stima cresce con la sfocatura", () => {
  const W = 200, H = 200, v = [1.5, 2.5, 3.5].map((s) => NIT.stima(scacchi(W, H, s), W, H, {}));
  assert.ok(v[0] < v[1] && v[1] < v[2], JSON.stringify(v));
});
test("Nitidezza: la correzione avvicina la sfocata all'originale", () => {
  const W = 160, H = 160, ref = scacchi(W, H, 0), s = scacchi(W, H, 2);
  const err = (d) => { let e = 0; for (let i = 0; i < d.length; i += 4) e += (d[i] - ref[i]) ** 2; return e; };
  const e0 = err(s); NIT.migliora(s, W, H, { sigma: 2 }); assert.ok(err(s) < e0 * 0.8, `${err(s)} vs ${e0}`);
});
