/* Nitidezza (R-JPG-04, R-SCN-55): misura quanto è sfocata una foto e, se lo è, la rende più nitida.
   Lavora su pixel RGBA (ImageData.data), quindi gira uguale nella pagina e nei worker (engine.js lo carica con
   importScripts). Nessuna dipendenza, nessuna chiamata di rete: espone self.Nitido.
   - stima: larghezza dei bordi netti con il metodo della «risfocatura»: si sfoca di nuovo con un σ noto e si guarda
     quanto cala il gradiente sui bordi più forti. Un bordo sfocato di σb ha il gradiente massimo ∝ 1/σb; risfocato di σr
     ∝ 1/√(σb²+σr²): dal rapporto R si ricava σb = σr / √(R²−1).
     La misura si fa su una copia ridotta a `lavoro` px di lato, così la soglia vale uguale a ogni risoluzione.
   - correzione (4.13.0): sulla stessa copia si stima la forma della sfocatura (un tratto se la mano si è mossa, una
     macchia tonda se la foto è fuori fuoco) e la si toglie dalla luminanza; la differenza torna sulla foto intera.
     Se la forma non si trova, Richardson–Lucy con una gaussiana di quel σ, a strisce con un margine. Sempre sulla sola
     luminanza (il colore non si sporca di rumore) e con le zone già a fuoco o lisce protette da `peso`. */
(function (G) {
  "use strict";
  var DEF = { soglia: 1.2, max: 4, iter: 6, banda: 384, campione: 1200, sigmaR: 1, sigma0: 0.7, minBordo: 6, quota: 0.006, forma: "gradino", fattore: 1, zone: [0.25, 0.6], finestra: 6,
    /* forma della sfocatura (4.13.0): copia di lavoro, traccia (lato in px a 1000 px di lavoro), zona di stima, giri per livello,
       quota dei bordi previsti, freno della stima, soglia dei punti bruciati, σ minimo della traccia per usarla, freno della
       correzione (mu + muS·σ), limite della correzione per pixel (livelli di grigio); giaNitida = sfocatura locale (px)
       sotto cui una zona conta sempre come già nitida (i bordi netti misurati così escono attorno a 0,7–0,9) */
    giaNitida: 1, traccia: true, lavoro: 1000, k: 41, lato: 400, giri: 6, quotaT: 0.15, gamma: 2e-3, bruciato: 0.94, minTraccia: 0.9, mu: 0.004, muS: 0.002, limite: 60 };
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
  /* rapporti di risfocatura sui bordi più forti */
  function bordi(d, W, H, o) {
    var cw = Math.min(W, o.campione), ch = Math.min(H, o.campione), x0 = (W - cw) >> 1, y0 = (H - ch) >> 1;
    if (cw < 32 || ch < 32) return null;
    /* una leggera sfocatura nota toglie il rumore (che finge bordi netti); alla fine si sottrae in quadratura */
    var Y = gauss(luma(d, W, x0, y0, cw, ch), cw, ch, o.sigma0), G0 = grad(Y, cw, ch), G1 = grad(gauss(Y, cw, ch, o.sigmaR), cw, ch);
    /* solo i bordi più forti e solo i massimi locali lungo la riga o la colonna (il centro del bordo) */
    var hist = new Uint32Array(256), n = 0, i, x, y;
    for (i = 0; i < G0.length; i++) { var v = G0[i]; if (v >= o.minBordo) { hist[Math.min(255, v | 0)]++; n++; } }
    if (n < 50) return null;
    var want = Math.max(50, Math.round(cw * ch * o.quota)), lim = 255, c = 0;
    while (lim > o.minBordo && c + hist[lim] < want) c += hist[lim--];
    var R = [];
    for (y = 2; y < ch - 2; y++) for (x = 2; x < cw - 2; x++) {
      i = y * cw + x; var g = G0[i];
      if (g < lim || G1[i] <= 0) continue;
      if (!((g >= G0[i - 1] && g >= G0[i + 1]) || (g >= G0[i - cw] && g >= G0[i + cw]))) continue;
      R.push(g / G1[i]);
    }
    return R.length < 30 ? null : { R: R };
  }
  function sigmaDa(R, o) {
    R.sort(function (a, b) { return a - b; });
    var m = R[R.length >> 1];
    if (m <= 1.0005) return o.max * 2;
    var sb = o.forma === "gradino" ? o.sigmaR / Math.sqrt(m * m - 1) : o.sigmaR / Math.sqrt(m - 1);
    return Math.sqrt(Math.max(0, sb * sb - o.sigma0 * o.sigma0));
  }
  /* σ della sfocatura in pixel (0 se non ci sono bordi abbastanza netti per dirlo) */
  function stima(d, W, H, o) {
    o = opt(o); var b = bordi(d, W, H, o);
    return b ? sigmaDa(b.R, o) : 0;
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
    var fw = Math.max(o.finestra, 3 * se), E0 = blur(g0, A, t, w, h, fw), E1 = blur(g1, B, t, w, h, fw), P = g0, lo = Math.max(o.zone[0] * se, o.giaNitida), hi = Math.max(o.zone[1] * se, lo + 0.5);
    for (i = 0; i < n; i++) {
      var q = E1[i] > 1e-6 ? E0[i] / E1[i] : 99, sb2 = q > 1.0001 ? o.sigmaR * o.sigmaR / (q * q - 1) : 99, sl = Math.sqrt(Math.max(0, sb2 - o.sigma0 * o.sigma0));
      var u = (sl - lo) / (hi - lo); u = u < 0 ? 0 : u > 1 ? 1 : u; P[i] = u * u * (3 - 2 * u);
    }
    return blur(P, g1, t, w, h, Math.max(2, se));
  }
  /* ---------- forma della sfocatura (4.13.0): mosso o fuori fuoco, di qualsiasi forma ----------
     Idee pubbliche (deconvoluzione cieca a più scale, bordi forti previsti con un filtro «a urto», traccia stimata nel
     dominio delle frequenze) più scelte proprie: la traccia è un tratto unico e continuo ricentrato, i punti bruciati
     non si usano per la stima, i riquadri della correzione si estendono in modo liscio e periodico. Niente stima dai
     punti luce. Tutto in luminanza 0..1, su una copia di al massimo `lavoro` px di lato.
     ---------- FFT radice 2 ---------- */
  function fft1(re, im, n, inv) {
    for (var i = 1, j = 0; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (var len = 2; len <= n; len <<= 1) {
      var ang = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang);
      for (var s = 0; s < n; s += len) {
        var cr = 1, ci = 0;
        for (var k = 0; k < len / 2; k++) {
          var a = s + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
    if (inv) for (var q = 0; q < n; q++) { re[q] /= n; im[q] /= n; }
  }
  function fft2(re, im, w, h, inv) {
    var rr = new Float64Array(Math.max(w, h)), ii = new Float64Array(Math.max(w, h)), x, y;
    for (y = 0; y < h; y++) { var o = y * w; for (x = 0; x < w; x++) { rr[x] = re[o + x]; ii[x] = im[o + x]; } fft1(rr, ii, w, inv); for (x = 0; x < w; x++) { re[o + x] = rr[x]; im[o + x] = ii[x]; } }
    for (x = 0; x < w; x++) { for (y = 0; y < h; y++) { rr[y] = re[y * w + x]; ii[y] = im[y * w + x]; } fft1(rr, ii, h, inv); for (y = 0; y < h; y++) { re[y * w + x] = rr[y]; im[y * w + x] = ii[y]; } }
  }
  function estendi(a, w, h, W, H) {
    var o = new Float64Array(W * H), x, y, ex = W - w, ey = H - h;
    for (y = 0; y < h; y++) { for (x = 0; x < w; x++) o[y * W + x] = a[y * w + x];
      var L = a[y * w + w - 1], R = a[y * w]; for (x = w; x < W; x++) { var t = (x - w + 1) / (ex + 1); o[y * W + x] = (1 - t) * L + t * R; } }
    for (x = 0; x < W; x++) { var T0 = o[(h - 1) * W + x], B0 = o[x]; for (y = h; y < H; y++) { var u = (y - h + 1) / (ey + 1); o[y * W + x] = (1 - u) * T0 + u * B0; } }
    /* ammorbidisce solo la parte aggiunta (media 5×5 ripetuta), con i bordi del dominio presi in modo periodico */
    for (var r = 0; r < 4; r++) { var c = Float64Array.from(o);
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) { if (x < w && y < h) continue; var s = 0;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) s += c[((y + dy + H) % H) * W + (x + dx + W) % W]; o[y * W + x] = s / 25; } }
    return o;
  }
  function p2(n) { var p = 1; while (p < n) p <<= 1; return p; }
  /* immagine reale → spettro (con estensione a specchio fino a W×H potenze di 2) */
  function spec(a, w, h, W, H, zero) {
    var re = new Float64Array(W * H), im = new Float64Array(W * H);
    if (zero === 2) { /* estensione «liscia» e periodica: raccordo lineare tra lati opposti, poi ammorbidito */
      var ext = estendi(a, w, h, W, H); re = ext; }
    else if (zero) { for (var y0 = 0; y0 < h; y0++) for (var x0 = 0; x0 < w; x0++) re[y0 * W + x0] = a[y0 * w + x0]; }
    else for (var y = 0; y < H; y++) { var yy = y < h ? y : Math.max(0, 2 * h - 2 - y); if (yy < 0) yy = 0; for (var x = 0; x < W; x++) { var xx = x < w ? x : Math.max(0, 2 * w - 2 - x); re[y * W + x] = a[yy * w + xx]; } }
    fft2(re, im, W, H, false); return { re: re, im: im };
  }
  /* traccia (kw×kh, centro al centro) → spettro W×H con il centro portato in (0,0) */
  function otf(k, kw, kh, W, H) {
    var re = new Float64Array(W * H), im = new Float64Array(W * H), cx = kw >> 1, cy = kh >> 1;
    for (var y = 0; y < kh; y++) for (var x = 0; x < kw; x++) { var v = k[y * kw + x]; if (!v) continue; var X = (x - cx + W) % W, Y = (y - cy + H) % H; re[Y * W + X] += v; }
    fft2(re, im, W, H, false); return { re: re, im: im };
  }
  function dOtf(W, H) { /* differenze in avanti in x e in y */
    var dx = new Float64Array(W * H), dy = new Float64Array(W * H);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var a = -2 * Math.PI * x / W, b = -2 * Math.PI * y / H, i = y * W + x;
      dx[i] = 2 - 2 * Math.cos(a); dy[i] = 2 - 2 * Math.cos(b); /* |Dx|², |Dy|² */
    }
    return { dx2: dx, dy2: dy };
  }
  function grads(a, w, h) {
    var gx = new Float64Array(w * h), gy = new Float64Array(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) { var i = y * w + x; gx[i] = (x < w - 1 ? a[i + 1] : a[i]) - a[i]; gy[i] = (y < h - 1 ? a[i + w] : a[i]) - a[i]; }
    return { gx: gx, gy: gy };
  }
  function resize(a, w, h, nw, nh) {
    var o = new Float64Array(nw * nh), sx = w / nw, sy = h / nh;
    for (var y = 0; y < nh; y++) { var fy = (y + .5) * sy - .5; fy = fy < 0 ? 0 : fy > h - 1 ? h - 1 : fy; var y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
      for (var x = 0; x < nw; x++) { var fx = (x + .5) * sx - .5; fx = fx < 0 ? 0 : fx > w - 1 ? w - 1 : fx; var x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
        o[y * nw + x] = (a[y0 * w + x0] * (1 - tx) + a[y0 * w + x1] * tx) * (1 - ty) + (a[y1 * w + x0] * (1 - tx) + a[y1 * w + x1] * tx) * ty; } }
    return o;
  }
  /* media su riquadri (per rimpicciolire senza aliasing) */
  function shrink(a, w, h, nw, nh) {
    var o = new Float64Array(nw * nh), c = new Float64Array(nw * nh);
    for (var y = 0; y < h; y++) { var Y = Math.min(nh - 1, (y * nh / h) | 0); for (var x = 0; x < w; x++) { var X = Math.min(nw - 1, (x * nw / w) | 0), i = Y * nw + X; o[i] += a[y * w + x]; c[i]++; } }
    for (var i = 0; i < o.length; i++) o[i] /= c[i] || 1;
    return o;
  }
  /* ---------- traccia dai gradienti (minimi quadrati nel dominio delle frequenze) ---------- */
  function traccia(L, B, M, w, h, kw, kh, gam) {
    var W = p2(w + kw), H = p2(h + kh), gl = L.gx ? { gx: Float64Array.from(L.gx), gy: Float64Array.from(L.gy) } : grads(L, w, h), gb = grads(B, w, h), i;
    /* estensione a zero (a specchio anche la traccia verrebbe riflessa) e fascia sul bordo ignorata */
    var bx = kw, by = kh;
    for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) { i = yy * w + xx; var m = (xx < bx || yy < by || xx >= w - bx || yy >= h - by) ? 0 : M[i];
      gl.gx[i] *= m; gl.gy[i] *= m; gb.gx[i] *= m; gb.gy[i] *= m; }
    var A = spec(gl.gx, w, h, W, H, true), Bx = spec(gb.gx, w, h, W, H, true), C = spec(gl.gy, w, h, W, H, true), By = spec(gb.gy, w, h, W, H, true), n = W * H;
    var re = new Float64Array(n), im = new Float64Array(n), mx = 0;
    for (i = 0; i < n; i++) { var d = A.re[i] * A.re[i] + A.im[i] * A.im[i] + C.re[i] * C.re[i] + C.im[i] * C.im[i]; if (d > mx) mx = d; }
    var g2 = gam * mx;
    for (i = 0; i < n; i++) {
      var nr = A.re[i] * Bx.re[i] + A.im[i] * Bx.im[i] + C.re[i] * By.re[i] + C.im[i] * By.im[i];
      var ni = A.re[i] * Bx.im[i] - A.im[i] * Bx.re[i] + C.re[i] * By.im[i] - C.im[i] * By.re[i];
      var de = A.re[i] * A.re[i] + A.im[i] * A.im[i] + C.re[i] * C.re[i] + C.im[i] * C.im[i] + g2;
      re[i] = nr / de; im[i] = ni / de;
    }
    fft2(re, im, W, H, true);
    var k = new Float64Array(kw * kh), cx = kw >> 1, cy = kh >> 1;
    for (var y = 0; y < kh; y++) for (var x = 0; x < kw; x++) { var X = (x - cx + W) % W, Y = (y - cy + H) % H; k[y * kw + x] = Math.max(0, re[Y * W + X]); }
    return pulisci(k, kw, kh);
  }
  /* previsione dei bordi netti: correzione rapida con la traccia attuale, filtro «a urto», poi solo i bordi più forti */
  function predici(B, w, h, k, kw, kh, quota) {
    var W = p2(w + 2 * kw), H = p2(h + 2 * kh), F = spec(B, w, h, W, H, 2), K = otf(k, kw, kh, W, H), D = dOtf(W, H), n = W * H, i, x, y;
    for (i = 0; i < n; i++) { var kr = K.re[i], ki = K.im[i], br = F.re[i], bi = F.im[i], de = kr * kr + ki * ki + 0.01 * (D.dx2[i] + D.dy2[i]) + 1e-9;
      F.re[i] = (kr * br + ki * bi) / de; F.im[i] = (kr * bi - ki * br) / de; }
    fft2(F.re, F.im, W, H, true);
    var L = new Float64Array(w * h); for (y = 0; y < h; y++) for (x = 0; x < w; x++) L[y * w + x] = F.re[y * W + x];
    /* ammorbidisce (3×3) e affila i gradini con il filtro a urto */
    for (var r = 0; r < 2; r++) { var c = Float64Array.from(L);
      for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) { i = y * w + x; L[i] = (4 * c[i] + 2 * (c[i - 1] + c[i + 1] + c[i - w] + c[i + w]) + c[i - w - 1] + c[i - w + 1] + c[i + w - 1] + c[i + w + 1]) / 16; } }
    for (var t = 0; t < 3; t++) { var c2 = Float64Array.from(L);
      for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) { i = y * w + x;
        var gx = (c2[i + 1] - c2[i - 1]) / 2, gy = (c2[i + w] - c2[i - w]) / 2, lap = c2[i + 1] + c2[i - 1] + c2[i + w] + c2[i - w] - 4 * c2[i];
        L[i] = c2[i] - 0.5 * Math.sign(lap) * Math.sqrt(gx * gx + gy * gy); } }
    var g = grads(L, w, h), m = new Float64Array(w * h);
    for (i = 0; i < w * h; i++) m[i] = g.gx[i] * g.gx[i] + g.gy[i] * g.gy[i];
    var srt = Float64Array.from(m).sort(), th = srt[Math.floor(srt.length * (1 - quota))];
    for (i = 0; i < w * h; i++) if (m[i] < th) { g.gx[i] = 0; g.gy[i] = 0; }
    return g;
  }
  /* traccia plausibile: solo valori non piccoli, un unico tratto continuo (8-vicini) attorno al massimo, somma 1, centrata */
  function pulisci(k, kw, kh) {
    var mx = 0, im = 0, i;
    for (i = 0; i < k.length; i++) if (k[i] > mx) { mx = k[i]; im = i; }
    if (!mx) { var d = new Float64Array(kw * kh); d[(kh >> 1) * kw + (kw >> 1)] = 1; return d; }
    for (i = 0; i < k.length; i++) if (k[i] < mx * 0.05) k[i] = 0;
    var keep = new Uint8Array(k.length), st = [im]; keep[im] = 1;
    while (st.length) { var p = st.pop(), px = p % kw, py = (p / kw) | 0;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var x = px + dx, y = py + dy; if (x < 0 || y < 0 || x >= kw || y >= kh) continue; var q = y * kw + x; if (!keep[q] && k[q] > 0) { keep[q] = 1; st.push(q); } } }
    var s = 0, sx = 0, sy = 0;
    for (i = 0; i < k.length; i++) { if (!keep[i]) k[i] = 0; s += k[i]; sx += k[i] * (i % kw); sy += k[i] * ((i / kw) | 0); }
    for (i = 0; i < k.length; i++) k[i] /= s;
    /* ricentra sul baricentro (spostamento intero), così l'immagine corretta non scivola */
    var ox = Math.round(sx / s) - (kw >> 1), oy = Math.round(sy / s) - (kh >> 1);
    if (ox || oy) { var c = new Float64Array(k.length); for (var y2 = 0; y2 < kh; y2++) for (var x2 = 0; x2 < kw; x2++) { var X = x2 + ox, Y = y2 + oy; if (X >= 0 && Y >= 0 && X < kw && Y < kh) c[y2 * kw + x2] = k[Y * kw + X]; } k = c; s = 0; for (i = 0; i < k.length; i++) s += k[i]; for (i = 0; i < k.length; i++) k[i] /= s || 1; }
    return k;
  }
  function scalaTraccia(k, kw, kh, nw, nh) {
    var r = resize(k, kw, kh, nw, nh); for (var i = 0; i < r.length; i++) if (r[i] < 0) r[i] = 0;
    var s = 0; for (i = 0; i < r.length; i++) s += r[i]; for (i = 0; i < r.length; i++) r[i] /= s || 1; return r;
  }
  /* maschera dei punti bruciati (riflessi, brillantini): il modello «sfocatura lineare» lì non vale */
  function maschera(B, w, h, lim) {
    var M = new Float64Array(w * h).fill(1), r = 2;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (B[y * w + x] >= lim)
      for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) { var X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) M[Y * w + X] = 0; }
    return M;
  }
  /* riquadro con più bordi (come «regione di stima» di un fotoritocco): lato s */
  function zona(B, w, h, s) {
    if (w <= s && h <= s) return { x: 0, y: 0, w: w, h: h };
    var g = grads(B, w, h), best = -1, bx = 0, by = 0, st = Math.max(8, s >> 3);
    for (var y = 0; y + s <= h; y += st) for (var x = 0; x + s <= w; x += st) {
      var e = 0; for (var yy = y; yy < y + s; yy += 4) for (var xx = x; xx < x + s; xx += 4) { var i = yy * w + xx; e += Math.abs(g.gx[i]) + Math.abs(g.gy[i]); }
      if (e > best) { best = e; bx = x; by = y; }
    }
    return { x: bx, y: by, w: Math.min(s, w), h: Math.min(s, h) };
  }
  /* stima della traccia su una luminanza 0..1 (w×h): restituisce {k, kw, kh, scala} alla scala dell'immagine data */
  function stimaTraccia(Y, w, h, o) {
    var lato = o.lato, K = o.k, Z = zona(Y, w, h, Math.min(lato, w, h));
    var B0 = new Float64Array(Z.w * Z.h);
    for (var y = 0; y < Z.h; y++) for (var x = 0; x < Z.w; x++) B0[y * Z.w + x] = Y[(Z.y + y) * w + Z.x + x];
    var livelli = Math.max(1, Math.ceil(Math.log2(K / 5)) + 1), k = null, kw = 0, L = null;
    for (var l = livelli - 1; l >= 0; l--) {
      var f = Math.pow(2, -l), bw = Math.max(16, Math.round(Z.w * f)), bh = Math.max(16, Math.round(Z.h * f));
      var B = l ? shrink(B0, Z.w, Z.h, bw, bh) : B0, M = maschera(B, bw, bh, o.bruciato);
      var ks = Math.max(3, Math.round(K * f) | 1);
      if (!k) { k = new Float64Array(ks * ks); k[(ks >> 1) * ks + (ks >> 1)] = 1; }
      else k = scalaTraccia(k, kw, kw, ks, ks);
      kw = ks;
      for (var it = 0; it < o.giri; it++) {
        L = predici(B, bw, bh, k, ks, ks, o.quotaT * Math.pow(0.9, it));
        k = traccia(L, B, M, bw, bh, ks, ks, o.gamma);
      }
    }
    return { k: k, kw: kw, kh: kw, zona: Z };
  }
  /* ---------- correzione con una traccia nota, a riquadri, nel dominio delle frequenze ---------- */
  function correggi(Y, w, h, k, kw, kh, mu) {
    /* riquadri di 512 (o 1024 per tracce lunghe) con margine 1,5 tracce; ogni riquadro esteso in modo liscio e periodico
       fino alla potenza di 2 (niente onde dai bordi) */
    var kk = Math.max(kw, kh), m = Math.max(16, Math.round(1.5 * kk)), S = 512, R, T;
    while ((T = (R = S - kk) - 2 * m) < 128) S *= 2;
    var out = new Float64Array(w * h);
    var K = otf(k, kw, kh, S, S), D = dOtf(S, S), n = S * S;
    for (var y0 = 0; y0 < h; y0 += T) for (var x0 = 0; x0 < w; x0 += T) {
      var ax = Math.max(0, x0 - m), ay = Math.max(0, y0 - m), bx = Math.min(w, x0 + T + m), by = Math.min(h, y0 + T + m), rw = bx - ax, rh = by - ay; void R; var reg = new Float64Array(rw * rh);
      for (var y = 0; y < rh; y++) for (var x = 0; x < rw; x++) reg[y * rw + x] = Y[(ay + y) * w + ax + x];
      var F = spec(reg, rw, rh, S, S, 2), re = F.re, im = F.im;
      for (var i = 0; i < n; i++) { var kr = K.re[i], ki = K.im[i], br = re[i], bi = im[i], de = kr * kr + ki * ki + mu * (D.dx2[i] + D.dy2[i]) + 1e-9;
        re[i] = (kr * br + ki * bi) / de; im[i] = (kr * bi - ki * br) / de; }
      fft2(re, im, S, S, true);
      for (y = y0; y < Math.min(h, y0 + T); y++) for (x = x0; x < Math.min(w, x0 + T); x++) out[y * w + x] = re[(y - ay) * S + x - ax];
    }
    return out;
  }
  /* luminanza 0..1 rimpicciolita a w×h (media dei pixel che cadono in ogni casella) */
  function lumaPiccola(d, W, H, w, h) {
    var Y = new Float64Array(w * h), c = new Float64Array(w * h), x, y;
    for (y = 0; y < H; y++) { var r = Math.min(h - 1, (y * h / H) | 0) * w, p = y * W * 4;
      for (x = 0; x < W; x++, p += 4) { var i = r + Math.min(w - 1, (x * w / W) | 0); Y[i] += 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]; c[i]++; } }
    for (var i2 = 0; i2 < Y.length; i2++) Y[i2] /= 255 * (c[i2] || 1);
    return Y;
  }
  /* sfocatura misurata su una copia di al massimo `lavoro` px di lato (4.13.0): così la soglia vale uguale per ogni
     risoluzione e una sfocatura grande sulla foto intera (decine di pixel) diventa misurabile */
  function sfocatura(d, W, H, o) {
    o = opt(o);
    var f = Math.min(1, o.lavoro / Math.max(W, H));
    if (f === 1) return stima(d, W, H, o);
    var w = Math.max(32, Math.round(W * f)), h = Math.max(32, Math.round(H * f)), Y = lumaPiccola(d, W, H, w, h), q = new Uint8ClampedArray(w * h * 4);
    for (var i = 0, p = 0; i < Y.length; i++, p += 4) { q[p] = q[p + 1] = q[p + 2] = Y[i] * 255; q[p + 3] = 255; }
    return stima(q, w, h, o);
  }
  /* correzione con la forma della sfocatura: stima sulla copia di lavoro, correzione lì, differenza riportata sulla foto
     intera (bilineare). null se la traccia è troppo piccola per servire (allora si usa la gaussiana) */
  function conTraccia(d, W, H, o) {
    var f = Math.min(1, o.lavoro / Math.max(W, H)), w = Math.max(32, Math.round(W * f)), h = Math.max(32, Math.round(H * f));
    if (W < 32 || H < 32) return null;
    f = w / W;
    var Y = lumaPiccola(d, W, H, w, h), K = Math.max(9, Math.round(o.k * o.lavoro / 1000)) | 1;
    var st = stimaTraccia(Y, w, h, { lato: Math.round(o.lato * o.lavoro / 1000), k: K, giri: o.giri, quotaT: o.quotaT, gamma: o.gamma, bruciato: o.bruciato });
    /* forma dai momenti: σ equivalente e allungamento (tratto = mosso, macchia tonda = fuori fuoco) */
    var k = st.k, kw = st.kw, s = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, i;
    for (i = 0; i < k.length; i++) { s += k[i]; sx += k[i] * (i % kw); sy += k[i] * ((i / kw) | 0); }
    var mx = sx / s, my = sy / s;
    for (i = 0; i < k.length; i++) { var dx = i % kw - mx, dy = ((i / kw) | 0) - my; sxx += k[i] * dx * dx; syy += k[i] * dy * dy; sxy += k[i] * dx * dy; }
    sxx /= s; syy /= s; sxy /= s;
    var tr = sxx + syy, dt = Math.sqrt((sxx - syy) * (sxx - syy) / 4 + sxy * sxy), sig = Math.sqrt(tr / 2), al = Math.sqrt((tr / 2 + dt) / Math.max(1e-6, tr / 2 - dt));
    if (!(sig >= o.minTraccia)) return null;
    var C = correggi(Y, w, h, k, kw, st.kh, o.mu + o.muS * sig), P = null, n = w * h;
    if (o.zone) { var Yf = new Float32Array(n); for (i = 0; i < n; i++) Yf[i] = Y[i] * 255; P = peso(Yf, w, h, Math.max(1, sig), o); }
    var Dl = new Float32Array(n), L = o.limite;
    for (i = 0; i < n; i++) { var v = (C[i] - Y[i]) * 255 * (P ? P[i] : 1); Dl[i] = v < -L ? -L : v > L ? L : v; }
    for (var y = 0; y < H; y++) {
      var fy = (y + 0.5) * f - 0.5; fy = fy < 0 ? 0 : fy > h - 1 ? h - 1 : fy; var y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0, p = y * W * 4;
      for (var x = 0; x < W; x++, p += 4) {
        var fx = (x + 0.5) * f - 0.5; fx = fx < 0 ? 0 : fx > w - 1 ? w - 1 : fx; var x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
        var dl = (Dl[y0 * w + x0] * (1 - tx) + Dl[y0 * w + x1] * tx) * (1 - ty) + (Dl[y1 * w + x0] * (1 - tx) + Dl[y1 * w + x1] * tx) * ty;
        if (!dl) continue;
        var r = d[p] + dl, g = d[p + 1] + dl, b = d[p + 2] + dl;
        d[p] = r < 0 ? 0 : r > 255 ? 255 : r; d[p + 1] = g < 0 ? 0 : g > 255 ? 255 : g; d[p + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      }
    }
    return { sigma: sig / f, tipo: al > 1.8 ? "mossa" : "sfocata" };
  }
  /* migliora l'immagine sul posto; restituisce {sigma, fatto, usato, tipo}. La risfocatura decide se intervenire; poi,
     se la forma della sfocatura si trova, si toglie quella (mosso o fuori fuoco), altrimenti una gaussiana (Richardson–Lucy) */
  function migliora(d, W, H, o) {
    o = opt(o);
    var s = o.sigma != null ? o.sigma : sfocatura(d, W, H, o);
    if (!(s >= o.soglia)) return { sigma: s, fatto: false };
    if (o.traccia) { var t = conTraccia(d, W, H, o); if (t) return { sigma: s, fatto: true, usato: t.sigma, tipo: t.tipo }; }
    /* senza traccia: gaussiana alla scala della foto */
    s = Math.min(o.max, s * Math.max(W, H) / Math.min(Math.max(W, H), o.lavoro));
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
  G.Nitido = { stima: stima, sfocatura: sfocatura, _traccia: stimaTraccia, _correggi: correggi, migliora: migliora, DEF: DEF, _peso: peso, _blur: blur, _gauss: gauss, _rl: rl, _boxes: boxes };
})(typeof self !== "undefined" ? self : this);
