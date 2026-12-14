/* Nitidezza (R-JPG-04, R-SCN-55): misura quanto è sfocata una foto e, se lo è, la rende più nitida.
   Lavora su pixel RGBA (ImageData.data), quindi gira uguale nella pagina e nei worker (engine.js lo carica con
   importScripts). Nessuna dipendenza, nessuna chiamata di rete: espone self.Nitido.
   - stima: larghezza dei bordi netti con il metodo della «risfocatura»: si sfoca di nuovo con un σ noto e si guarda
     quanto cala il gradiente sui bordi più forti. Un bordo sfocato di σb ha il gradiente massimo ∝ 1/σb; risfocato di σr
     ∝ 1/√(σb²+σr²): dal rapporto R si ricava σb = σr / √(R²−1).
   - correzione: Richardson–Lucy con una gaussiana di quel σ, sulla sola luminanza (il colore non si sporca di rumore),
     a strisce con un margine, così la memoria resta piccola anche su foto grandi. Va bene per il fuoco sbagliato e il
     leggero mosso; una foto molto mossa (strisce lunghe in una direzione) migliora poco. */
(function (G) {
  "use strict";
  var DEF = { soglia: 1.3, max: 4, iter: 6, banda: 384, campione: 1200, sigmaR: 1, sigma0: 0.7, minBordo: 6, quota: 0.006, forma: "gradino", fattore: 1, zone: [0.35, 0.75], finestra: 6 };
  function opt(o) { var r = {}, k; for (k in DEF) r[k] = DEF[k]; if (o) for (k in o) if (o[k] != null) r[k] = o[k]; return r; }

  /* luminanza in virgola mobile di una zona (x0,y0,w,h) dell'immagine di larghezza W */
  function luma(d, W, x0, y0, w, h) {
    var Y = new Float32Array(w * h), i = 0;
    for (var y = 0; y < h; y++) { var p = ((y0 + y) * W + x0) * 4; for (var x = 0; x < w; x++, p += 4) Y[i++] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]; }
    return Y;
  }
  /* gaussiana esatta e separabile (per la stima, dove serve la forma giusta) */
  function gauss(src, w, h, s) {
    var r = Math.max(1, Math.ceil(3 * s)), k = new Float32Array(2 * r + 1), t = 0, i, x, y;
    for (i = -r; i <= r; i++) { k[i + r] = Math.exp(-i * i / (2 * s * s)); t += k[i + r]; }
    for (i = 0; i < k.length; i++) k[i] /= t;
    var tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (y = 0; y < h; y++) { var o = y * w; for (x = 0; x < w; x++) { var a = 0; for (i = -r; i <= r; i++) { var xx = x + i; xx = xx < 0 ? 0 : xx >= w ? w - 1 : xx; a += k[i + r] * src[o + xx]; } tmp[o + x] = a; } }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { var b = 0; for (i = -r; i <= r; i++) { var yy = y + i; yy = yy < 0 ? 0 : yy >= h ? h - 1 : yy; b += k[i + r] * tmp[yy * w + x]; } out[y * w + x] = b; }
    return out;
  }
  /* gaussiana veloce: tre passate di media mobile (costo fisso per pixel, qualunque σ) */
  function boxes(s) {
    var wI = Math.floor(Math.sqrt(12 * s * s / 3 + 1)); if (wI % 2 === 0) wI--;
    var wU = wI + 2, m = Math.round((12 * s * s - 3 * wI * wI - 12 * wI - 9) / (-4 * wI - 4)), r = [];
    for (var i = 0; i < 3; i++) r.push(((i < m ? wI : wU) - 1) / 2);
    return r;
  }
  /* media mobile orizzontale: bordi a parte, così il ciclo centrale non ha confronti */
  function boxH(a, b, w, h, r) {
    var n = 2 * r + 1, inv = 1 / n;
    for (var y = 0; y < h; y++) {
      var o = y * w, first = a[o], last = a[o + w - 1], acc = (r + 1) * first, x;
      for (x = 0; x < r; x++) acc += a[o + (x < w ? x : w - 1)];
      for (x = 0; x < w; x++) {
        var ad = x + r, rm = x - r - 1;
        acc += (ad < w ? a[o + ad] : last) - (rm >= 0 ? a[o + rm] : first);
        b[o + x] = acc * inv;
      }
    }
  }
  /* media mobile verticale per righe intere (accumulatore largo quanto la riga): legge la memoria in ordine */
  function boxV(a, b, w, h, r) {
    var n = 2 * r + 1, inv = 1 / n, acc = new Float32Array(w), x, y, i;
    for (x = 0; x < w; x++) acc[x] = (r + 1) * a[x];
    for (y = 0; y < r; y++) { var o0 = (y < h ? y : h - 1) * w; for (x = 0; x < w; x++) acc[x] += a[o0 + x]; }
    for (y = 0; y < h; y++) {
      var ad = (y + r < h ? y + r : h - 1) * w, rm = (y - r - 1 >= 0 ? y - r - 1 : 0) * w, o = y * w;
      for (x = 0; x < w; x++) { acc[x] += a[ad + x] - a[rm + x]; b[o + x] = acc[x] * inv; }
    }
  }
  function blur(src, out, tmp, w, h, s) {
    var bx = boxes(s), a = src, i;
    for (i = 0; i < 3; i++) { boxH(a, tmp, w, h, bx[i]); boxV(tmp, out, w, h, bx[i]); a = out; }
    return out;
  }
  /* modulo del gradiente (differenze centrali) */
  function grad(Y, w, h) {
    var g = new Float32Array(w * h);
    for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) { var i = y * w + x, gx = Y[i + 1] - Y[i - 1], gy = Y[i + w] - Y[i - w]; g[i] = 0.5 * Math.sqrt(gx * gx + gy * gy); }
    return g;
  }
  /* σ della sfocatura in pixel (0 se non ci sono bordi abbastanza netti per dirlo) */
  function stima(d, W, H, o) {
    o = opt(o);
    var cw = Math.min(W, o.campione), ch = Math.min(H, o.campione), x0 = (W - cw) >> 1, y0 = (H - ch) >> 1;
    if (cw < 32 || ch < 32) return 0;
    /* una leggera sfocatura nota toglie il rumore (che finge bordi netti); alla fine si sottrae in quadratura */
    var Y = gauss(luma(d, W, x0, y0, cw, ch), cw, ch, o.sigma0), G0 = grad(Y, cw, ch), G1 = grad(gauss(Y, cw, ch, o.sigmaR), cw, ch);
    /* solo i bordi più forti e solo i massimi locali lungo la riga o la colonna (il centro del bordo) */
    var hist = new Uint32Array(256), n = 0, i, x, y;
    for (i = 0; i < G0.length; i++) { var v = G0[i]; if (v >= o.minBordo) { hist[Math.min(255, v | 0)]++; n++; } }
    if (n < 50) return 0;
    var want = Math.max(50, Math.round(cw * ch * o.quota)), lim = 255, c = 0;
    while (lim > o.minBordo && c + hist[lim] < want) c += hist[lim--];
    var R = [];
    for (y = 2; y < ch - 2; y++) for (x = 2; x < cw - 2; x++) {
      i = y * cw + x; var g = G0[i];
      if (g < lim || G1[i] <= 0) continue;
      if (!((g >= G0[i - 1] && g >= G0[i + 1]) || (g >= G0[i - cw] && g >= G0[i + cw]))) continue;
      R.push(g / G1[i]);
    }
    if (R.length < 30) return 0;
    R.sort(function (a, b) { return a - b; });
    var m = R[R.length >> 1];
    if (m <= 1.0005) return o.max * 2;
    var sb = o.forma === "gradino" ? o.sigmaR / Math.sqrt(m * m - 1) : o.sigmaR / Math.sqrt(m - 1);
    return Math.sqrt(Math.max(0, sb * sb - o.sigma0 * o.sigma0));
  }
  /* Richardson–Lucy su una zona di luminanza */
  function rl(Y, w, h, s, iter) {
    var n = w * h, u = new Float32Array(Y), c = new Float32Array(n), r = new Float32Array(n), t = new Float32Array(n), i, k;
    for (i = 0; i < n; i++) if (Y[i] < 1) Y[i] = 1;
    for (k = 0; k < iter; k++) {
      blur(u, c, t, w, h, s);
      for (i = 0; i < n; i++) { var q = Y[i] / (c[i] > 1 ? c[i] : 1); r[i] = q < 0.4 ? 0.4 : q > 2.5 ? 2.5 : q; }
      blur(r, c, t, w, h, s);
      for (i = 0; i < n; i++) { var v = u[i] * c[i]; u[i] = v > 300 ? 300 : v; }
    }
    return u;
  }
  /* peso della correzione pixel per pixel (0–1): stessa risfocatura della stima, ma misurata zona per zona con
     l'energia dei gradienti (∝ 1/σ per un bordo sfocato di σ: dal rapporto q prima/dopo la risfocatura σ² = σr²/(q²−1)).
     Dove i bordi sono già più netti della sfocatura trovata (un soggetto a fuoco davanti a uno sfondo sfocato) il peso
     scende a 0, così la correzione non crea aloni; sulle zone lisce (carta, cielo) il rumore sembra «nitido» e il peso
     è 0 anche lì, che è giusto: non c'è niente da correggere e il rumore non si gonfia. */
  function peso(Y0, w, h, se, o) {
    var n = w * h, t = new Float32Array(n), A = blur(Y0, new Float32Array(n), t, w, h, o.sigma0), B = blur(A, new Float32Array(n), t, w, h, o.sigmaR);
    var g0 = grad(A, w, h), g1 = grad(B, w, h), i;
    for (i = 0; i < n; i++) { g0[i] *= g0[i]; g1[i] *= g1[i]; }
    var fw = Math.max(o.finestra, 3 * se), E0 = blur(g0, A, t, w, h, fw), E1 = blur(g1, B, t, w, h, fw), P = g0, lo = o.zone[0] * se, hi = o.zone[1] * se;
    for (i = 0; i < n; i++) {
      var q = E1[i] > 1e-6 ? E0[i] / E1[i] : 99, sb2 = q > 1.0001 ? o.sigmaR * o.sigmaR / (q * q - 1) : 99, sl = Math.sqrt(Math.max(0, sb2 - o.sigma0 * o.sigma0));
      var u = (sl - lo) / (hi - lo); u = u < 0 ? 0 : u > 1 ? 1 : u; P[i] = u * u * (3 - 2 * u);
    }
    return blur(P, g1, t, w, h, Math.max(2, se));
  }
  /* migliora l'immagine sul posto; restituisce {sigma, fatto} */
  function migliora(d, W, H, o) {
    o = opt(o);
    var s = o.sigma != null ? o.sigma : stima(d, W, H, o);
    if (!(s >= o.soglia)) return { sigma: s, fatto: false };
    var se = Math.min(s * (o.fattore || 1), o.max), M = Math.ceil(Math.min(o.iter, 6) * 3 * se) + 4, B = Math.max(o.banda, 2 * M);
    for (var y0 = 0; y0 < H; y0 += B) {
      var a = Math.max(0, y0 - M), b = Math.min(H, y0 + B + M), h = b - a;
      var Y = luma(d, W, 0, a, W, h), Y0 = new Float32Array(Y), P = o.zone ? peso(Y0, W, h, se, o) : null, U = rl(Y, W, h, se, o.iter);
      var from = y0 - a, to = Math.min(H, y0 + B) - a;
      for (var y = from; y < to; y++) {
        var p = ((a + y) * W) * 4, j = y * W;
        for (var x = 0; x < W; x++, p += 4, j++) {
          var dl = U[j] - Y0[j]; if (P) dl *= P[j];
          var r = d[p] + dl, g = d[p + 1] + dl, bb = d[p + 2] + dl;
          d[p] = r < 0 ? 0 : r > 255 ? 255 : r; d[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g; d[p + 2] = bb < 0 ? 0 : bb > 255 ? 255 : bb;
        }
      }
    }
    return { sigma: s, fatto: true, usato: se };
  }
  G.Nitido = { stima: stima, migliora: migliora, DEF: DEF, _peso: peso, _blur: blur, _gauss: gauss, _rl: rl, _boxes: boxes };
})(typeof self !== "undefined" ? self : this);
