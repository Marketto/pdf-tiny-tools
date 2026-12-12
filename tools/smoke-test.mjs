#!/usr/bin/env node
// Prova di fumo nel browser: avvia un server locale, apre l'app in più lingue,
// crea un PDF di prova con un'immagine, lo comprime e controlla che pesi meno; poi JPG, video e scansione.
// Richiede Playwright (npm install in tools/). Uso: node tools/smoke-test.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, extname, normalize } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, "") || "index.html";
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const LEGALV = String((fs.readFileSync(new URL("../config.js", import.meta.url), "utf8").match(/legal: \{ version: (\d+)/) || [0, "1"])[1]);

let chromium;
try { ({ chromium } = await import("playwright")); } catch { ({ chromium } = await import("playwright-core")); }
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
// la domanda sul lavoro in secondo piano (R-APP-06) è già risposta «no» in tutte le prove, tranne quella che la prova
const newContext = browser.newContext.bind(browser);
browser.newContext = async (o = {}) => { const c = await newContext(o); if (!o.askBg) await c.addInitScript(() => { try { if (localStorage.getItem("bg") === null) localStorage.setItem("bg", "0"); } catch {} });
  // il giro di benvenuto (R-BEN-01) è già visto in tutte le prove, tranne quella che lo prova
  if (!o.tour) await c.addInitScript(() => { try { if (localStorage.getItem("tour") === null) localStorage.setItem("tour", "1"); } catch {} });
  // le condizioni d'uso (R-PRI-06) sono già accettate in tutte le prove, tranne quella che le prova
  if (!o.terms) await c.addInitScript((v) => { try { if (localStorage.getItem("terms") === null) localStorage.setItem("terms", v); } catch {} }, LEGALV);
  // pdf-lib non si carica più all'avvio (R-APP-04): le prove che costruiscono PDF lo chiedono così
  await c.addInitScript(() => { window.__pdflib = () => window.PDFLib ? Promise.resolve(window.PDFLib) : new Promise((res, rej) => { const s = document.createElement("script"); s.src = "vendor/pdf-lib.min.js"; s.onload = () => res(window.PDFLib); s.onerror = rej; document.head.appendChild(s); }); });
  return c; };
let failed = 0;
// versione delle condizioni d'uso (R-PRI-06): quella di config.js, così le prove restano valide quando cambia
const check = (ok, what) => { console.log((ok ? "✓ " : "✗ ") + what); if (!ok) failed++; };

for (const [locale, lang, dir] of [["it-IT", "it", "ltr"], ["en-US", "en", "ltr"], ["ar-EG", "ar", "rtl"], ["zh-CN", "zh", "ltr"], ["sw-KE", "en", "ltr"], ["ja-JP", "ja", "ltr"], ["nb-NO", "no", "ltr"], ["el-GR", "el", "ltr"], ["uk-UA", "uk", "ltr"]]) {
  const ctx = await browser.newContext({ locale, viewport: { width: 400, height: 900 } });
  const page = await ctx.newPage();
  const errors = [], reqs = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => reqs.push(r.url()));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url);
  const info = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, w: document.documentElement.scrollWidth }));
  // all'avvio solo i testi della lingua in uso e niente pdf-lib (R-I18N-01, R-APP-04)
  const texts = reqs.filter((u) => /\/i18n\/[a-z]{2}\.js/.test(u)).map((u) => u.split("/").pop());
  check(texts.length === 1 && texts[0] === lang + ".js" && !reqs.some((u) => /pdf-lib/.test(u)), `${locale}: all'avvio solo i testi «${texts.join(", ")}», senza pdf-lib`);
  if (lang === "it") {
    // cambio lingua dal menu: si scarica solo quella scelta; senza rete una lingua mai scaricata non si può scegliere
    await page.selectOption("#lang", "de"); await page.waitForFunction(() => document.documentElement.lang === "de");
    check(reqs.some((u) => /\/i18n\/de\.js/.test(u)), "Lingue: scegliendo il tedesco si scaricano i suoi testi");
    await ctx.setOffline(true);
    await page.selectOption("#lang", "fi"); await page.waitForTimeout(800);
    const off = await page.evaluate(() => ({ lang: document.documentElement.lang, sel: document.getElementById("lang").value, msg: document.getElementById("msg").textContent }));
    check(off.lang === "de" && off.sel === "de" && /Internet/i.test(off.msg), `Lingue: senza rete il finlandese mai scaricato non si sceglie (${off.lang}, «${off.msg.slice(0, 40)}»)`);
    await ctx.setOffline(false);
    await page.selectOption("#lang", "it"); await page.waitForFunction(() => document.documentElement.lang === "it");
  }
  check(info.lang === lang && info.dir === dir, `${locale}: lingua ${info.lang}, direzione ${info.dir}`);
  check(info.w <= 400, `${locale}: nessuno scorrimento orizzontale a 400 px`);

  if (lang === "it") {
    // PDF di prova creato nella pagina: un'immagine piena di rumore, poco comprimibile senza perdita.
    const size = await page.evaluate(async () => {
      const c = document.createElement("canvas"); c.width = 1800; c.height = 1200;
      const g = c.getContext("2d"), d = g.createImageData(1800, 1200);
      for (let i = 0; i < d.data.length; i += 4) { const v = (i / 4 % 1800) / 7 + Math.random() * 90; d.data[i] = v; d.data[i + 1] = v * .8; d.data[i + 2] = 255 - v; d.data[i + 3] = 255; }
      g.putImageData(d, 0, 0);
      const png = await new Promise((r) => c.toBlob(async (b) => r(new Uint8Array(await b.arrayBuffer())), "image/png"));
      const doc = await (await __pdflib()).PDFDocument.create(), img = await doc.embedPng(png);
      doc.addPage([600, 400]).drawImage(img, { x: 0, y: 0, width: 600, height: 400 });
      const bytes = await doc.save();
      const dt = new DataTransfer(); dt.items.add(new File([bytes], "prova.pdf", { type: "application/pdf" }));
      const input = document.getElementById("pickFiles"); input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return bytes.length;
    });
    await page.click("#go");
    await page.waitForFunction(() => !document.getElementById("press").classList.contains("busy") && document.querySelector("#rows .badge:not(.wait):not(.work)"), null, { timeout: 60000 });
    const done = await page.locator("#saveAs:visible").count();
    check(done === 1, `compressione: PDF di prova da ${Math.round(size / 1024)} KB alleggerito (${(await page.innerText("#rows")).replace(/\n/g, " / ")})`);
  }
  check(errors.length === 0, `${locale}: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- statistiche anonime (R-PRI-05): niente di niente in locale; con ?stats=test i conteggi si raccolgono senza rete
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 } });
  const page = await ctx.newPage(), gc = [];
  page.on("request", (r) => { if (/goatcounter/.test(r.url())) gc.push(r.url()); });
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url);
  check(await page.evaluate(() => document.getElementById("statsRow").hidden && window.__stats === undefined), "Statistiche: in locale spente e riga nascosta");
  await page.goto(url + (url.includes("?") ? "&" : "?") + "stats=test");
  const st = await page.evaluate(() => window.__stats.slice());
  check(["/", "avvio/browser", "lingua/it"].every((x) => st.includes(x)), `Statistiche: apertura, avvio da browser e lingua (${st.join(", ")})`);
  check(!(await page.evaluate(() => document.getElementById("statsRow").hidden)) && /anonime/.test(await page.innerText("#statsRow")), "Statistiche: riga in fondo con l'interruttore");
  await page.click("#statsBtn");
  await page.goto(url + (url.includes("?") ? "&" : "?") + "stats=test");
  check((await page.evaluate(() => window.__stats.length)) === 0 && /disattivate/.test(await page.innerText("#statsRow")), "Statistiche: disattivate restano spente dopo un ricaricamento");
  await page.click("#statsBtn");
  check(gc.length === 0, `Statistiche: nessuna richiesta a GoatCounter nelle prove (${gc.length})`);
  await ctx.close();
}
// --- secondo piano: domanda la prima volta, audio e riquadro del lettore con l'avanzamento durante il lavoro (R-APP-05…07)
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 }, askBg: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url + "#jpg");
  await page.evaluate(async () => {
    const dt = new DataTransfer();
    for (let k = 0; k < 4; k++) {
      const c = document.createElement("canvas"); c.width = 3000; c.height = 2000; const g = c.getContext("2d"), d = g.createImageData(3000, 2000);
      for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = v; d.data[i + 1] = 255 - v; d.data[i + 2] = v / 2; d.data[i + 3] = 255; }
      g.putImageData(d, 0, 0); dt.items.add(new File([await new Promise((r) => c.toBlob(r, "image/jpeg", .95))], `f${k}.jpg`, { type: "image/jpeg" }));
    }
    const input = document.getElementById("pickFiles"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.click("#go");
  await page.waitForSelector("#modal:not([hidden])");
  check(/fuori dall'app/.test(await page.innerText("#modalTitle")), "Secondo piano: la prima volta chiede se continuare fuori dall'app");
  await page.click("#modalBtns button >> nth=0");
  const seen = await page.waitForFunction(() => navigator.mediaSession && navigator.mediaSession.playbackState === "playing" && navigator.mediaSession.metadata && /Schiaccio \d+ di 4/.test(navigator.mediaSession.metadata.title) && navigator.mediaSession.metadata.title, null, { timeout: 60000, polling: 50 }).then((h) => h.jsonValue()).catch(() => "");
  check(!!seen, `Secondo piano: durante il lavoro il riquadro del lettore mostra l'avanzamento (${seen || "assente"})`);
  // schermata di lavoro (R-APP-10): pressa, Caramella e pulsanti; niente più «Schiaccia subito»
  const wk = await page.evaluate(() => { const w = document.getElementById("work"); return !w.hidden && !document.getElementById("opSq").hidden && !document.getElementById("opAn") && !document.getElementById("workNow") && document.getElementById("pillSq").innerText.replace(/\n/g, " "); });
  check(/\d+%.*di 4/.test(wk || ""), `Lavoro: schermata con la pressa e la Caramella durante la compressione (${wk || "assente"})`);
  check(await page.evaluate(() => { const b = [...document.querySelectorAll("#workActs .btn")].filter((x) => !x.hidden); return b.length === 2 && Math.abs(b[0].offsetWidth - b[1].offsetWidth) < 2 && b[1].classList.contains("danger"); }), "Lavoro: «Metti in pausa» e «Annulla» (rosso) larghi uguale");
  await page.waitForFunction(() => !document.getElementById("press").classList.contains("busy"), null, { timeout: 120000 });
  check(await page.evaluate(() => localStorage.getItem("bg") === "1" && navigator.mediaSession.playbackState === "none"), "Secondo piano: risposta ricordata, audio spento a lavoro finito");
  check(await page.evaluate(() => document.getElementById("work").hidden && !document.getElementById("app").inert), "Lavoro: a lavoro finito la schermata sparisce");
  check(await page.evaluate(() => !document.getElementById("bgRow").hidden && /continuo/.test(document.getElementById("bgState").textContent)), "Secondo piano: la riga in fondo dice cosa succede fuori dall'app");
  await page.evaluate(() => document.getElementById("bgChange").click());
  check(await page.waitForSelector("#modal:not([hidden])", { timeout: 3000 }).then(() => true, () => false), "Secondo piano: «Cambia» ripropone la domanda");
  await page.click("#modalBtns button >> nth=1");
  check(await page.waitForFunction(() => /mi fermo/.test(document.getElementById("bgState").textContent), null, { timeout: 4000 }).then(() => true, () => false), "Secondo piano: rispondendo «No» la riga si aggiorna");
  check(errors.length === 0, `Secondo piano: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- pausa e ripresa (R-APP-10…13): pausa durante la compressione, lavoro ritrovato all'avvio, ripresa con gli stessi file, annulla
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { for (const k of ["showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker"]) Object.defineProperty(window, k, { value: undefined }); });
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url + "?workers=1#jpg");
  const b64 = await page.evaluate(async () => {
    const out = [];
    for (let k = 0; k < 6; k++) {
      const c = document.createElement("canvas"); c.width = 3000; c.height = 2000; const g = c.getContext("2d"), d = g.createImageData(3000, 2000);
      for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = v; d.data[i + 1] = 255 - v; d.data[i + 2] = v / 2; d.data[i + 3] = 255; }
      g.putImageData(d, 0, 0);
      const bl = await new Promise((r) => c.toBlob(r, "image/jpeg", .95));
      out.push(await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(bl); }));
    }
    return out;
  });
  const load = () => page.evaluate(async (b64) => {
    const dt = new DataTransfer();
    for (let k = 0; k < b64.length; k++) { const bl = await (await fetch(b64[k])).blob(); dt.items.add(new File([bl], `p${k}.jpg`, { type: "image/jpeg", lastModified: 1700000000000 + k })); }
    const input = document.getElementById("pickFiles"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
  }, b64);
  await load(); await page.waitForTimeout(300);
  await page.click("#go");
  await page.waitForFunction(() => !document.getElementById("work").hidden && document.querySelector("#rows .badge:not(.wait):not(.work)"), null, { timeout: 120000 }).catch(() => {});
  const doneBefore = await page.evaluate(() => [...document.querySelectorAll("#rows .row")].filter((r) => /−\d/.test(r.innerText)).length);
  await page.click("#workPause");
  await page.waitForFunction(() => document.getElementById("work").hidden && !document.querySelector("#rows .row:not(.demo)"), null, { timeout: 60000 });
  check(/In pausa/.test(await page.innerText("#msg")), `Pausa: «Metti in pausa» ferma e svuota (${await page.innerText("#msg")})`);
  await page.reload(); await page.waitForTimeout(1500);
  const jt = await page.isVisible("#modal") && await page.innerText("#modalTitle");
  check(/lavori in pausa/.test(jt || ""), "Pausa: all'avvio la finestra elenca i lavori in pausa");
  const paused = +(((await page.innerText("#modalBody")).match(/(\d+) di 6 schiacciati/) || [])[1] || -1);
  check(paused >= doneBefore, `Pausa: il lavoro dice a che punto era (${(await page.innerText("#modalBody")).split("\n").slice(-3).join(" ")})`);
  await page.click("#modalBody .jgo");
  check(/scegli di nuovo/.test(await page.innerText("#msg")) && await page.evaluate(() => document.body.classList.contains("mode-jpg")), "Pausa: «Riprendi» riporta la modalità e chiede di riscegliere i file");
  await load(); await page.waitForTimeout(800);
  const msg = await page.innerText("#msg");
  const restored = await page.evaluate(() => [...document.querySelectorAll("#rows .row")].filter((r) => /−\d/.test(r.innerText)).length);
  check(/Ripreso/.test(msg) && /ritrovati 6/.test(msg) && restored === paused, `Pausa: ripresa con i file già schiacciati (${msg} · pronti ${restored} come nel lavoro in pausa)`);
  await page.click("#go");
  await page.waitForFunction(() => !document.getElementById("press").classList.contains("busy") && !document.getElementById("total").hidden, null, { timeout: 180000 });
  check(/6 su 6/.test(await page.innerText("#msg")), `Pausa: dopo la ripresa il lavoro si completa senza rifare i pronti (${await page.innerText("#msg")})`);
  // annulla con file pronti: chiede conferma e svuota
  await page.evaluate(() => document.getElementById("jlvlHard").click());
  await page.click("#go");
  await page.waitForFunction(() => !document.getElementById("work").hidden, null, { timeout: 30000 });
  await page.click("#workCancel");
  const asked = await page.waitForSelector("#modal:not([hidden])", { timeout: 3000 }).then(() => true, () => false);
  if (asked) await page.click("#modalBtns .danger");
  await page.waitForFunction(() => document.getElementById("work").hidden && !document.querySelector("#rows .row:not(.demo)"), null, { timeout: 60000 });
  check(/annullato/.test(await page.innerText("#msg")), `Annulla: ferma e svuota${asked ? " dopo la conferma" : ""} (${await page.innerText("#msg")})`);
  await page.reload(); await page.waitForTimeout(1500);
  check(!(await page.isVisible("#modal")), "Pausa: dopo il salvataggio o l'annullamento il lavoro non resta tra quelli in pausa");
  check(errors.length === 0, `Pausa e ripresa: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- pulizia all'avvio (R-APP-15): analisi di un formato vecchio e file privati senza lavoro vengono proposti e cancellati
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url); await page.waitForTimeout(1200);
  await page.evaluate(async () => {
    await new Promise((res) => { const r = indexedDB.open("schiaccia", 3); r.onupgradeneeded = () => { const d = r.result; ["vprobe", "jobs", "files"].forEach((n) => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n); }); };
      r.onsuccess = () => { const tx = r.result.transaction(["vprobe", "jobs"], "readwrite"); tx.objectStore("vprobe").put({ ver: "1", v: {} }, "vecchia"); tx.objectStore("vprobe").put({ ver: "2", v: {} }, "buona"); tx.objectStore("jobs").put({ id: "jok", t: Date.now(), mode: "pdf", name: "ok", files: [], set: {} }, "jok"); tx.oncomplete = () => { r.result.close(); res(); }; }; });
    const root = await navigator.storage.getDirectory();
    const d = await root.getDirectoryHandle("vecchia-cartella", { create: true }); const w = await (await d.getFileHandle("x.bin", { create: true })).createWritable(); await w.write(new Uint8Array(200000)); await w.close();
  });
  await page.reload(); await page.waitForTimeout(1600);
  const tt = await page.isVisible("#modal") && await page.innerText("#modalTitle");
  const tb = tt ? await page.innerText("#modalBody") : "";
  check(tt === "Pulizia" && /analisi video: 1/.test(tb) && /file temporanei: 1/.test(tb) && !/lavori in pausa/.test(tb), `Pulizia: all'avvio propone solo i dati non più utilizzabili (${tb.replace(/\n/g, " ")})`);
  if (tt === "Pulizia") await page.click("#modalBtns .danger");
  await page.waitForTimeout(800);
  check(/lavori in pausa/.test(await page.isVisible("#modal") && await page.innerText("#modalTitle") || ""), "Pulizia: dopo, il lavoro in pausa ancora valido viene proposto come sempre");
  const left = await page.evaluate(async () => { const root = await navigator.storage.getDirectory(); const n = []; for await (const e of root.values()) n.push(e.name); return n.join(); });
  check(!/vecchia-cartella/.test(left), "Pulizia: i file privati senza lavoro sono stati cancellati");
  check(errors.length === 0, `Pulizia: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- niente da risparmiare (R-LST-05): con «Carezza» un PDF già leggero non cambia, l'app propone «Stretta» e la rifà
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url); await page.waitForTimeout(800);
  await page.evaluate(() => document.getElementById("lvlSoft").click());
  await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 1600; c.height = 1200; const g = c.getContext("2d");
    for (let y = 0; y < 1200; y += 40) for (let x = 0; x < 1600; x += 40) { g.fillStyle = `hsl(${(x + y) % 360},60%,${40 + (x * y) % 30}%)`; g.fillRect(x, y, 40, 40); }
    const jb = await new Promise((r) => c.toBlob(r, "image/jpeg", .55));
    const doc = await (await __pdflib()).PDFDocument.create(); const img = await doc.embedJpg(new Uint8Array(await jb.arrayBuffer())); doc.addPage([800, 600]).drawImage(img, { x: 0, y: 0, width: 800, height: 600 });
    const dt = new DataTransfer(); dt.items.add(new File([await doc.save()], "leggero.pdf", { type: "application/pdf" }));
    const input = document.getElementById("pickFiles"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForTimeout(300);
  await page.click("#go");
  const shown = await page.waitForFunction(() => !document.getElementById("modal").hidden && /non si risparmia/.test(document.getElementById("modalTitle").textContent), null, { timeout: 60000 }).then(() => true, () => false);
  const txt = shown ? await page.innerText("#modalBody") : "";
  check(shown && /Stretta/.test(txt), `Suggerimento: niente da risparmiare con «Carezza», propone «Stretta» (${txt || (await page.innerText("#rows")).replace(/\n/g, " / ")})`);
  if (shown) {
    await page.click("#modalBtns .ok");
    await page.waitForFunction(() => !document.getElementById("press").classList.contains("busy") && document.querySelector('input[name="lvl"]:checked').value === "mid" && document.querySelector("#rows .badge:not(.wait):not(.work)"), null, { timeout: 60000 }).catch(() => {});
    check(await page.evaluate(() => document.querySelector('input[name="lvl"]:checked').value === "mid"), `Suggerimento: «Passa a» cambia livello e rifà la compressione (${(await page.innerText("#rows")).replace(/\n/g, " / ")})`);
  }
  check(errors.length === 0, `Suggerimento: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- titolo: stessa grandezza nelle tre modalità, versione sulla stessa riga anche a 360 px (R-UI-04/06)
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 360, height: 760 } });
  const page = await ctx.newPage();
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url);
  const sizes = [], rows = [];
  for (let k = 0; k < 4; k++) {
    await page.waitForTimeout(700);
    sizes.push(await page.evaluate(() => getComputedStyle(document.getElementById("title")).fontSize));
    rows.push(await page.evaluate(() => { const a = document.getElementById("title").getBoundingClientRect(), v = document.getElementById("ver").getBoundingClientRect(); return v.top < a.bottom && v.bottom > a.top && a.height < parseFloat(getComputedStyle(document.getElementById("title")).fontSize) * 1.5; }));
    await page.click("#modeBtn");
  }
  check(new Set(sizes).size === 1, `Titolo: stessa grandezza in PDF, JPG, VIDEO e TUTTO (${sizes.join(", ")})`);
  check(rows.every(Boolean), "Titolo: titolo, modalità e versione su una riga a 360 px");
  await ctx.close();
}
// --- motore senza worker (?workers=0): lo stesso engine.js gira nella pagina (R-APP-09)
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { window.__workers = 0; const W = window.Worker; window.Worker = function (u, o) { window.__workers++; return new W(u, o); }; });
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url + "?workers=0#jpg");
  await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 2400; c.height = 1600; const g = c.getContext("2d"), d = g.createImageData(2400, 1600);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = v; d.data[i + 1] = v; d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
    const dt = new DataTransfer(); dt.items.add(new File([await new Promise((r) => c.toBlob(r, "image/jpeg", .95))], "a.jpg", { type: "image/jpeg" }));
    const input = document.getElementById("pickFiles"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.click("#go");
  await page.waitForFunction(() => !document.getElementById("press").classList.contains("busy") && !document.getElementById("total").hidden, null, { timeout: 60000 });
  check(await page.evaluate(() => window.__workers === 0 && !!window.Engine), "Motore: senza worker gira nella pagina e alleggerisce lo stesso");
  check(errors.length === 0, `Motore senza worker: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- modalità JPG: rullo nel titolo, soglie di lato e di peso, dati dello scatto conservati
{
  const { readFile: read } = await import("node:fs/promises");
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { for (const k of ["showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker"]) Object.defineProperty(window, k, { value: undefined }); });
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url);
  await page.click("#modeBtn");
  check(await page.evaluate(() => document.body.classList.contains("mode-jpg") && !document.getElementById("optsJpg").hidden && document.getElementById("optsPdf").hidden), "JPG: il rullo cambia modalità e opzioni");
  check((await page.title()).includes("JPG") && (await page.innerText('label[for="pickFiles"]')).includes("JPG"), "JPG: i testi parlano di JPG");
  // foto di prova 3000x2000 con un blocco EXIF minimo (orientamento 6) e un blocco del profilo colore (R-JPG-02)
  const before = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 3000; c.height = 2000;
    const g = c.getContext("2d"), d = g.createImageData(3000, 2000);
    for (let i = 0; i < d.data.length; i += 4) { const v = (i / 4 % 3000) / 12 + Math.random() * 120; d.data[i] = v; d.data[i + 1] = 255 - v; d.data[i + 2] = v / 2; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
    const jpg = new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/jpeg", .95))).arrayBuffer());
    const exif = [0xFF, 0xE1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0x2A, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0];
    const icc = [0xFF, 0xE2, 0, 22, ..."ICC_PROFILE".split("").map((x) => x.charCodeAt(0)), 0, 1, 1, 1, 2, 3, 4];
    const all = new Uint8Array(jpg.length + exif.length + icc.length); all.set(jpg.subarray(0, 2)); all.set(exif, 2); all.set(icc, 2 + exif.length); all.set(jpg.subarray(2), 2 + exif.length + icc.length);
    window.__foto = all;
    return all.length;
  });
  const squashFoto = async () => {
    await page.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File([window.__foto], "foto.jpg", { type: "image/jpeg" })); const input = document.getElementById("pickFiles"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true })); });
    await page.click("#go");
    await page.waitForFunction(() => !document.getElementById("press").classList.contains("busy") && document.querySelector("#rows .badge:not(.wait):not(.work)"), null, { timeout: 60000 });
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#saveAs")]);
    const out = await read(await dl.path());
    let w = 0, h = 0;
    for (let p = 2; p + 9 < out.length && out[p] === 0xFF;) { const m = out[p + 1], len = out.readUInt16BE(p + 2); if (m >= 0xC0 && m <= 0xC2) { h = out.readUInt16BE(p + 5); w = out.readUInt16BE(p + 7); break; } p += 2 + len; }
    return { dl, out, w, h };
  };
  const { dl, out, w, h } = await squashFoto();
  check(dl.suggestedFilename() === "foto-compresso.jpg", `JPG: nome del file salvato (${dl.suggestedFilename()})`);
  check(out.length < before, `JPG: Carezza alleggerisce (da ${Math.round(before / 1024)} KB a ${Math.round(out.length / 1024)} KB)`);
  check(w === 2000 && h === 3000, `JPG: Carezza lascia le misure originali, raddrizzate (${w}×${h})`);
  check(out[2] === 0xFF && out[3] === 0xE1 && out.toString("latin1", 6, 10) === "Exif" && out[30] === 1, "JPG: dati dello scatto conservati, orientamento riportato a normale");
  check(out.includes(Buffer.from("ICC_PROFILE\0", "latin1")), "JPG: profilo colore conservato");
  await page.evaluate(() => document.getElementById("jlvlHard").click());
  const hard = await squashFoto();
  check(Math.max(hard.w, hard.h) === 2048 && hard.out.length < out.length, `JPG: Martellata riduce a 2048 px (${hard.w}×${hard.h}, ${Math.round(hard.out.length / 1024)} KB)`);
  check(await page.locator("#rows .row").count() === 0, "JPG: elenco svuotato dopo il salvataggio");
  check(errors.length === 0, `JPG: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- modalità video: rullo a tre facce, analisi, stima, codifica. Il Chromium di prova non ha H.264/HEVC:
// `?vcodec=vp9` forza VP9 (vedi docs/ARCHITETTURA.md). Il video di prova nasce nella pagina con Mediabunny.
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { for (const k of ["showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker"]) Object.defineProperty(window, k, { value: undefined }); });
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url + "?vcodec=vp9");
  await page.click("#modeBtn"); await page.waitForTimeout(300); await page.click("#modeBtn");
  check(await page.evaluate(() => document.body.classList.contains("mode-video") && !document.getElementById("optsVid").hidden && location.hash === "#video"), "Video: il rullo arriva alla terza modalità");
  check(await page.evaluate(() => getComputedStyle(document.getElementById("camBtn")).display === "none"), "Video: pulsante della fotocamera nascosto");
  check(await page.evaluate(() => getComputedStyle(document.querySelector("#press .s-vid")).display !== "none" && getComputedStyle(document.querySelector("#press .s-pdf")).display === "none"), "Video: sotto la pressa c'è un ciak");
  check(await page.evaluate(() => [...document.querySelectorAll("#loader .fileScene .fly")].filter((g) => getComputedStyle(g).display !== "none").every((g) => g.classList.contains("k-vid"))), "Video: nella lettura delle cartelle volano ciak");
  check(await page.evaluate(() => document.documentElement.scrollWidth <= 400), "Video: nessuno scorrimento orizzontale a 400 px");
  const made = await page.evaluate(async () => {
    const M = await import("./vendor/mediabunny.min.mjs");
    const c = document.createElement("canvas"); c.width = 640; c.height = 360;
    const g = c.getContext("2d"), tgt = new M.BufferTarget(), out = new M.Output({ format: new M.Mp4OutputFormat(), target: tgt });
    const src = new M.CanvasSource(c, { codec: "vp9", bitrate: 6e6 }); out.addVideoTrack(src, { frameRate: 30 });
    await out.start();
    for (let i = 0; i < 120; i++) {
      g.fillStyle = `hsl(${i * 3},70%,55%)`; g.fillRect(0, 0, 640, 360);
      for (let k = 0; k < 400; k++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .4})`; g.fillRect(Math.random() * 640, Math.random() * 360, 6, 6); }
      g.fillStyle = "#fff"; g.font = "48px Arial"; g.fillText("Fotogramma " + i, 40 + i, 180);
      await src.add(i / 30, 1 / 30);
    }
    await out.finalize();
    const dt = new DataTransfer(); dt.items.add(new File([tgt.buffer], "clip.mov", { type: "video/quicktime" }));
    const input = document.getElementById("pickFiles"); input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return tgt.buffer.byteLength;
  });
  // niente fase di analisi a parte (R-VID-04): «Schiaccia!» subito, misura e ricodifica file per file
  await page.waitForTimeout(400);
  const sumTxt = await page.evaluate(() => !document.getElementById("sum").hidden && document.getElementById("sum").innerText.replace(/\n/g, " "));
  check(await page.evaluate(() => !document.getElementById("go").disabled && document.getElementById("work").hidden), "Video: «Schiaccia!» si preme subito, senza analisi prima");
  check(/Da schiacciare: 1 di 1/.test(sumTxt || ""), `Riepilogo: sopra l'elenco quanti file verranno schiacciati (${sumTxt || "assente"})`);
  await page.click("#go");
  await page.waitForFunction(() => !document.getElementById("press").classList.contains("busy") && document.querySelector("#rows .badge:not(.wait):not(.work)"), null, { timeout: 240000 });
  const est = await page.innerText("#rows .meta");
  check(/qualità 9[7-9]/.test(est) && /−\d+%/.test(await page.innerText("#rows")), `Video: misurato e ricodificato in un giro, qualità sopra la soglia (${est})`);
  await page.click("#modeBtn");
  await page.waitForSelector("#modal:not([hidden])");
  check(/Cambi modalità/.test(await page.innerText("#modalTitle")), "Video: con un file pronto, cambiare modalità chiede conferma");
  await page.click("#modalBtns button.alt");
  check(await page.evaluate(() => document.body.classList.contains("mode-video") && document.querySelectorAll("#rows .row:not(.demo)").length === 1), "Video: annullando si resta in modalità video con il file pronto");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#saveAs")]);
  const { readFile: read } = await import("node:fs/promises");
  const vid = await read(await dl.path());
  const info = await page.evaluate(async (b) => {
    const M = await import("./vendor/mediabunny.min.mjs");
    const inp = new M.Input({ source: new M.BufferSource(new Uint8Array(b).buffer), formats: M.ALL_FORMATS });
    const t = await inp.getPrimaryVideoTrack(), st = await t.computePacketStats();
    return { w: t.displayWidth, h: t.displayHeight, n: st.packetCount, codec: t.codec, fmt: (await inp.getFormat()).name };
  }, [...vid]);
  check(dl.suggestedFilename() === "clip-compresso.mov" && /QuickTime|MOV/i.test(info.fmt), `Video: nome ed estensione conservati (${dl.suggestedFilename()}, ${info.fmt})`);
  check(vid.length < made * .9, `Video: da ${Math.round(made / 1024)} KB a ${Math.round(vid.length / 1024)} KB`);
  check(info.w === 640 && info.h === 360 && info.n === 120, `Video: risoluzione e fotogrammi conservati (${info.w}×${info.h}, ${info.n} fotogrammi, ${info.codec})`);
  check(errors.length === 0, `Video: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- modalità TUTTO (R-TUT): PDF, foto e video insieme, file di altri tipi saltati, livello unico, Cattura spenta
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem("bg", "0") } catch {} for (const k of ["showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker"]) Object.defineProperty(window, k, { value: undefined }); });
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url + "?vcodec=vp9");
  for (let k = 0; k < 3; k++) { await page.click("#modeBtn"); await page.waitForTimeout(250); }
  check(await page.evaluate(() => document.body.classList.contains("mode-all") && location.hash === "#all" && !document.getElementById("optsAll").hidden && document.getElementById("optsVid").parentNode.id === "perType"), "Tutto: il rullo arriva alla quarta modalità, opzioni dei tre tipi in «Regola per tipo»");
  check(await page.evaluate(() => getComputedStyle(document.getElementById("camBtn")).display === "none" && document.getElementById("actBtn").getAttribute("aria-disabled") === "true"), "Tutto: Cattura spenta (fotocamera nascosta, verbo fermo)");
  check(await page.evaluate(() => getComputedStyle(document.querySelector("#press .m-horn")).display !== "none" && getComputedStyle(document.querySelector("#press .m-gas")).display !== "none"), "Tutto: mascotte olografica con il corno");
  await page.click('input[name="alvl"][value="hard"]', { force: true });
  check(await page.evaluate(() => ["lvl", "jlvl", "vlvl"].map((n) => document.querySelector(`input[name="${n}"]:checked`).value).join() === "hard,hard,hard"), "Tutto: il livello unico vale per PDF, foto e video");
  await page.click('input[name="alvl"][value="mid"]', { force: true });
  await page.evaluate(async () => {
    const dt = new DataTransfer();
    const c = document.createElement("canvas"); c.width = 2000; c.height = 1500; const g = c.getContext("2d"), d = g.createImageData(2000, 1500);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = v; d.data[i + 1] = 200 - v / 2; d.data[i + 2] = v / 3; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0); const jb = await new Promise((r) => c.toBlob(r, "image/jpeg", .95));
    const M = await import("./vendor/mediabunny.min.mjs");
    const cv = document.createElement("canvas"); cv.width = 640; cv.height = 360; const gg = cv.getContext("2d"), tgt = new M.BufferTarget(), o = new M.Output({ format: new M.Mp4OutputFormat(), target: tgt });
    const src = new M.CanvasSource(cv, { codec: "vp9", bitrate: 6e6 }); o.addVideoTrack(src, { frameRate: 30 }); await o.start();
    for (let i = 0; i < 90; i++) { gg.fillStyle = `hsl(${i * 3},70%,55%)`; gg.fillRect(0, 0, 640, 360); for (let k = 0; k < 300; k++) { gg.fillStyle = `rgba(0,0,0,${Math.random() * .4})`; gg.fillRect(Math.random() * 640, Math.random() * 360, 6, 6); } await src.add(i / 30, 1 / 30); }
    await o.finalize();
    const doc = await (await __pdflib()).PDFDocument.create(); const img = await doc.embedJpg(new Uint8Array(await jb.arrayBuffer())); doc.addPage([600, 450]).drawImage(img, { x: 0, y: 0, width: 600, height: 450 });
    dt.items.add(new File([tgt.buffer], "clip.mp4", { type: "video/mp4" }));
    dt.items.add(new File([jb], "foto.jpg", { type: "image/jpeg" }));
    dt.items.add(new File(["x"], "nota.txt", { type: "text/plain" }));
    dt.items.add(new File([await doc.save()], "doc.pdf", { type: "application/pdf" }));
    const input = document.getElementById("pickFiles"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForTimeout(300);
  const types = await page.evaluate(() => [...document.querySelectorAll("#rows .row .ty")].map((x) => x.textContent).join());
  check(types === "JPG,PDF,VIDEO", `Tutto: etichette del tipo, video in fondo (${types})`);
  const msg = await page.innerText("#msg");
  check(/ignorati.*PDF, JPG o video: 1/.test(msg), `Tutto: file di altri tipi saltati e contati (${msg})`);
  await page.waitForFunction(() => !document.getElementById("go").disabled, null, { timeout: 120000 });
  await page.click("#go");
  await page.waitForFunction(() => !document.getElementById("press").classList.contains("busy") && !document.getElementById("total").hidden, null, { timeout: 300000 }).catch(() => {});
  const done = await page.evaluate(() => document.querySelectorAll("#rows .row").length === 3 && /3 su 3/.test(document.getElementById("msg").textContent));
  check(done, `Tutto: PDF, foto e video alleggeriti in un giro (${(await page.innerText("#rows")).replace(/\n/g, " / ")})`);
  check(errors.length === 0, `Tutto: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- memoria delle analisi (R-VID-19): ricomprimendo lo stesso video le misure arrivano dalla memoria
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url + "?vcodec=vp9&perf=1#video");
  const bytes = await page.evaluate(async () => {
    const M = await import("./vendor/mediabunny.min.mjs");
    const c = document.createElement("canvas"); c.width = 320; c.height = 240;
    const g = c.getContext("2d"), tgt = new M.BufferTarget(), out = new M.Output({ format: new M.Mp4OutputFormat(), target: tgt });
    const src = new M.CanvasSource(c, { codec: "vp9", bitrate: 3e6 }); out.addVideoTrack(src, { frameRate: 25 });
    await out.start();
    for (let i = 0; i < 50; i++) { g.fillStyle = `hsl(${i * 7},60%,50%)`; g.fillRect(0, 0, 320, 240); for (let k = 0; k < 200; k++) { g.fillStyle = `rgba(0,0,0,${(k % 7) / 18})`; g.fillRect((k * 37 + i * 5) % 320, (k * 53) % 240, 5, 5); } await src.add(i / 25, 1 / 25); }
    await out.finalize();
    return [...new Uint8Array(tgt.buffer)];
  });
  const load = () => page.evaluate((b) => {
    const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(b)], "memoria.mp4", { type: "video/mp4", lastModified: 1700000000000 }));
    const input = document.getElementById("pickFiles"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
  }, bytes);
  const squash = async () => {
    await load(); await page.waitForTimeout(300);
    await page.click("#go");
    await page.waitForFunction(() => !document.getElementById("press").classList.contains("busy") && document.getElementById("work").hidden && document.querySelector("#rows .badge:not(.wait):not(.work)"), null, { timeout: 240000 });
    return page.innerText("#rows .meta");
  };
  const first = await squash();
  check(await page.evaluate(() => !document.getElementById("total").hidden && !document.querySelector("#total .saveBtns").hidden), "Video: a fine compressione compaiono i pulsanti per salvare");
  check(await page.evaluate(() => !document.getElementById("saveNow")), "Video: niente più casella «Salva ogni video appena è pronto»");
  await page.reload(); await page.waitForTimeout(1500);
  // il lavoro finito e non salvato resta da parte: alla riapertura si chiudono le finestre di avvio
  for (let k = 0; k < 3 && await page.isVisible("#modal"); k++) { await page.click("#modalBtns button:last-child"); await page.waitForTimeout(400); }
  const again = await squash();
  const probes = await page.evaluate(() => window.__perf.filter((x) => x[0] === "probe").length);
  check(probes === 0 && /qualità/.test(again), `Video: ricomprimendo lo stesso video le misure arrivano dalla memoria, senza rimisurare (${first} → ${again})`);
  check(/: 1/.test(await page.innerText("#vMem")), `Video: si vede quante analisi sono salvate (${await page.innerText("#vMem")})`);
  await page.click("#vForget");
  check(await page.waitForFunction(() => document.getElementById("vForget").hidden, null, { timeout: 5000 }).then(() => true, () => false), "Video: «Dimentica le analisi salvate» le cancella");
  check(errors.length === 0, `Memoria delle analisi: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- video grandi: con ?safe=1 ogni video è «grande» e va su disco (cartella privata), download uno alla volta, pulizia all'avvio
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { for (const k of ["showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker"]) Object.defineProperty(window, k, { value: undefined }); });
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url + "?vcodec=vp9&safe=1#video");
  await page.evaluate(async () => {
    const M = await import("./vendor/mediabunny.min.mjs"), dt = new DataTransfer();
    for (const name of ["uno.mp4", "due.mp4"]) {
      const c = document.createElement("canvas"); c.width = 320; c.height = 240;
      const g = c.getContext("2d"), tgt = new M.BufferTarget(), out = new M.Output({ format: new M.Mp4OutputFormat(), target: tgt });
      const src = new M.CanvasSource(c, { codec: "vp9", bitrate: 4e6 }); out.addVideoTrack(src, { frameRate: 25 });
      await out.start();
      for (let i = 0; i < 50; i++) { g.fillStyle = `hsl(${i * 7},60%,50%)`; g.fillRect(0, 0, 320, 240); for (let k = 0; k < 200; k++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .4})`; g.fillRect(Math.random() * 320, Math.random() * 240, 5, 5); } await src.add(i / 25, 1 / 25); }
      await out.finalize(); dt.items.add(new File([tgt.buffer], name, { type: "video/mp4" }));
    }
    const input = document.getElementById("pickFiles"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForFunction(() => !document.getElementById("go").disabled, null, { timeout: 240000 });
  await page.click("#go");
  await page.waitForFunction(() => !document.getElementById("press").classList.contains("busy") && !document.getElementById("total").hidden, null, { timeout: 240000 });
  check(/da parte/.test(await page.innerText("#rows")), "Video grandi: la scheda dice che il risultato resta da parte finché non lo salvi");
  const tmp = await page.evaluate(async () => { const r = await navigator.storage.getDirectory(); let n = 0; for (const name of ["schiaccia-tmp", "schiaccia-jobs"]) { try { const walk = async (d) => { for await (const e of d.values()) { if (e.kind === "file") n++; else await walk(e); } }; await walk(await r.getDirectoryHandle(name)); } catch {} } return n; });
  check(tmp === 2, `Video grandi: risultati scritti su disco nella cartella privata, poi passati al lavoro salvato in automatico (${tmp} file)`);
  check(/uno alla volta/.test(await page.innerText("#saveElse")), `Video grandi: niente ZIP, «${await page.innerText("#saveElse")}»`);
  const names = [], dls = [];
  page.on("download", (d) => { names.push(d.suggestedFilename()); dls.push(d); });
  await page.click("#saveElse");
  await page.waitForFunction(() => document.querySelectorAll("#rows .row:not(.demo)").length === 0, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  check(names.length === 2 && names.every((n) => /\.mp4$/.test(n)), `Video grandi: scaricati uno alla volta (${names.join(", ")})`);
  const { readFile: readV } = await import("node:fs/promises");
  const big = await readV(await dls[0].path());
  const n = await page.evaluate(async (b) => { const M = await import("./vendor/mediabunny.min.mjs"); const t = await new M.Input({ source: new M.BufferSource(new Uint8Array(b).buffer), formats: M.ALL_FORMATS }).getPrimaryVideoTrack(); return (await t.computePacketStats()).packetCount; }, [...big]);
  check(n === 50, `Video grandi: il file scritto su disco è completo (${n} fotogrammi su 50)`);
  await page.reload(); await page.waitForTimeout(1500);
  const left = await page.evaluate(async () => { try { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle("schiaccia-tmp"); const n = []; for await (const k of d.keys()) n.push(k); return n.length; } catch { return 0; } });
  check(left === 0, `Video grandi: cartella privata svuotata alla riapertura (${left} file rimasti)`);
  check(errors.length === 0, `Video grandi: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- Cattura: verbo nel titolo, schermata propria (A al telefono, B al computer), due pagine in un PDF, foto in JPG
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { for (const k of ["showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker"]) Object.defineProperty(window, k, { value: undefined }); });
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url);
  const photo = Buffer.from(await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 1600; c.height = 1200;
    const g = c.getContext("2d"); g.fillStyle = "#544030"; g.fillRect(0, 0, 1600, 1200);
    g.fillStyle = "#efe9dc"; g.fillRect(200, 100, 1200, 1000); g.fillStyle = "#222"; g.font = "40px Arial";
    for (let i = 0; i < 12; i++) g.fillText("Riga " + (i + 1), 260, 200 + i * 70);
    return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/jpeg", .9))).arrayBuffer())];
  }));
  const shot = async (trigger) => { const [fc] = await Promise.all([page.waitForEvent("filechooser"), trigger()]); await fc.setFiles({ name: "foto.jpg", mimeType: "image/jpeg", buffer: photo }); };
  const icons = () => page.evaluate(() => [...document.querySelectorAll("#camBtn svg")].filter((x) => getComputedStyle(x).display !== "none").map((x) => x.getAttribute("class")).join(","));
  check(await icons() === "i-cam", `Cattura: in Schiaccia il pulsante mostra solo la fotocamera (${await icons()})`);
  await page.click("#camBtn");
  check(await icons() === "i-squash", `Cattura: in Cattura mostra solo l'icona della compressione (${await icons()})`);
  await page.waitForTimeout(700);
  check(await page.evaluate(() => [".m-glasses", ".m-camera", ".m-flash"].every((c) => getComputedStyle(document.querySelector("#press " + c)).opacity === "1") && getComputedStyle(document.querySelector("#press .p-spark")).visibility === "hidden"), "Cattura: la mascotte mette occhiali, fotocamera e flash");
  check(await page.evaluate(() => document.body.classList.contains("act-cap") && getComputedStyle(document.getElementById("go")).display === "none" && !!document.querySelector("#capture .capBig")), "Cattura: la fotocamera apre la schermata Cattura (passi 1-2-3 al telefono)");
  check(/Cattura/.test(await page.innerText("#title")), `Cattura: il verbo del titolo cambia (${(await page.innerText("#title")).replace(/\s+/g, " ")})`);
  await shot(() => page.click("#capture .capBig .btn.go"));
  await page.waitForSelector("#capture .thumb", { timeout: 30000 });
  check(await page.evaluate(() => document.getElementById("scanner").hidden), "Cattura: lo scatto fa la pagina in automatico, senza aprire l'editor degli angoli (R-SCN-02)");
  await shot(() => page.click("#capture .add"));
  await page.waitForFunction(() => document.querySelectorAll("#capture .thumb").length === 2 && document.getElementById("loader").hidden, null, { timeout: 30000 });
  check(await page.locator("#capture .tools > .btn").count() === 3 && await page.locator("#capture .moveBar .btn").count() === 3, "Cattura: strumenti della pagina (guarda, ruota, rifai) e sotto la striscia «Prima | Elimina | Dopo»");
  // «Prima» e «Dopo» spostano la pagina selezionata (R-SCN-19)
  const ord0 = await page.evaluate(() => [...document.querySelectorAll("#capture .thumb img")].map((i) => i.src).join());
  check(await page.evaluate(() => document.querySelector("#capture .moveBar .btn:last-child").disabled), "Cattura: «Dopo» spento sull'ultima pagina");
  await page.click("#capture .moveBar .btn >> nth=0");
  const ord1 = await page.evaluate(() => [...document.querySelectorAll("#capture .thumb img")].map((i) => i.src).join());
  const sel1 = await page.evaluate(() => [...document.querySelectorAll("#capture .thumb")].findIndex((t) => t.getAttribute("aria-pressed") === "true"));
  check(ord0 !== ord1 && sel1 === 0, `Cattura: «Prima» sposta indietro la pagina selezionata, che resta selezionata (${sel1})`);
  await page.click("#capture .moveBar .btn >> nth=2");
  // raddrizzamento automatico o angoli a mano (R-SCN-32)
  check(await page.evaluate(() => document.querySelector("#capture .straightSeg button").getAttribute("aria-pressed") === "true"), "Cattura: raddrizzamento automatico di serie");
  await page.click("#capture .straightSeg button >> nth=0");
  check(await page.evaluate(() => document.getElementById("scanner").hidden && document.getElementById("loader").hidden), "Cattura: «Automatico» già acceso non fa niente");
  await page.click("#capture .straightSeg button >> nth=1");
  await page.waitForSelector("#scanner:not([hidden])");
  await page.waitForFunction(() => document.querySelectorAll("#scanSvg .hit").length === 8 && document.querySelectorAll("#scanSvg .mesh").length === 1, null, { timeout: 5000 }).catch(() => {});
  check(await page.locator("#scanSvg .hit").count() === 8 && await page.locator("#scanSvg .mesh").count() === 1, "Cattura: «Angoli a mano» apre l'editor con angoli, maniglie dei lati e reticolato");
  await page.click("#scanOk");
  await page.waitForFunction(() => document.getElementById("loader").hidden && document.querySelector("#capture .straightSeg button:nth-child(2)").getAttribute("aria-pressed") === "true", null, { timeout: 30000 });
  check(!!(await page.$("#capture .straightTip")), "Cattura: «Angoli a mano» passa dall'editor e lo dice sotto la scelta");
  await page.click("#capture .straightSeg button >> nth=1");
  const reopened = await page.waitForSelector("#scanner:not([hidden])", { timeout: 3000 }).then(() => true, () => false);
  await page.click("#scanCancel").catch(() => {});
  await page.waitForFunction(() => document.getElementById("scanner").hidden, null, { timeout: 3000 }).catch(() => {});
  check(reopened && await page.evaluate(() => document.querySelector("#capture .straightSeg button:nth-child(2)").getAttribute("aria-pressed") === "true"), "Cattura: «Angoli a mano» già acceso riapre l'editor per ritoccarli (Annulla lascia com'era)");
  await page.click("#capture .straightSeg button >> nth=0");
  await page.waitForFunction(() => document.getElementById("loader").hidden && document.querySelector("#capture .straightSeg button").getAttribute("aria-pressed") === "true", null, { timeout: 30000 });
  check(!(await page.$("#capture .straightTip")), "Cattura: riscegliendo «Automatico» la pagina torna come proposta");
  await page.click("#capture .tools > .btn >> nth=1");
  await page.waitForFunction(() => document.getElementById("loader").hidden && document.querySelectorAll("#capture .thumb").length === 2, null, { timeout: 30000 });
  await page.waitForFunction(() => [...document.querySelectorAll("#capture .thumb img")].every((i) => i.complete && i.naturalWidth));
  const dims = await page.evaluate(() => [...document.querySelectorAll("#capture .thumb img")].map((i) => i.naturalWidth > i.naturalHeight));
  check(dims.length === 2 && dims[0] !== dims[1], `Cattura: «Ruota» gira solo la pagina selezionata (${dims})`);
  await page.click("#capture .seg.sm:not(.straightSeg):not(.capKind) button >> nth=2");
  await page.waitForFunction(() => document.getElementById("loader").hidden && !!document.querySelector("#capture .thumb .chip"), null, { timeout: 30000 });
  check(true, "Cattura: stile proprio della pagina (B/N) segnato sulla miniatura");
  // anteprima a tutto schermo (R-SCN-26): tocco sulla miniatura selezionata, doppio tocco ingrandisce, scorrimento cambia pagina, indietro chiude
  await page.click('#capture .thumb[aria-pressed="true"]');
  await page.waitForFunction(() => !document.getElementById("viewer").hidden && document.getElementById("viewImg").naturalWidth > 0, null, { timeout: 5000 });
  const vt0 = await page.innerText("#viewTitle");
  const sb = await page.locator("#viewStage").boundingBox(), cx = sb.x + sb.width / 2, cy = sb.y + sb.height / 2;
  await page.mouse.click(cx, cy); await page.mouse.click(cx, cy);
  const zoomed = await page.evaluate(() => document.getElementById("viewStage").classList.contains("zoomed"));
  await page.mouse.click(cx, cy); await page.mouse.click(cx, cy);
  const back1 = await page.evaluate(() => !document.getElementById("viewStage").classList.contains("zoomed"));
  await page.mouse.move(cx - 120, cy); await page.mouse.down(); await page.mouse.move(cx + 60, cy, { steps: 5 }); await page.mouse.up();
  const vt1 = await page.innerText("#viewTitle");
  check(zoomed && back1 && vt0 !== vt1 && /di 2/.test(vt1), `Cattura: anteprima a tutto schermo, doppio tocco ingrandisce e riadatta, scorrendo cambia pagina (${vt0} → ${vt1}, ingrandita ${zoomed}, riadattata ${back1})`);
  await page.goBack();
  await page.waitForFunction(() => document.getElementById("viewer").hidden, null, { timeout: 3000 }).catch(() => {});
  check(await page.evaluate(() => document.getElementById("viewer").hidden && !document.getElementById("app").inert && document.body.classList.contains("act-cap")), "Cattura: il tasto indietro chiude l'anteprima e resta in Cattura");
  await page.click("#modeBtn");
  check(await page.evaluate(() => document.body.classList.contains("mode-jpg") && document.querySelectorAll("#capture .thumb").length === 2), "Cattura: passando a JPG le pagine restano");
  await page.click("#modeBtn");
  check(await page.evaluate(() => !document.body.classList.contains("mode-jpg") && !document.body.classList.contains("mode-video")), "Cattura: il rullo alterna solo PDF e JPG");
  await page.setViewportSize({ width: 1000, height: 900 }); await page.waitForTimeout(300);
  check(await page.locator("#capture .grid .card").count() === 2 && await page.locator("#capture .dock").count() === 1, "Cattura: al computer griglia di schede e barra in basso");
  await page.setViewportSize({ width: 400, height: 860 }); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#capture .btn.ok")]);
  const { readFile: read } = await import("node:fs/promises");
  const pdf = await read(await dl.path());
  const pages = await page.evaluate(async (b) => (await (await __pdflib()).PDFDocument.load(new Uint8Array(b))).getPageCount(), [...pdf]);
  check(/\.pdf$/.test(dl.suggestedFilename()) && pages === 2, `Cattura: PDF di ${pages} pagine salvato (${dl.suggestedFilename()})`);
  check(await page.locator("#capture .thumb").count() === 0, "Cattura: dopo il salvataggio la schermata si svuota");
  await shot(() => page.click("#capture .capBig .btn.go"));
  await page.waitForSelector("#capture .thumb", { timeout: 30000 });
  await page.click("#actBtn");
  await page.waitForSelector("#modal:not([hidden])");
  check(true, "Cattura: passare a Compila con pagine non salvate chiede conferma");
  await page.click("#modalBtns button >> nth=0");
  check(await page.evaluate(() => document.body.classList.contains("act-fill")), "Cattura: confermando il verbo passa a Compila (Schiaccia → Cattura → Compila)");
  await page.click("#actBtn");await page.waitForTimeout(300);
  check(await page.evaluate(() => document.body.classList.contains("act-edit")), "Cattura: da Compila il verbo passa a Modifica (R-EDT-01)");
  await page.click("#actBtn");await page.waitForTimeout(300);
  check(await page.evaluate(() => !document.body.classList.contains("act-cap") && !document.body.classList.contains("act-fill") && !document.body.classList.contains("act-edit") && getComputedStyle(document.getElementById("go")).display !== "none"), "Cattura: da Modifica il verbo torna a Schiaccia");
  for (let k = 0; k < 4 && !(await page.evaluate(() => document.body.classList.contains("mode-video"))); k++) { await page.click("#modeBtn"); await page.waitForTimeout(150); }
  await page.click("#actBtn", { force: true });
  check(await page.evaluate(() => document.body.classList.contains("mode-video") && !document.body.classList.contains("act-cap")), "Cattura: in modalità video il verbo non cambia");
  check(errors.length === 0, `Cattura: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- scansione sulla scheda grafica (WebGL2) e nel calcolo in JavaScript (?gl=0): stesso risultato (R-APP-09)
{
  const outs = [];
  for (const q of ["?perf=1&gl=1", "?perf=1&gl=0"]) {
    const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
    await page.goto(url + q);
    const photo = Buffer.from(await page.evaluate(async () => {
      const c = document.createElement("canvas"); c.width = 1200; c.height = 1600; const g = c.getContext("2d");
      g.fillStyle = "#4b3a2a"; g.fillRect(0, 0, 1200, 1600); g.fillStyle = "#e9e2d2"; g.beginPath(); g.moveTo(180, 200); g.lineTo(1020, 240); g.lineTo(1050, 1420); g.lineTo(140, 1380); g.fill();
      const gr = g.createLinearGradient(0, 0, 1200, 0); gr.addColorStop(0, "rgba(0,0,0,.25)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, 1200, 1600);
      g.fillStyle = "#222"; g.font = "30px serif"; for (let i = 0; i < 24; i++) g.fillText("Riga di prova " + i, 240, 320 + i * 42);
      return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/jpeg", .92))).arrayBuffer())];
    }));
    await page.click("#camBtn");
    await page.setInputFiles("#galInput", { name: "f.jpg", mimeType: "image/jpeg", buffer: photo });
    await page.waitForFunction(() => document.querySelectorAll("#capture .thumb").length === 1 && document.getElementById("loader").hidden, null, { timeout: 120000 });
    outs.push(await page.evaluate(async () => {
      const im = document.querySelector("#capture .thumb img"); await new Promise((r) => (im.complete && im.naturalWidth ? r() : (im.onload = r)));
      const bmp = await createImageBitmap(await (await fetch(im.src)).blob()), c = document.createElement("canvas"); c.width = 200; c.height = Math.round(200 * bmp.height / bmp.width);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      return { px: [...c.getContext("2d").getImageData(0, 0, c.width, c.height).data], gl: window.__perf.some((x) => x[0] === "gl"), err: [] };
    }));
    outs[outs.length - 1].err = errors;
    await ctx.close();
  }
  let diff = 0; const n = Math.min(outs[0].px.length, outs[1].px.length);
  for (let i = 0; i < n; i += 4) diff += Math.abs(outs[0].px[i] - outs[1].px[i]);
  diff /= n / 4;
  check(outs[0].gl && !outs[1].gl, "Scansione: con ?gl=1 usa la scheda grafica, con ?gl=0 il calcolo in JavaScript");
  check(outs[0].px.length === outs[1].px.length && diff < 6, `Scansione: stesso risultato sulla scheda grafica e in JavaScript (differenza media ${diff.toFixed(1)} su 255)`);
  check(!outs[0].err.length && !outs[1].err.length, "Scansione su scheda grafica: nessun errore JavaScript");
}
// --- Scansione riusabile (R-APP-21): scansione.js da solo, fuori dalla pagina, come lo usa un'altra app
{
  const ctx = await browser.newContext({ locale: "it-IT" }), page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url + "favicon.ico");
  await page.addScriptTag({ url: url + "config.js" }); await page.addScriptTag({ url: url + "scansione.js" });
  const r = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 1200; c.height = 1600; const g = c.getContext("2d");
    g.fillStyle = "#4b3a2a"; g.fillRect(0, 0, 1200, 1600); g.fillStyle = "#e9e2d2"; g.beginPath(); g.moveTo(300, 200); g.lineTo(820, 220); g.lineTo(840, 1420); g.lineTo(280, 1400); g.closePath(); g.fill();
    g.fillStyle = "#222"; g.font = "28px monospace"; for (let i = 0; i < 24; i++) g.fillText("Riga " + i + "   1,00", 330, 300 + i * 44);
    const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", .92));
    const a = await Scansione.pagina(blob), b = await Scansione.pagina(blob, { max: 4000 });
    return { api: ["pagina", "testo", "costruisci", "detectPage", "pageCanvas", "autoOrient", "ocrFree"].every((k) => typeof Scansione[k] === "function"), a: [a.canvas.width, a.canvas.height], b: [b.canvas.width, b.canvas.height], deg: a.deg };
  });
  check(r.api, "Scansione riusabile: window.Scansione con pagina, testo e le funzioni di Cattura, caricato da solo dopo config.js");
  check(r.a[1] > r.a[0] * 1.8 && r.a[1] <= 2400, `Scansione riusabile: pagina() trova il foglio stretto e lo raddrizza (${r.a.join("×")}, giro ${r.deg}°)`);
  check(r.b[0] >= r.a[0], `Scansione riusabile: con max più grande la pagina non perde risoluzione (${r.b.join("×")})`);
  const pw = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 1000; c.height = 1400; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 1000, 1400); g.fillStyle = "#111"; g.font = "30px monospace";
    for (let i = 0; i < 12; i++) { g.save(); g.translate(60, 80 + i * 52); g.rotate((i < 6 ? 5 : 0) * Math.PI / 180); g.fillText("RIGA" + "ABCDEFGHIJKL"[i] + " PRODOTTO PROVA", 0, 0); g.restore(); }
    const ws = await Scansione.parole(c, { lingua: "eng", psm: "6" }), b = ws.find((q) => q.t === "RIGAB");
    return { n: ws.length, b: b && [Math.round(b.x), Math.round(b.y1)], fasce: Scansione.fasceInclinate(c, 5) };
  });
  check(pw.b && Math.abs(pw.b[0] - 60) < 15 && Math.abs(pw.b[1] - 132) < 18 && pw.fasce[0] !== pw.fasce[4], `Scansione riusabile (R-SCN-37): parole lette a fasce raddrizzate, riportate sulla pagina (RIGAB a ${pw.b}, fasce ${pw.fasce.join(" ")})`);
  const cond = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 700; c.height = 1300; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 700, 1300); g.fillStyle = "#111";
    ["MACELLERIA PROVA", "VIA DEI TEST 1", "SPIEDINI AL LIME", "1,742   16,90   29,44", "TAGLIATA DI POLLO", "0,618   16,90   10,44", "HAMBURGER CLASSICO", "0,840   15,90   13,36", "SUSHI MISTO", "0,138   36,90    5,09", "BUSTA BIOCOMPOST", "PEZZI 5  TOTALE 58,43"]
      .forEach((t, i) => { g.save(); g.translate(60, 90 + i * 100); g.scale(0.35, 2.6); g.font = "bold 52px monospace"; g.fillText(t, 0, 0); g.restore(); });
    return { deg: (await Scansione.autoOrient(c)).deg, v: Scansione.lineDir(c).v };
  });
  check(cond.deg === 0, `Scansione riusabile (R-SCN-40): scontrino a lettere strette e alte resta dritto (giro ${cond.deg}°, tratti verticali ${cond.v})`);
  const disp = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 900; c.height = 700; const g = c.getContext("2d");
    g.fillStyle = "#ddd"; g.fillRect(0, 0, 900, 700); g.fillStyle = "#b4dc3c"; g.fillRect(150, 250, 600, 140);
    g.fillStyle = "#1a2a10"; g.font = "bold 90px monospace"; g.fillText("006983", 230, 355);
    const d = Scansione.display(c), none = Scansione.display((() => { const e = document.createElement("canvas"); e.width = 400; e.height = 300; const h = e.getContext("2d"); h.fillStyle = "#eee"; h.fillRect(0, 0, 400, 300); return e; })());
    return { ok: !!d, w: d && d.width, h: d && d.height, none: none === null, uni: typeof Scansione.unisciFoto === "function" };
  });
  check(disp.ok && disp.w > disp.h * 2 && disp.none, `Scansione riusabile (R-SCN-47): display trovato e ritagliato (${disp.w}×${disp.h}), nessun display in un foglio grigio`);
  check(disp.uni, "Scansione riusabile (R-SCN-48): Scansione.unisciFoto disponibile per le altre app");
  const zz = await page.evaluate(() => {
    // otto vero (due anelli con la vita) e zero barrato (ovale con la barra), entrambi «letti» come 8
    const c = document.createElement("canvas"); c.width = 200; c.height = 100; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 200, 100); g.strokeStyle = "#000"; g.lineWidth = 7;
    g.beginPath(); g.ellipse(50, 30, 16, 18, 0, 0, 7); g.stroke(); g.beginPath(); g.ellipse(50, 70, 20, 20, 0, 0, 7); g.stroke();
    g.beginPath(); g.ellipse(150, 50, 22, 40, 0, 0, 7); g.stroke(); g.beginPath(); g.moveTo(135, 82); g.lineTo(165, 18); g.stroke();
    const sym = (x0, x1) => ({ text: "8", bbox: { x0, y0: 8, x1, y1: 92 } });
    const w1 = { text: "8", symbols: [sym(26, 74)] }, w2 = { text: "8", symbols: [sym(124, 176)] };
    const n = Scansione.zeriBarrati(c, [{ paragraphs: [{ lines: [{ words: [w1, w2] }] }] }]);
    return { n, a: w1.text, b: w2.text };
  });
  check(zz.a === "8" && zz.b === "0" && zz.n === 1, `Scansione riusabile (R-SCN-49): zero barrato letto 8 diventa 0, l'8 vero resta (${zz.a} ${zz.b})`);
  // R-SCN-54: pezzo con una fascia di bianco puro in cima (riempimento fuori dalla carta): si rifila prima di unirlo
  const rif = await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 300; c.height = 600; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 300, 600);
    g.fillStyle = "#e8eef0"; g.fillRect(0, 40, 300, 560); g.fillStyle = "#222"; g.font = "20px monospace"; g.fillText("RIGA DI PROVA 5,95", 20, 120);
    const r = Scansione.pezzoRifilato(c); return { w: r.width, h: r.height };
  });
  check(rif.w === 300 && rif.h === 560, `Scansione riusabile (R-SCN-54): pezzo senza la fascia bianca in cima (${rif.w}×${rif.h})`);
  check(!errors.length, "Scansione riusabile: nessun errore JavaScript" + (errors.length ? " → " + errors.join("; ") : ""));
  await ctx.close();
}
// --- Secondo piano riusabile (R-APP-23): sfondo.js da solo, come lo usa un'altra app
{
  const ctx = await browser.newContext({ locale: "it-IT" }), page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url + "favicon.ico"); await page.addScriptTag({ url: url + "sfondo.js" });
  const r = await page.evaluate(async () => {
    const api = ["inizia", "aggiorna", "finisci", "attivo"].every((k) => typeof Sfondo[k] === "function");
    const wav = await Sfondo.humWav().arrayBuffer();
    Sfondo.inizia({ app: "Prova" }); Sfondo.inizia({}); const a = Sfondo.attivo(); Sfondo.finisci(); const b = Sfondo.attivo(); Sfondo.finisci();
    return { api, size: wav.byteLength, a, b, c: Sfondo.attivo() };
  });
  check(r.api && r.size === 44 + 44100 * 12 * 2, `Secondo piano riusabile: window.Sfondo con tono di 12 s (${r.size} byte)`);
  check(r.a && r.b && !r.c, "Secondo piano riusabile: lavori annidati, si ferma solo all'ultimo finisci");
  check(!errors.length, "Secondo piano riusabile: nessun errore JavaScript" + (errors.length ? " → " + errors.join("; ") : ""));
  await ctx.close();
}
// --- Cattura: pieghe distese (R-SCN-27): un foglio con righe ondulate deve uscire con le righe dritte
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url + "?perf=1"); await page.waitForTimeout(600);
  const photo = Buffer.from(await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 1200; c.height = 1600; const g = c.getContext("2d");
    g.fillStyle = "#2d3a4a"; g.fillRect(0, 0, 1200, 1600); g.fillStyle = "#f6f4ee"; g.fillRect(150, 150, 900, 1300);
    /* righe di tabella piegate: un'onda e uno scalino a metà foglio, come una piega */
    g.strokeStyle = "#222"; g.lineWidth = 3;
    for (let i = 0; i < 22; i++) { g.beginPath(); for (let x = 200; x <= 1000; x += 4) { const y = 260 + i * 52 + 14 * Math.sin((x - 200) / 800 * Math.PI) + (x > 600 ? 8 : 0); x === 200 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
    return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/jpeg", .92))).arrayBuffer())];
  }));
  await page.click("#camBtn");
  await page.setInputFiles("#galInput", { name: "piega.jpg", mimeType: "image/jpeg", buffer: photo });
  await page.waitForFunction(() => document.querySelectorAll("#capture .thumb").length === 1 && document.getElementById("loader").hidden, null, { timeout: 120000 });
  const r = await page.evaluate(async () => {
    const im = document.querySelector("#capture .thumb img"); await new Promise((r) => (im.complete && im.naturalWidth ? r() : (im.onload = r)));
    const bmp = await createImageBitmap(await (await fetch(im.src)).blob()), W = 400, H = Math.round(400 * bmp.height / bmp.width), c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d"); g.drawImage(bmp, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data;
    /* si segue una riga da metà foglio verso i due lati: su un foglio disteso resta alla stessa altezza */
    const dark = (x, y) => d[(y * W + x) * 4], cx = W >> 1;
    let y0 = 0, best = 1e9; for (let y = Math.round(H * .45); y < H * .55; y++) if (dark(cx, y) < best) { best = dark(cx, y); y0 = y; }
    const ys = [y0], win = Math.max(2, Math.round(H * .006));
    for (const dir of [-1, 1]) { let y = y0; for (let x = cx + dir; x > W * .15 && x < W * .85; x += dir) { let bb = 1e9, by = y; for (let t = y - win; t <= y + win; t++) if (dark(x, t) < bb) { bb = dark(x, t); by = t; } y = by; ys.push(y); } }
    const spread = Math.max(...ys) - Math.min(...ys), near = ys;
    return { spread: spread / H * 1000, unfold: (window.__perf || []).some((x) => x[0] === "unfold") };
  });
  check(r.unfold && r.spread < 8, `Cattura: le righe ondulate di un foglio piegato escono dritte (scarto ${r.spread.toFixed(1)}‰ dell'altezza; senza distensione è circa 25‰)`);
  check(errors.length === 0, `Pieghe: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- Cattura: ombre delle pieghe (R-SCN-29): un'ombra morbida si schiarisce, una casella grigia stampata resta
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  const shot = async (on) => {
    if (!on) await page.route("**/config.js", async (r) => r.fulfill({ contentType: "text/javascript", body: (await (await fetch(url + "config.js")).text()) + ";window.CONFIG.scan.shade.on=false" }));
    await page.goto(url + "?perf=1"); await page.waitForTimeout(600);
    const photo = Buffer.from(await page.evaluate(async () => {
      const c = document.createElement("canvas"); c.width = 1200; c.height = 1600; const g = c.getContext("2d");
      g.fillStyle = "#2d3a4a"; g.fillRect(0, 0, 1200, 1600); g.fillStyle = "#f4f2ec"; g.fillRect(150, 150, 900, 1300);
      /* ombra morbida verticale (una piega) e una casella grigia stampata con il bordo */
      const gr = g.createLinearGradient(500, 0, 700, 0); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(.45, "rgba(0,0,0,.08)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr; g.fillRect(500, 150, 200, 1300);
      g.fillStyle = "#c8c8c8"; g.fillRect(760, 900, 220, 120); g.strokeStyle = "#222"; g.lineWidth = 3; g.strokeRect(760, 900, 220, 120);
      g.fillStyle = "#222"; g.font = "34px serif"; for (let i = 0; i < 10; i++) g.fillText("Riga di prova numero " + i, 220, 300 + i * 52);
      return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/jpeg", .93))).arrayBuffer())];
    }));
    await page.click("#camBtn");
    await page.setInputFiles("#galInput", { name: "ombra.jpg", mimeType: "image/jpeg", buffer: photo });
    await page.waitForFunction(() => document.querySelectorAll("#capture .thumb").length === 1 && document.getElementById("loader").hidden, null, { timeout: 120000 });
    const r = await page.evaluate(async () => {
      const im = document.querySelector("#capture .thumb img"); await new Promise((r) => (im.complete && im.naturalWidth ? r() : (im.onload = r)));
      const bmp = await createImageBitmap(await (await fetch(im.src)).blob()), W = 300, H = Math.round(300 * bmp.height / bmp.width), c = document.createElement("canvas"); c.width = W; c.height = H;
      const g = c.getContext("2d"); g.drawImage(bmp, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data;
      const avg = (x0, y0, x1, y1) => { let s = 0, n = 0; for (let y = Math.round(y0 * H); y < y1 * H; y++) for (let x = Math.round(x0 * W); x < x1 * W; x++) { s += d[(y * W + x) * 4 + 1]; n++; } return s / n; };
      /* coordinate sulla pagina raddrizzata: il foglio va da 150 a 1050 e da 150 a 1450 */
      const fx = (x) => (x - 150) / 900, fy = (y) => (y - 150) / 1300;
      return { shadow: avg(fx(600), fy(1100), fx(610), fy(1300)), paper: avg(fx(300), fy(1100), fx(400), fy(1300)), box: avg(fx(800), fy(940), fx(940), fy(990)), shade: (window.__perf || []).some((x) => x[0] === "shade") };
    });
    if (!on) await page.unroute("**/config.js");
    return r;
  };
  const off = await shot(false), on = await shot(true);
  const gap = (o) => o.paper - o.shadow, boxRel = (o) => o.box / o.paper;
  check(on.shade && gap(off) > 8 && gap(on) < gap(off) * .5, `Cattura: l'ombra di una piega si schiarisce (scarto dalla carta ${gap(off).toFixed(0)} → ${gap(on).toFixed(0)})`);
  check(Math.abs(boxRel(on) - boxRel(off)) < .04, `Cattura: la casella grigia stampata resta com'è (${(boxRel(off) * 100).toFixed(0)}% → ${(boxRel(on) * 100).toFixed(0)}% della carta)`);
  check(errors.length === 0, `Ombre: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- Cattura: orientamento (Tesseract), raddrizzamento del testo, calamita e controllo dei bordi (R-SCN-20…24)
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 500, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { for (const k of ["showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker"]) Object.defineProperty(window, k, { value: undefined }); });
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  const reqs = [];
  ctx.on("request", (r) => reqs.push(r.url()));
  await page.goto(url);
  await page.waitForTimeout(500);
  const heavy = await page.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name).filter((n) => /jszip|mediabunny|tesseract/.test(n)).concat(window.JSZip ? ["JSZip"] : []));
  check(heavy.length === 0, `Caricamento pigro: all'avvio niente JSZip, Mediabunny né Tesseract${heavy.length ? " → " + heavy.join(", ") : ""}`);
  // foto: foglio con il testo capovolto e stampato storto di 3°, in prospettiva su un tavolo scuro
  const photo = Buffer.from(await page.evaluate(async () => {
    const d = I18N.it, PW = 840, PH = 1188, pg = document.createElement("canvas"); pg.width = PW; pg.height = PH; const g = pg.getContext("2d");
    g.fillStyle = "#f4f0e6"; g.fillRect(0, 0, PW, PH);
    const tx = document.createElement("canvas"); tx.width = PW; tx.height = PH; const t = tx.getContext("2d"); t.fillStyle = "#1a1a1a"; t.font = "24px serif";
    const words = [d.whatBody, d.whatBodyJ, d.whatBodyV, d.whatBody].join(" ").replace(/<[^>]+>/g, "").split(/\s+/); let line = "", y = 90;
    for (const w of words) { const s = line ? line + " " + w : w; if (t.measureText(s).width > PW - 160) { t.fillText(line, 80, y); y += 38; line = w; if (y > PH - 90) break } else line = s }
    g.save(); g.translate(PW / 2, PH / 2); g.rotate(183 * Math.PI / 180); g.drawImage(tx, -PW / 2, -PH / 2); g.restore();
    const c = document.createElement("canvas"); c.width = 1500; c.height = 2000; const G = c.getContext("2d"); G.fillStyle = "#4b3a2a"; G.fillRect(0, 0, 1500, 2000);
    const Q = [[230, 260], [1270, 300], [1310, 1760], [170, 1720]];
    for (let r = 0; r < PH; r++) { const v = r / PH, L = [Q[0][0] + (Q[3][0] - Q[0][0]) * v, Q[0][1] + (Q[3][1] - Q[0][1]) * v], R = [Q[1][0] + (Q[2][0] - Q[1][0]) * v, Q[1][1] + (Q[2][1] - Q[1][1]) * v]; G.save(); G.translate(L[0], L[1]); G.rotate(Math.atan2(R[1] - L[1], R[0] - L[0])); G.drawImage(pg, 0, r, PW, 1, 0, 0, Math.hypot(R[0] - L[0], R[1] - L[1]), 2.2); G.restore(); }
    return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/jpeg", .9))).arrayBuffer())];
  }));
  await page.click("#camBtn");
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.click("#capture .capBig .btn.go")]);
  await fc.setFiles({ name: "foglio.jpg", mimeType: "image/jpeg", buffer: photo });
  await page.waitForFunction(() => document.querySelectorAll("#capture .thumb").length === 1 && document.getElementById("loader").hidden, null, { timeout: 120000 });
  /* la calamita si prova nell'editor di «Angoli a mano»; «Annulla» lascia la pagina automatica */
  await page.click("#capture .straightSeg button >> nth=1");
  await page.waitForSelector("#scanner:not([hidden])");
  const W = 1500, H = 2000;
  const corner = (i) => page.evaluate((i) => { const c = document.querySelectorAll("#scanSvg circle.handle")[i]; return [+c.getAttribute("cx"), +c.getAttribute("cy")]; }, i);
  async function drag(i, x, y) {
    const r = await page.evaluate(() => { const b = document.getElementById("scanSvg").getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; });
    const [cx, cy] = await corner(i), sx = (v) => r[0] + v / W * r[2], sy = (v) => r[1] + v / H * r[3];
    await page.mouse.move(sx(cx), sy(cy)); await page.mouse.down(); await page.mouse.move(sx(x), sy(y), { steps: 8 }); await page.mouse.up();
    return corner(i);
  }
  const snapped = await drag(0, 262, 238);
  check(Math.hypot(snapped[0] - 230, snapped[1] - 260) < 15, `Bordi: calamita, angolo lasciato a 39 px dal vero e agganciato a ${snapped.map((v) => v.toFixed(0))} (vero 230,260)`);
  await page.click("#scanCancel");
  await page.waitForFunction(() => document.getElementById("scanner").hidden && document.getElementById("loader").hidden, null, { timeout: 30000 });
  const out = await page.evaluate(async () => {
    const im = document.querySelector("#capture .thumb img"); await new Promise((r) => (im.complete && im.naturalWidth ? r() : (im.onload = r)));
    const bmp = await createImageBitmap(await (await fetch(im.src)).blob()), c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext("2d"); g.drawImage(bmp, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0, dark = 0;
    const bw = Math.round(c.width * .03), bh = Math.round(c.height * .03);
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (x < bw || y < bh || x >= c.width - bw || y >= c.height - bh) { n++; if (d[(y * c.width + x) * 4] < 110) dark++; }
    const base = new URL("vendor/tesseract/", location.href).href;
    const w = await Tesseract.createWorker("osd", 0, { workerPath: base + "worker.min.js", corePath: base + "tesseract-core-simd.wasm.js", langPath: base.replace(/\/$/, ""), legacyCore: true, legacyLang: true, cacheMethod: "none", workerBlobURL: false });
    const r = (await w.detect(c)).data; await w.terminate();
    return { dark: dark / n * 100, deg: r.orientation_degrees, conf: r.orientation_confidence };
  });
  check(out.dark < 10, `Bordi: pagina automatica senza sfondo lungo i bordi (sfondo nel bordo della pagina: ${out.dark.toFixed(1)}%)`);
  check(out.deg === 0 && out.conf > 2, `Orientamento: foglio capovolto girato dritto (residuo ${out.deg}°, fiducia ${out.conf && out.conf.toFixed(1)})`);
  check(!reqs.some((u) => /lang\/\w+\.traineddata/.test(u)), "Caricamento pigro: prima del salvataggio nessun dato di lingua scaricato");
  check(await page.locator("#ocrText").isChecked(), "PDF ricercabile: casella accesa all'inizio");
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.click("#capture .btn.ok")]);
  const { readFile: readP } = await import("node:fs/promises");
  const pdfB = await readP(await dl.path());
  const font = await page.evaluate(async (b) => {
    const P = await __pdflib(), doc = await P.PDFDocument.load(new Uint8Array(b)), res = doc.getPage(0).node.Resources(), xo = res.lookup(P.PDFName.of("XObject")), names = [];
    for (const [, ref] of xo.entries()) { const st = doc.context.lookup(ref), r2 = st.dict.lookup(P.PDFName.of("Resources")), f = r2 && r2.lookup(P.PDFName.of("Font")); if (f) for (const [, fr] of f.entries()) names.push(String(doc.context.lookup(fr).lookup(P.PDFName.of("BaseFont")))); }
    return names.join(",");
  }, [...pdfB]);
  check(/GlyphLess/.test(font), `PDF ricercabile: livello di testo invisibile sopra la pagina (carattere ${font || "assente"})`);
  const langs = reqs.filter((u) => /lang\/\w+\.traineddata/.test(u)).map((u) => u.split("/").pop());
  check(langs.length === 1 && /^ita\./.test(langs[0]), `Caricamento pigro: al salvataggio scaricata solo la lingua che serve (${langs.join(", ")})`);
  check(errors.length === 0, `Orientamento e bordi: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- condizioni d'uso una volta e note legali (R-PRI-06/07)
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 }, terms: true, tour: true, askBg: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url);
  await page.waitForSelector("#modal:not([hidden]) .terms", { timeout: 8000 }).catch(() => {});
  const m = await page.evaluate(() => ({ t: document.getElementById("modalTitle").textContent, tour: !document.getElementById("tour").hidden, n: document.querySelectorAll("#modalBtns button").length }));
  check(/Prima di cominciare/.test(m.t) && !m.tour && m.n === 1, `Condizioni: alla prima apertura, prima del giro, una finestra con un solo pulsante («${m.t}»)`);
  await page.click("#modalBtns .btn.ok");await page.waitForTimeout(200);
  check(await page.locator("#modal").isVisible() && /Spunta/.test(await page.locator(".termsNeed").textContent()), "Condizioni: senza la casella «Accetto» non chiude");
  await page.locator(".terms .legalLinks button").nth(2).click();await page.waitForTimeout(200);
  const lic = await page.evaluate(() => ({ open: !document.getElementById("legal").hidden, tabs: document.querySelectorAll("#legalTabs button").length, txt: document.getElementById("legalText").textContent }));
  check(lic.open && lic.tabs === 3 && /pdf-lib/.test(lic.txt) && /MPL-2\.0/.test(lic.txt) && /Apache-2\.0/.test(lic.txt) && /Open Font License/.test(lic.txt), "Note legali: dalla finestra, «Licenze» apre le licenze delle librerie e dei caratteri");
  await page.locator("#legalTabs button").nth(0).click();
  check(/sollevare/.test(await page.locator("#legalText").textContent()), "Note legali: le condizioni intere con l'esclusione di responsabilità");
  await page.click("#legalClose");
  await page.click(".terms .check .bx");await page.click("#modalBtns .btn.ok");await page.waitForTimeout(600);
  check(await page.locator("#modal").isHidden() && await page.evaluate(() => localStorage.getItem("terms")) === LEGALV && await page.locator("#tour").isVisible(), "Condizioni: accettate, si chiudono e parte il giro di benvenuto");
  await page.click("#tourSkip").catch(() => {});
  await page.reload();await page.waitForTimeout(1200);
  check(!(await page.locator("#modal .terms").count()) || await page.locator("#modal").isHidden(), "Condizioni: alla seconda apertura non tornano");
  await page.locator("#legalRow button").nth(1).click();await page.waitForTimeout(200);
  check(await page.locator("#legal").isVisible() && /GoatCounter/.test(await page.locator("#legalText").textContent()), "Note legali: in fondo alla pagina, «Privacy» apre l'informativa");
  await page.keyboard.press("Escape");
  check(await page.locator("#legal").isHidden(), "Note legali: Esc chiude");
  check(errors.length === 0, `Condizioni: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- benvenuto (R-BEN): giro del primo avvio una volta sola, novità con ?news=1, «Provalo!» porta a Compila
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 }, askBg: true, tour: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url);
  await page.waitForSelector("#tour:not([hidden])", { timeout: 5000 }).catch(() => {});
  check(await page.locator("#tour").isVisible(), "Benvenuto: al primo avvio compare il giro con la mascotte");
  const titles = [];
  for (let i = 0; i < 5; i++) { titles.push(await page.locator("#tourT").textContent()); if (i < 4) { await page.click("#tourNext"); await page.waitForTimeout(150); } }
  const hole = await page.evaluate(() => { const h = document.getElementById("tourHole").getBoundingClientRect(), v = document.getElementById("actBtn").getBoundingClientRect(); return !document.getElementById("tourHole").classList.contains("none") && h.left <= v.left && h.right >= v.right - 2; });
  check(titles.length === 5 && new Set(titles).size === 5 && hole, `Benvenuto: cinque fumetti, l'ultimo illumina il verbo del titolo (${titles.join(" / ")})`);
  check(/Iniziamo/.test(await page.locator("#tourNext").textContent()), "Benvenuto: l'ultimo fumetto ha «Iniziamo!»");
  await page.click("#tourNext");
  check(await page.locator("#tour").isHidden(), "Benvenuto: «Iniziamo!» chiude il giro");
  await page.reload();await page.waitForTimeout(1200);
  check(await page.locator("#tour").isHidden(), "Benvenuto: alla seconda apertura il giro non torna");
  await page.click("#tourAgain");await page.waitForTimeout(500);
  check(await page.locator("#tour").isVisible(), "Benvenuto: «Rivedi il giro» lo fa ripartire");
  await page.click("#tourSkip");
  check(await page.locator("#tour").isHidden(), "Benvenuto: «Salta» lo chiude");
  await page.goto(url + "?news=1");await page.waitForSelector("#tour:not([hidden])", { timeout: 5000 }).catch(() => {});
  check(/Novità/.test(await page.locator("#tourTag").textContent()) && /Provalo/.test(await page.locator("#tourNext").textContent()), "Novità: fumetto con la versione e «Provalo!»");
  await page.click("#tourNext");await page.waitForTimeout(900);
  check(await page.evaluate(() => document.body.classList.contains("act-fill")), "Novità: «Provalo!» porta a Compila");
  check(errors.length === 0, `Benvenuto: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- Unisci (R-SCN-43): tre pezzi sovrapposti di un foglio lungo (uno capovolto) diventano una pagina
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 } });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url); await page.waitForTimeout(600);
  // foglio finto: righe di «testo» a blocchi e numeri diversi, poi tre pezzi con un tratto in comune
  const parts = await page.evaluate(async () => {
    const W = 700, H = 2600, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    g.fillStyle = "#fbfaf6"; g.fillRect(0, 0, W, H); g.fillStyle = "#222"; let s = 11; const r = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let y = 60; y < H - 60; y += 34) { g.font = `${18 + Math.floor(r() * 6)}px monospace`; let t = ""; const n = 6 + Math.floor(r() * 14); for (let i = 0; i < n; i++) t += "ABCDEFGHKLMNPRSTUVZ0123456789"[Math.floor(r() * 29)]; g.fillText(t, 50 + r() * 40, y); g.fillText((r() * 99).toFixed(2), W - 150, y); }
    for (let i = 0; i < 25; i++) { g.strokeStyle = "#555"; g.lineWidth = 2; g.strokeRect(r() * (W - 80), r() * (H - 80), 20 + r() * 60, 10 + r() * 40); }
    const cut = (y0, y1, flip) => { const p = document.createElement("canvas"); p.width = W + 80; p.height = y1 - y0 + 80; const q = p.getContext("2d"); q.fillStyle = "#3b3f46"; q.fillRect(0, 0, p.width, p.height);
      if (flip) { q.translate(p.width, p.height); q.rotate(Math.PI); } q.drawImage(c, 0, y0, W, y1 - y0, 40, 40, W, y1 - y0); return p.toDataURL("image/jpeg", 0.92).split(",")[1]; };
    return [cut(0, 1100, false), cut(800, 1900, true), cut(1600, 2600, false)];
  });
  await page.click("#actBtn"); await page.waitForTimeout(800);
  await page.setInputFiles("#galInput", parts.map((b, i) => ({ name: `pezzo${i + 1}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(b, "base64") })));
  for (let i = 0; i < 120 && !(await page.evaluate(() => !!document.querySelector(".uniHint"))); i++) await page.waitForTimeout(500);
  check(await page.evaluate(() => !!document.querySelector(".uniHint") && !!document.querySelector(".uniBtn")), "Unisci: con pezzi dello stesso foglio l'app propone di unirli");
  await page.click(".uniHint .btn.go");
  for (let i = 0; i < 120 && (await page.evaluate(() => document.getElementById("unione").hidden)); i++) await page.waitForTimeout(500);
  const sc = await page.evaluate(() => { const cv = document.querySelector("#uniBox canvas"); return { open: !document.getElementById("unione").hidden, w: cv && cv.width, h: cv && cv.height, seams: document.querySelectorAll(".uniSeam").length, title: document.getElementById("uniTitle").textContent }; });
  check(sc.open && /3/.test(sc.title) && sc.seams === 2 && sc.h > sc.w * 3 && sc.h < 2600 * 1.25, `Unisci: un foglio lungo con due giunte (${sc.w}×${sc.h}, «${sc.title}»)`);
  await page.click(".uniMark .btn >> nth=1"); await page.waitForTimeout(400);
  check(await page.evaluate(() => document.querySelectorAll(".uniSeam").length >= 1), "Unisci: le frecce spostano e ricompongono");
  await page.click("#uniDone");
  for (let i = 0; i < 120 && (await page.evaluate(() => document.querySelectorAll("#capture .thumb").length !== 1 || !document.getElementById("loader").hidden)); i++) await page.waitForTimeout(500);
  const af = await page.evaluate(() => ({ n: document.querySelectorAll("#capture .thumb").length, chip: (document.querySelector("#capture .thumb .chip") || {}).textContent, split: [...document.querySelectorAll("#capture .tools .btn")].some((b) => /Separa/.test(b.textContent)), straight: !!document.querySelector(".straightSeg") }));
  check(af.n === 1 && af.chip === "unita" && af.split && !af.straight, "Unisci: «Fatto» lascia una pagina sola, «unita», con «Separa» e senza raddrizzamento");
  await page.click("#capture .tools .btn >> text=Separa"); await page.waitForTimeout(400);
  check(await page.evaluate(() => document.querySelectorAll("#capture .thumb").length === 3), "Unisci: «Separa» riporta i tre pezzi");
  await page.click(".capKind button >> nth=1"); await page.waitForTimeout(300);
  const kind = await page.evaluate(() => ({ on: document.querySelector(".capKind button:nth-child(2)").getAttribute("aria-pressed"), ls: localStorage.getItem("capJoin"), hint: !!document.querySelector(".uniHint"), go: document.querySelector(".uniBtn").classList.contains("go") }));
  check(kind.on === "true" && kind.ls === "1" && !kind.hint && kind.go, "Unisci: «Pezzi da unire» resta scelto e fa di «Unisci» il pulsante principale");
  await page.click("#capture .btns .btn.ok");
  for (let i = 0; i < 120 && (await page.evaluate(() => document.getElementById("unione").hidden)); i++) await page.waitForTimeout(500);
  check(await page.evaluate(() => !document.getElementById("unione").hidden), "Unisci: con i pezzi, «Salva» apre prima «Unisci»");
  check(errors.length === 0, `Unisci: nessun errore${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- Nitidezza (R-JPG-04, R-SCN-55): in JPG con l'interruttore la foto sfocata si corregge e quella nitida no; in Cattura da sola
{
  const errors = [];
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 } });
  const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url + "?perf=1#jpg"); await page.waitForTimeout(800);
  check(await page.locator("#jNit").count() === 1 && await page.evaluate(() => !document.getElementById("jNit").checked), "Nitidezza: interruttore in JPG, spento all'inizio");
  await page.click("label.jNit");
  check(await page.evaluate(() => localStorage.getItem("jNit") === "1"), "Nitidezza: l'interruttore si ricorda");
  await page.evaluate(async () => {
    const mk = async (nome, sfoca) => { const c = document.createElement("canvas"); c.width = 1600; c.height = 1200; const g = c.getContext("2d");
      const t = document.createElement("canvas"); t.width = 1600; t.height = 1200; const h = t.getContext("2d"); h.fillStyle = "#f4f1ea"; h.fillRect(0, 0, 1600, 1200); h.fillStyle = "#222";
      for (let y = 60; y < 1180; y += 46) { h.font = "28px monospace"; h.fillText("SCONTRINO 12,95 RICICLIAMO " + y, 40, y); }
      for (let i = 0; i < 30; i++) { h.strokeStyle = "#333"; h.lineWidth = 3; h.strokeRect(100 + i * 40, 300 + (i % 5) * 120, 30, 60); }
      if (sfoca) g.filter = "blur(3px)"; g.drawImage(t, 0, 0);
      return new File([await new Promise((r) => c.toBlob(r, "image/jpeg", .95))], nome, { type: "image/jpeg" }); };
    const dt = new DataTransfer(); dt.items.add(await mk("mossa.jpg", true)); dt.items.add(await mk("nitida.jpg", false));
    const input = document.getElementById("pickFiles"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.click("#go");
  await page.waitForFunction(() => !document.getElementById("total").hidden, null, { timeout: 180000 });
  const rows = await page.evaluate(() => [...document.querySelectorAll("#rows .row:not(.demo)")].map((r) => r.querySelector(".name").textContent + ":" + [...r.querySelectorAll(".badge")].map((b) => b.textContent).join(",")));
  check(rows.some((r) => /^mossa\.jpg:.*più nitida/.test(r)) && rows.some((r) => /^nitida\.jpg:/.test(r) && !/più nitida/.test(r)), `Nitidezza JPG: corretta solo la foto sfocata (${rows.join(" | ")})`);
  await ctx.close();
  // Cattura: una pagina sfocata su un tavolo scuro si corregge da sola (sessione pulita: niente lavoro da riprendere)
  const ctx2 = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 } });
  const p2 = await ctx2.newPage(); p2.on("pageerror", (e) => errors.push(e.message));
  await p2.goto(url + "?perf=1#pdf"); await p2.waitForTimeout(800);
  await p2.click("#actBtn"); await p2.waitForTimeout(800);
  const b64 = await p2.evaluate(() => { const c = document.createElement("canvas"); c.width = 2000; c.height = 2600; const g = c.getContext("2d"); g.fillStyle = "#2b2f36"; g.fillRect(0, 0, 2000, 2600);
    const t = document.createElement("canvas"); t.width = 2000; t.height = 2600; const h = t.getContext("2d"); h.fillStyle = "#f6f3ec"; h.fillRect(200, 200, 1600, 2200); h.fillStyle = "#1d1d1d";
    for (let y = 320; y < 2340; y += 52) { h.font = "32px serif"; h.fillText("Documento di prova con testo sfocato " + y, 280, y); }
    g.filter = "blur(3.5px)"; g.drawImage(t, 0, 0); return c.toDataURL("image/jpeg", .93).split(",")[1]; });
  await p2.setInputFiles("#galInput", { name: "sfocata.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") });
  await p2.waitForFunction(() => window.__cap && __cap.pages.length === 1 && __cap.pages[0].url && document.getElementById("loader").hidden, null, { timeout: 180000 });
  const nit = await p2.evaluate(() => __cap.pages[0].nitido || null);
  check(nit && nit.fatto && nit.sigma > 1.3, `Nitidezza Cattura: pagina sfocata corretta da sola (${JSON.stringify(nit)})`);
  check(errors.length === 0, `Nitidezza: nessun errore${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx2.close();
}
// --- Pubblicità (R-PRI-08): con ?ads=test i riquadri compaiono nella schermata di lavoro e in «3 · Salva»; in locale nessuna richiesta a Google
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 900 } });
  const page = await ctx.newPage(); const errors = [], google = [];
  page.on("pageerror", (e) => errors.push(e.message)); page.on("request", (r) => { if (/googlesyndication|doubleclick|adservice/.test(r.url())) google.push(r.url()); });
  await page.goto(url + "?ads=test#jpg"); await page.waitForTimeout(800);
  await page.evaluate(async () => {
    const dt = new DataTransfer();
    for (let k = 0; k < 3; k++) { const c = document.createElement("canvas"); c.width = 2400; c.height = 1600; const g = c.getContext("2d"), d = g.createImageData(2400, 1600);
      for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = v; d.data[i + 1] = 255 - v; d.data[i + 2] = v / 2; d.data[i + 3] = 255; }
      g.putImageData(d, 0, 0); dt.items.add(new File([await new Promise((r) => c.toBlob(r, "image/jpeg", .95))], `a${k}.jpg`, { type: "image/jpeg" })); }
    const input = document.getElementById("pickFiles"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.click("#go");
  const lav = await page.waitForFunction(() => { const w = document.getElementById("work"), b = w && w.querySelector(".adBox"); return !w.hidden && b && !b.hidden ? { lbl: b.querySelector(".adLbl").textContent, dopo: b.previousElementSibling && b.previousElementSibling.id } : null; }, null, { timeout: 60000 }).then((h) => h.jsonValue()).catch(() => null);
  check(lav && lav.lbl === "Pubblicità" && lav.dopo === "workActs", `Pubblicità: riquadro A sotto i pulsanti della schermata di lavoro (${JSON.stringify(lav)})`);
  await page.waitForFunction(() => document.getElementById("work").hidden, null, { timeout: 120000 });
  const ris = await page.evaluate(() => { const p = document.getElementById("total").closest(".panel"), b = p.querySelector(".adBox"); return b && !b.hidden && p.lastElementChild === b && document.querySelectorAll(".adBox").length; });
  check(ris === 2, `Pubblicità: riquadro B in fondo a «3 · Salva», uno per posto (${ris})`);
  check(google.length === 0, `Pubblicità: in prova nessuna richiesta a Google (${google.length})`);
  check(errors.length === 0, `Pubblicità: nessun errore${errors.length ? " → " + errors.join("; ") : ""}`);
  const p2 = await ctx.newPage(); const g2 = []; p2.on("request", (r) => { if (/googlesyndication/.test(r.url())) g2.push(r.url()); });
  await p2.goto(url + "#pdf"); await p2.waitForTimeout(1200);
  check(g2.length === 0 && await p2.evaluate(() => !document.querySelector(".adBox") && !!document.querySelector('meta[name="google-adsense-account"]')), "Pubblicità: fuori dal sito pubblicato niente script né riquadri; meta di verifica presente");
  await ctx.close();
}
// --- Pezzi da unire (R-SCN-44): gli scatti si mettono da parte («Ancora» / «Fine, unisci»), un pezzo è di lato, uno capovolto
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 } });
  await ctx.addInitScript(() => { try { localStorage.setItem("capJoin", "1"); } catch (e) {} });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url); await page.waitForTimeout(600);
  const parts = await page.evaluate(async () => {
    const W = 700, H = 2600, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    g.fillStyle = "#fbfaf6"; g.fillRect(0, 0, W, H); g.fillStyle = "#222"; let s = 23; const r = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let y = 60; y < H - 60; y += 34) { g.font = `${18 + Math.floor(r() * 6)}px monospace`; let t = ""; const n = 6 + Math.floor(r() * 14); for (let i = 0; i < n; i++) t += "ABCDEFGHKLMNPRSTUVZ0123456789"[Math.floor(r() * 29)]; g.fillText(t, 50 + r() * 40, y); g.fillText((r() * 99).toFixed(2), W - 150, y); }
    for (let i = 0; i < 25; i++) { g.strokeStyle = "#555"; g.lineWidth = 2; g.strokeRect(r() * (W - 80), r() * (H - 80), 20 + r() * 60, 10 + r() * 40); }
    const cut = (y0, y1, q) => { const w = W + 80, h = y1 - y0 + 80, p = document.createElement("canvas"); p.width = q % 2 ? h : w; p.height = q % 2 ? w : h; const x = p.getContext("2d"); x.fillStyle = "#3b3f46"; x.fillRect(0, 0, p.width, p.height);
      x.translate(p.width / 2, p.height / 2); x.rotate(q * Math.PI / 2); x.drawImage(c, 0, y0, W, y1 - y0, 40 - w / 2, 40 - h / 2, W, y1 - y0); return p.toDataURL("image/jpeg", 0.92).split(",")[1]; };
    return [cut(0, 1100, 0), cut(800, 1900, 1), cut(1600, 2600, 2)];
  });
  await page.click("#actBtn"); await page.waitForTimeout(800);
  const sheet = [];
  for (let i = 0; i < 3; i++) {
    await page.setInputFiles("#camInput", { name: `pezzo${i + 1}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(parts[i], "base64") });
    for (let k = 0; k < 40 && (await page.evaluate(() => document.getElementById("modal").hidden)); k++) await page.waitForTimeout(150);
    sheet.push(await page.evaluate(() => ({ open: !document.getElementById("modal").hidden, title: document.getElementById("modalTitle").textContent, imgs: document.querySelectorAll("#modalBody .pzStrip img").length, btns: [...document.querySelectorAll("#modalBtns .btn")].map((b) => b.textContent), pages: window.__cap ? __cap.pages.length : document.querySelectorAll("#capture .thumb").length, loader: !document.getElementById("loader").hidden })));
    if (i < 2) { page.once("filechooser", () => {}); await page.click("#modalBtns .btn >> text=Ancora"); await page.waitForTimeout(200); }
  }
  check(sheet.every((x, i) => x.open && x.title.includes(String(i + 1)) && x.imgs === i + 1 && x.btns.length === 2 && x.pages === 0 && !x.loader), `Pezzi: dopo ogni scatto solo «Ancora» o «Fine», senza elaborare (${JSON.stringify(sheet.map((x) => x.title + "/" + x.imgs))})`);
  await page.click("#modalBtns .btn.go");
  for (let i = 0; i < 200 && (await page.evaluate(() => document.getElementById("unione").hidden)); i++) await page.waitForTimeout(500);
  const pz = await page.evaluate(() => { const cv = document.querySelector("#uniBox canvas"); return { open: !document.getElementById("unione").hidden, w: cv && cv.width, h: cv && cv.height, title: document.getElementById("uniTitle").textContent }; });
  check(pz.open && /3/.test(pz.title) && pz.h > pz.w * 3 && pz.h < 2600 * 1.25, `Pezzi: «Fine» unisce tutto insieme, anche il pezzo di lato e quello capovolto (${pz.w}×${pz.h}, «${pz.title}»)`);
  await page.click("#uniDone");
  for (let i = 0; i < 200 && (await page.evaluate(() => document.querySelectorAll("#capture .thumb").length !== 1 || !document.getElementById("loader").hidden)); i++) await page.waitForTimeout(500);
  check(await page.evaluate(() => document.querySelectorAll("#capture .thumb").length === 1), "Pezzi: alla fine una pagina sola");
  check(errors.length === 0, `Pezzi: nessun errore${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- Scegliere dove salvare dove manca «Salva con nome» (R-SAV-09): finestra, condivisione o download
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 }, acceptDownloads: true });
  await ctx.addInitScript(() => {
    delete window.showSaveFilePicker; window.__shared = [];
    navigator.canShare = (d) => !!(d && d.files && d.files.length);
    navigator.share = async (d) => { window.__shared.push(d.files.map((f) => f.name + ":" + f.size)); };
  });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url); await page.waitForTimeout(800);
  const run = () => page.evaluate(() => { window.__r = APP.saveBlob("prova.pdf", new Blob(["%PDF-1.4 prova"], { type: "application/pdf" })); });
  await run(); await page.waitForTimeout(300);
  const dlg = await page.evaluate(() => ({ open: !document.getElementById("modal").hidden, title: document.getElementById("modalTitle").textContent, btns: [...document.querySelectorAll("#modalBtns button")].map((b) => b.textContent) }));
  check(dlg.open && /Dove/.test(dlg.title) && dlg.btns.some((b) => /app/.test(b)) && dlg.btns.includes("Scarica"), `Salvataggio sul telefono: chiede dove (${dlg.btns.join(" / ")})`);
  await page.click("#modalBtns button.go"); await page.waitForTimeout(300);
  const sh = await page.evaluate(async () => ({ ok: await window.__r, shared: window.__shared, msg: APP.savedMsg() }));
  check(sh.ok && sh.shared.length === 1 && /^prova\.pdf:/.test(sh.shared[0][0]) && /Mandato/.test(sh.msg), `Salvataggio sul telefono: «Manda a un'app» passa il file al pannello di condivisione («${sh.msg}»)`);
  await run(); await page.waitForTimeout(300);
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 5000 }).catch(() => null), page.click("#modalBtns button.alt")]);
  check(dl && dl.suggestedFilename() === "prova.pdf", "Salvataggio sul telefono: «Scarica» scarica come prima");
  check(errors.length === 0, `Salvataggio sul telefono: nessun errore${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- Chiamate da altre app (R-APP-24): messaggi tra finestre e indirizzo con i parametri
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 } });
  const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push("finestra: " + e.message)));
  await page.goto(url + "tools/chiama.html");
  const r = await page.evaluate(async (app) => {
    const c = document.createElement("canvas"); c.width = 1600; c.height = 1200; const g = c.getContext("2d");
    const im = g.createImageData(1600, 1200); for (let i = 0; i < im.data.length; i += 4) { const v = (i / 4) % 1600; im.data[i] = v % 256; im.data[i + 1] = (v * 3) % 256; im.data[i + 2] = 128; im.data[i + 3] = 255; } g.putImageData(im, 0, 0);
    const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.98));
    const w = window.open(app, "schiaccia"), seen = [];
    return await new Promise((res) => {
      const stop = setTimeout(() => res({ seen, timeout: true }), 90000);
      window.addEventListener("message", (e) => {
        if (e.source !== w || !e.data || !e.data.schiaccia) return; seen.push(e.data.schiaccia);
        if (e.data.schiaccia === "pronta") w.postMessage({ schiaccia: "richiesta", id: "t1", forza: 3, avvia: true, file: [new File([blob], "prova.jpg", { type: "image/jpeg" })] }, location.origin);
        if (e.data.schiaccia === "risultato" || e.data.schiaccia === "errore") { clearTimeout(stop); const f = e.data.file && e.data.file[0]; res({ seen, id: e.data.id, f: f && { nome: f.nome, stato: f.stato, prima: f.prima, dopo: f.dopo, blob: f.blob instanceof Blob, size: f.blob && f.blob.size } }); }
      });
    });
  }, url);
  check(r.seen.join(",") === "pronta,ricevuta,risultato" && r.id === "t1", `Chiamate: messaggi pronta → ricevuta → risultato (${r.seen.join(", ")}${r.timeout ? ", tempo scaduto" : ""})`);
  check(r.f && r.f.stato === "done" && r.f.blob && r.f.size === r.f.dopo && r.f.dopo < r.f.prima && /prova.*\.jpg$/i.test(r.f.nome), `Chiamate: il file torna alleggerito a chi l'ha chiesto (${r.f && r.f.nome}, ${r.f && r.f.prima} → ${r.f && r.f.dopo})`);
  const app = ctx.pages().find((p) => p !== page);
  check(app && await app.evaluate(() => document.body.classList.contains("mode-jpg") && document.querySelector('input[name="jlvl"]:checked').value === "hard"), "Chiamate: tipo dai file (JPG) e forza 3 = Martellata");
  if (app) await app.close();
  const tiny = await page.evaluate(async () => { const c = document.createElement("canvas"); c.width = 64; c.height = 48; c.getContext("2d").fillRect(0, 0, 30, 30); return c.toDataURL("image/jpeg", 0.9); });
  const p2 = await ctx.newPage();
  await p2.goto(url + "?fai=schiaccia&tipo=jpg&forza=1&da=" + encodeURIComponent(tiny) + "&da=" + encodeURIComponent("nonce/manca.pdf"));
  await p2.waitForTimeout(2500);
  const st = await p2.evaluate(() => ({ jpg: document.body.classList.contains("mode-jpg"), lv: document.querySelector('input[name="jlvl"]:checked').value, msg: document.getElementById("msg").textContent, q: location.search }));
  check(st.jpg && st.lv === "soft" && st.q === "", `Chiamate: l'indirizzo sceglie modalità e forza, e i parametri spariscono dalla barra (${st.q || "barra pulita"})`);
  check(/leggere 1 file/.test(st.msg), `Chiamate: un indirizzo illeggibile si segnala («${st.msg}»)`);
  check(errors.length === 0, `Chiamate: nessun errore${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- Temi e mascotte (R-UI-16/17/18/19): scuro, alto contrasto, daltonici, fumetto al tocco
{
  const look = async (o) => {
    const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 }, ...o });
    const page = await ctx.newPage(); const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
    await page.goto(url); await page.waitForTimeout(700);
    const st = await page.evaluate(() => { const cs = (sel, p) => getComputedStyle(document.querySelector(sel))[p]; return { bg: cs("body", "backgroundColor"), panel: cs(".panel", "backgroundColor"), btn: cs(".btn.ok,.btn:not(.alt)", "color"), edge: getComputedStyle(document.querySelector("h1")).webkitTextStrokeColor, word: getComputedStyle(document.querySelector("#modeBtn .face")).color }; });
    return { ctx, page, errors, st };
  };
  let r = await look({ colorScheme: "light" });
  check(r.st.bg === "rgb(111, 208, 242)" && r.st.panel === "rgb(255, 253, 243)", `Temi: il chiaro resta quello di sempre (${r.st.bg}, ${r.st.panel})`);
  await r.page.click("#press"); await r.page.waitForTimeout(300);
  const bub = await r.page.evaluate(() => { const b = document.getElementById("mbub"), m = document.getElementById("press").getBoundingClientRect(), q = b.getBoundingClientRect(); return { on: !b.hidden, txt: b.textContent, near: q.left >= m.right - 40 && q.left <= m.right + 40, tail: getComputedStyle(b, "::before").borderRightColor, react: /react-[cd]/.test(document.getElementById("press").className) }; });
  check(bub.on && bub.txt.length > 3 && !/^mas/.test(bub.txt) && bub.near && bub.react, `Mascotte: al tocco reagisce e parla in un fumetto accanto a lei («${bub.txt}»)`);
  await r.page.waitForTimeout(2600);
  check(await r.page.locator("#mbub").isHidden(), "Mascotte: il fumetto sparisce da solo");
  check(/daltonici/.test(await r.page.locator("#cbBtn").textContent()), "Daltonici: il link in fondo alla pagina c'è");
  await r.page.click("#cbBtn");
  const cbOn = await r.page.evaluate(() => [document.documentElement.classList.contains("cb"), localStorage.getItem("cb"), getComputedStyle(document.body).getPropertyValue("--acc-s").trim()]);
  await r.page.reload(); await r.page.waitForTimeout(500);
  const cbKeep = await r.page.evaluate(() => document.documentElement.classList.contains("cb"));
  check(cbOn[0] && cbOn[1] === "1" && /d55e00/i.test(cbOn[2]) && cbKeep, `Daltonici: si accende, cambia i colori e resta dopo la riapertura (${cbOn[2]})`);
  check(r.errors.length === 0, `Temi: nessun errore nel chiaro${r.errors.length ? " → " + r.errors.join("; ") : ""}`);
  await r.ctx.close();
  r = await look({ colorScheme: "dark" });
  check(r.st.bg === "rgb(29, 27, 48)" && r.st.btn === "rgb(27, 26, 46)" && r.st.edge === "rgb(12, 11, 22)" && r.st.word === "rgb(27, 26, 46)", `Temi: scuro col telefono scuro, scritte scure sui pulsanti, titolo con contorno scuro e parola della modalità scura (${r.st.bg}, ${r.st.btn}, ${r.st.edge}, ${r.st.word})`);
  await r.ctx.close();
  r = await look({ colorScheme: "light", contrast: "more" });
  check(r.st.bg === "rgb(0, 0, 0)" && r.st.btn === "rgb(0, 0, 0)", `Temi: alto contrasto con «Aumenta contrasto» (${r.st.bg})`);
  await r.ctx.close();
}
// --- Compila (R-CPL): terza faccia del verbo, PDF con righe, caselle e caselle in fila → campi, prova, due salvataggi
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 } });
  const page = await ctx.newPage();
  const errors = [], reqs = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => reqs.push(r.url()));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.addInitScript(() => { delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
  await page.goto(url);await page.waitForTimeout(600);
  check(!reqs.some((u) => /compila|pdfjs/.test(u)), "Compila: niente codice di Compila né pdf.js all'avvio");
  await page.click("#actBtn");await page.waitForTimeout(300);await page.click("#actBtn");
  await page.waitForSelector("#fill .fillTray", { timeout: 15000 });
  const t1 = await page.evaluate(() => ({ fill: document.body.classList.contains("act-fill"), lock: document.getElementById("modeBtn").getAria ? 0 : document.getElementById("modeBtn").getAttribute("aria-disabled"), sq: !!document.querySelector("section.squash:not([style*=none])") && getComputedStyle(document.querySelector("section.squash")).display }));
  check(t1.fill && t1.lock === "true" && t1.sq === "none", "Compila: dal verbo (Schiaccia → Cattura → Compila), rullo della modalità fermo su PDF, schermata propria");
  const pdfBytes = await page.evaluate(async () => {
    const P = await __pdflib(), d = await P.PDFDocument.create(), p = d.addPage([595, 842]), f = await d.embedFont(P.StandardFonts.Helvetica);
    const T = (s, x, y) => p.drawText(s, { x, y, size: 11, font: f }), L = (a, b, y) => p.drawLine({ start: { x: a, y }, end: { x: b, y }, thickness: .8 }), B = (x, y, s = 10) => p.drawRectangle({ x, y, width: s, height: s, borderWidth: 1, borderColor: P.rgb(0, 0, 0) });
    T("Cognome", 60, 720); L(115, 300, 718); T("Nome", 320, 720); L(355, 535, 718);
    T("Data di nascita", 60, 690); L(145, 260, 688); T("Telefono", 280, 690); L(330, 535, 688);
    T("Codice fiscale", 60, 630); for (let i = 0; i < 16; i++) B(150 + i * 14, 626, 14);
    B(60, 560); T("Accetto le condizioni del servizio", 76, 562);
    T("Firma", 360, 420); L(400, 535, 418);
    return [...await d.save()];
  });
  await page.setInputFiles("#fill input[type=file]", { name: "iscrizione.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdfBytes) });
  await page.waitForTimeout(500);
  await page.waitForFunction(() => document.getElementById("loader").hidden && document.querySelector(".fbox"), null, { timeout: 120000 });
  const F = await page.evaluate(() => window.__cpl.fields.map((f) => f.type + ":" + f.name + (f.comb ? "×" + f.comb : "")));
  const want = ["text:Cognome", "text:Nome", "date:Data di nascita", "number:Telefono", "text:Codice fiscale×16", "check:Accetto le condizioni del servizio", "sign:Firma"];
  check(want.every((w) => F.includes(w)) && F.length === want.length, `Compila: campi trovati con nome e tipo (${F.join(", ")})`);
  check(reqs.some((u) => /vendor\/pdfjs\/pdf\.min\.mjs/.test(u)) && reqs.some((u) => /compila\/lingue\/it\.js/.test(u)), "Compila: pdf.js e parole della lingua scaricati solo ora");
  await page.locator(".fbox").nth(F.indexOf("number:Telefono")).click();
  await page.waitForSelector(".fsheet");
  await page.locator(".ftypes button").nth(3).click();
  check(await page.locator(".flist").isVisible() && await page.locator(".fready .btn").count() >= 3, "Compila: «Lista» apre voci ed elenchi pronti");
  await page.locator(".fsheet .acts .btn.danger").click();
  check(await page.evaluate(() => window.__cpl.fields.length) === want.length - 1, "Compila: «Elimina campo» toglie il campo");
  await page.click(".fillBar .btn:nth-child(2)");await page.waitForSelector(".ftry");
  check(await page.locator(".ftry input[type=date]").count() === 1 && await page.locator(".ftry input[type=checkbox]").count() === 1, "Prova: calendario sulla data e spunta sulla casella");
  await page.locator(".ftry .ftin").first().fill("Giulia");
  await page.locator(".ftry input[type=date]").fill("1990-03-14");
  await page.click("#fill .acts .btn.ok");await page.waitForSelector(".fbig");
  const saves = [];
  for (const k of [0, 1]) { const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.locator(".fbig").nth(k).click()]); const { readFile: rf } = await import("node:fs/promises"); saves.push({ name: dl.suggestedFilename(), b: [...await rf(await dl.path())] }); }
  const chk = await page.evaluate(async (S) => {
    const P = await __pdflib(), out = [];
    for (const s of S) { const d = await P.PDFDocument.load(new Uint8Array(s.b)), fo = d.getForm(); out.push({ name: s.name, n: fo.getFields().length, cog: fo.getTextField("Cognome").getText() || "", data: fo.getTextField("Data di nascita").getText() || "", cf: fo.getTextField("Codice fiscale").getMaxLength(), js: !!fo.getTextField("Data di nascita").acroField.dict.get(P.PDFName.of("AA")) }); }
    return out;
  }, saves);
  check(chk[0].name === "iscrizione-modello.pdf" && chk[0].n === want.length - 1 && !chk[0].cog && chk[0].cf === 16 && chk[0].js, `Salva modello: PDF compilabile vuoto, ${chk[0].n} campi, codice fiscale da 16, data con formato (${chk[0].name})`);
  check(chk[1].name === "iscrizione-compilato.pdf" && chk[1].cog === "Giulia" && chk[1].data === "14/03/1990", `Salva prova compilata: file a parte con i dati (${chk[1].name}: ${chk[1].cog}, ${chk[1].data})`);
  check(errors.length === 0, `Compila: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- ricevuta su un tavolo di legno (R-SCN-04/35) e anteprima della pagina in una lingua lunga (ucraino, 358 px)
{
  const ctx = await browser.newContext({ locale: "uk-UA", viewport: { width: 358, height: 760 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url + "?perf=1");await page.waitForTimeout(600);
  const png = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 900; c.height = 1600; const g = c.getContext("2d");
    for (let x = 0; x < 900; x += 6) { g.fillStyle = `rgb(${150 + (x * 7 % 40)},${110 + (x * 5 % 25)},${70 + (x * 3 % 20)})`; g.fillRect(x, 0, 6, 1600); }
    g.save(); g.translate(450, 790); g.rotate(.015); g.fillStyle = "#f4f5f2"; g.fillRect(-430, -680, 860, 1350);
    g.fillStyle = "#222"; g.font = "28px Arial"; for (let i = 0; i < 18; i++) g.fillText("Ricevuta riga " + (i + 1) + " ............", -360, -560 + i * 66);
    /* il riquadro stampato (dritto) e una stampa fuori registro, di traverso, come sulla ricevuta delle Poste */
    g.strokeStyle = "#5a2a14"; g.lineWidth = 4; g.strokeRect(-390, 250, 780, 300); for (let y = 290; y < 550; y += 40) { g.beginPath(); g.moveTo(-390, y); g.lineTo(390, y); g.lineWidth = 2; g.stroke(); }
    g.rotate(.025); g.font = "30px Courier New"; g.fillText("SCADENZA RICEVUTA 22A0: 25/02/2027", -370, 330); g.fillText("FRAZ. 55910   SEZ. 03   OPERAZ. 98", -370, 600); g.restore();
    return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/png"))).arrayBuffer())];
  });
  await page.click("#actBtn");await page.waitForTimeout(300);
  await page.setInputFiles("#galInput", { name: "ricevuta.png", mimeType: "image/png", buffer: Buffer.from(png) });
  await page.waitForFunction(() => window.__cap && window.__cap.pages.length && window.__cap.pages[0].blob && document.getElementById("loader").hidden, null, { timeout: 120000 });
  const r = await page.evaluate(async () => {
    const p = window.__cap.pages[0], b = await createImageBitmap(p.blob), c = document.createElement("canvas"); c.width = b.width; c.height = b.height; const g = c.getContext("2d"); g.drawImage(b, 0, 0);
    /* il lato basso del riquadro: riga più scura vicino al 68–75% dell'altezza, a sinistra e a destra */
    const d = g.getImageData(0, 0, c.width, c.height).data, row = (x) => { let best = 0, by = 0; for (let y = Math.round(c.height * .66); y < c.height * .76; y++) { let s2 = 0; for (let dx = -6; dx <= 6; dx++) { const i = (y * c.width + x + dx) * 4; s2 += 765 - d[i] - d[i + 1] - d[i + 2]; } if (s2 > best) { best = s2; by = y; } } return by; };
    return { q: p.q.map((v) => v.map(Math.round)), ratio: b.height / b.width, tilt: Math.abs(row(Math.round(c.width * .2)) - row(Math.round(c.width * .8))) };
  });
  /* angoli veri del foglio (860×1350 ruotato di 0,015 rad attorno a 450,790) */
  const okQ = r.q.every((p, i) => Math.hypot(p[0] - [30, 890, 870, 10][i], p[1] - [104, 117, 1466, 1454][i]) < 10);
  check(okQ && Math.abs(r.ratio - 1350 / 860) < .05, `Ricevuta su legno: lati sul bordo della carta, proporzioni tenute (non A4) (${JSON.stringify(r.q)}, ${r.ratio.toFixed(2)})`);
  check(r.tilt <= 3, `Ricevuta su legno: la stampa di traverso non piega il riquadro dritto (dislivello del lato basso ${r.tilt} px)`);
  await page.locator("#capture img").first().click();await page.waitForTimeout(400);
  if (await page.locator("#viewer").isHidden()) { await page.locator("#capture img").first().click(); await page.waitForTimeout(400); }
  const v = await page.evaluate(() => { const i = document.getElementById("viewImg").getBoundingClientRect(), s = document.getElementById("viewStage").getBoundingClientRect(); return { doc: document.documentElement.scrollWidth, inW: innerWidth, fit: i.left >= s.left - 1 && i.right <= s.right + 1 && i.top >= s.top - 1 && i.bottom <= s.bottom + 1 && s.right <= 358 }; });
  check(v.doc <= 358 && v.inW === 358 && v.fit, `Anteprima della pagina: entra nello schermo anche con le etichette lunghe (pagina ${v.doc} px, immagine dentro: ${v.fit})`);
  check(errors.length === 0, `Ricevuta: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- Modifica (R-EDT): quarta faccia del verbo, testi e immagini di un PDF, Raddrizza, Separa, salvataggio, lavoro ripreso
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 } });
  const page = await ctx.newPage();
  const errors = [], reqs = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => reqs.push(r.url()));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.addInitScript(() => { delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
  await page.goto(url);await page.waitForTimeout(600);
  check(!reqs.some((u) => /modifica\.js/.test(u)), "Modifica: niente codice di Modifica all'avvio");
  for (let i = 0; i < 3; i++) { await page.click("#actBtn"); await page.waitForTimeout(300); }
  await page.waitForSelector("#edit .fillTray", { timeout: 15000 });
  const e1 = await page.evaluate(() => ({ edit: document.body.classList.contains("act-edit"), lock: document.getElementById("modeBtn").getAttribute("aria-disabled"), sub: document.querySelector("#sub,.sub") ? 1 : 1 }));
  check(e1.edit && e1.lock === "true" && reqs.some((u) => /modifica\.js/.test(u)), "Modifica: dal verbo (… → Compila → Modifica), rullo della modalità fermo su PDF, codice scaricato solo ora");
  /* un avviso: titolo, una data in grassetto in mezzo alla riga, una foto messa storta */
  const pdfBytes = await page.evaluate(async () => {
    const P = await __pdflib(), d = await P.PDFDocument.create(), p = d.addPage([595, 842]);
    const f = await d.embedFont(P.StandardFonts.Helvetica), fb = await d.embedFont(P.StandardFonts.HelveticaBold);
    p.drawText("Avviso ai genitori", { x: 60, y: 760, size: 22, font: fb });
    p.drawText("La gita parte il", { x: 60, y: 720, size: 12, font: f });
    p.drawText("14 novembre", { x: 60 + f.widthOfTextAtSize("La gita parte il ", 12), y: 720, size: 12, font: fb });
    const c = document.createElement("canvas"); c.width = 300; c.height = 200; const g = c.getContext("2d"); g.fillStyle = "#e33"; g.fillRect(0, 0, 300, 200); g.fillStyle = "#ff0"; g.fillRect(40, 40, 120, 80);
    const im = await d.embedJpg(await (await new Promise((r) => c.toBlob(r, "image/jpeg", .9))).arrayBuffer());
    p.drawImage(im, { x: 150, y: 380, width: 240, height: 160, rotate: P.degrees(6) });
    return [...await d.save()];
  });
  await page.setInputFiles("#edit input[type=file]", { name: "avviso.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdfBytes) });
  await page.waitForFunction(() => document.getElementById("loader").hidden && window.__edt && window.__edt.pages.length && document.querySelector(".ebox"), null, { timeout: 120000 });
  const r1 = await page.evaluate(() => { const P = window.__edt.pages[0]; return { T: P.T.map((x) => x.str + (x.b ? "*" : "")), I: P.I.length }; });
  check(r1.T.includes("Avviso ai genitori*") && r1.T.includes("La gita parte il") && r1.T.includes("14 novembre*") && r1.I === 1, `Modifica: testi letti dal PDF, la data in grassetto a parte (${r1.T.join(" / ")}; immagini ${r1.I})`);
  const ti = r1.T.indexOf("14 novembre*");
  await page.locator(".ebox.et").nth(ti).click();await page.waitForSelector(".esheet");
  await page.locator(".esheet textarea").fill("21 novembre");
  await page.locator(".esheet .acts .btn.ok").click();
  await page.locator(".ebox.ei").click();await page.waitForSelector(".ebarI");
  await page.locator(".ebarI .egrid .btn").nth(0).click();await page.waitForTimeout(300);
  const ang = await page.evaluate(() => { const m = window.__edt.pages[0].I[0].cur; return Math.atan2(m[1], m[0]) * 180 / Math.PI; });
  check(Math.abs(ang) < .1, `Raddrizza: la foto messa storta torna dritta (${ang.toFixed(2)}°)`);
  await page.locator(".ebarI .edone").click();
  const u0 = await page.evaluate(() => window.__edt.undo.length);
  await page.locator(".erow .eico").first().click();await page.waitForTimeout(200);
  const ang2 = await page.evaluate(() => { const m = window.__edt.pages[0].I[0].cur; return Math.atan2(m[1], m[0]) * 180 / Math.PI; });
  await page.locator(".erow .eico").nth(1).click();await page.waitForTimeout(200);
  check(u0 === 2 && Math.abs(ang2 - 6) < .1 && Math.abs(await page.evaluate(() => { const m = window.__edt.pages[0].I[0].cur; return Math.atan2(m[1], m[0]); })) < .01, `Annulla e Rifai: la rotazione torna e riparte (${ang2.toFixed(1)}°)`);
  await page.locator(".ebar .btn").first().click();
  await page.locator(".epage").click({ position: { x: 60, y: 300 } });
  await page.waitForSelector(".esheet textarea");await page.locator(".esheet textarea").fill("Firma del genitore");
  await page.locator(".esheet .acts .btn.ok").click();
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForFunction(() => document.body.classList.contains("act-edit") && window.__edt && window.__edt.pages.length && document.querySelector(".ebox"), null, { timeout: 60000 }).catch(() => {});
  const back = await page.evaluate(() => { const P = window.__edt.pages[0]; return { a: P.A.length, d: P.T.some((x) => x.e && x.e.str === "21 novembre") }; });
  check(back.a === 1 && back.d, "Lavoro salvato: riaperta l'app, Modifica torna con le modifiche");
  await page.locator(".ebar .btn.ok").click();await page.waitForSelector(".esaveBig");
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.locator(".esaveBig").click()]);
  const { readFile: rf } = await import("node:fs/promises");const out = [...await rf(await dl.path())];
  const chk = await page.evaluate(async (b) => {
    const m = await import(new URL("vendor/pdfjs/pdf.min.mjs", location.href).href);
    const d = await m.getDocument({ data: new Uint8Array(b), isEvalSupported: false }).promise, p = await d.getPage(1), tc = await p.getTextContent();
    return tc.items.map((i) => i.str).join("|");
  }, out);
  check(dl.suggestedFilename() === "avviso-modificato.pdf" && /21 novembre/.test(chk) && !/14 novembre/.test(chk) && /Firma del genitore/.test(chk) && /La gita parte il/.test(chk), `Salva: testo cambiato davvero (il vecchio sparisce), testo nuovo, il resto intatto (${dl.suggestedFilename()}: ${chk.replace(/\|+/g, " / ")})`);
  /* Separa: due «foto» storte su un fondo chiaro, in un'unica immagine */
  await page.evaluate(() => window.Modifica.clear());await page.evaluate(() => window.Modifica.render());
  const two = await page.evaluate(async () => {
    const P = await __pdflib(), d = await P.PDFDocument.create(), p = d.addPage([595, 842]);
    const c = document.createElement("canvas"); c.width = 1240; c.height = 1754; const g = c.getContext("2d"); g.fillStyle = "#eceeed"; g.fillRect(0, 0, c.width, c.height);
    [[380, 450, -.1, "#2a7fd8"], [760, 1200, .14, "#e0582f"]].forEach(([x, y, a, col]) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = "#fff"; g.fillRect(-250, -180, 500, 360); g.fillStyle = col; g.fillRect(-235, -165, 470, 330); g.fillStyle = "#ffd23f"; g.fillRect(-120, -60, 160, 100); g.restore(); });
    const im = await d.embedJpg(await (await new Promise((r) => c.toBlob(r, "image/jpeg", .9))).arrayBuffer());
    p.drawImage(im, { x: 0, y: 0, width: 595, height: 842 });
    return [...await d.save()];
  });
  await page.setInputFiles("#edit input[type=file]", { name: "foto.pdf", mimeType: "application/pdf", buffer: Buffer.from(two) });
  await page.waitForFunction(() => document.getElementById("loader").hidden && window.__edt && window.__edt.pages.length && document.querySelector(".ebox.ei"), null, { timeout: 120000 });
  await page.locator(".ebox.ei").click();await page.waitForSelector(".ebarI");
  await page.locator(".ebarI .egrid .btn").nth(1).click();
  await page.waitForFunction(() => document.getElementById("loader").hidden && window.__edt.pages[0].I.length > 1, null, { timeout: 120000 }).catch(() => {});
  const sp = await page.evaluate(() => window.__edt.pages[0].I.filter((o) => o.k == null).map((o) => Math.round(Math.atan2(o.cur[1], o.cur[0]) * 180 / Math.PI)));
  check(sp.length === 2 && sp.every((a) => a === 0), `Separa: due foto trovate nell'immagine, ognuna dritta e a sé (${sp.length})`);
  check(errors.length === 0, `Modifica: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- giro unico (R-CPL-12/13): Cattura si accorge del modulo; con il giro la fascia e «Avanti: rendi compilabile»
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url);await page.waitForTimeout(600);
  /* foto finta di un modulo: foglio bianco su fondo scuro, etichette e righe */
  const png = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 1400; c.height = 1900; const g = c.getContext("2d");
    g.fillStyle = "#3a3a3a"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#fff"; g.fillRect(100, 100, 1200, 1700);
    g.fillStyle = "#000"; g.font = "28px Arial"; g.strokeStyle = "#000"; g.lineWidth = 2;
    ["Cognome", "Nome", "Indirizzo", "Telefono", "Data", "Firma"].forEach((s, i) => { const y = 300 + i * 150; g.fillText(s, 180, y); g.beginPath(); g.moveTo(400, y + 4); g.lineTo(1200, y + 4); g.stroke(); });
    return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/png"))).arrayBuffer())];
  });
  await page.click("#actBtn");await page.waitForTimeout(300);
  await page.setInputFiles("#galInput", { name: "modulo.png", mimeType: "image/png", buffer: Buffer.from(png) });
  await page.waitForFunction(() => document.getElementById("loader").hidden && document.querySelector(".fillCheck"), null, { timeout: 120000 }).catch(() => {});
  check(await page.locator(".fillCheck").isVisible() && !(await page.locator(".fillCheck input").isChecked()), `Giro: Cattura si accorge del modulo, casella «Rendi compilabile» spenta (${await page.locator(".fillCheck small").textContent().catch(() => "nessuna casella")})`);
  await page.click(".fillCheck .bx");
  check(/Avanti/.test(await page.locator(".capGo").first().textContent().catch(() => "")), "Giro: accesa la casella, il salvataggio diventa «Avanti: rendi compilabile»");
  await page.click(".capGo");
  await page.waitForTimeout(500);
  await page.waitForFunction(() => document.getElementById("loader").hidden && document.querySelector(".fbox"), null, { timeout: 180000 }).catch(() => {});
  const n = await page.evaluate(() => window.__cpl ? window.__cpl.fields.length : 0);
  check(await page.evaluate(() => document.body.classList.contains("act-fill")) && n >= 5, `Giro: «Rendi compilabile» porta le pagine in Compila (${n} campi)`);
  /* da Compila: «Scegli PDF o foto» con una foto apre Cattura con la fascia del giro e «Avanti» */
  await page.click("#actBtn");if (await page.locator("#modal").isVisible()) await page.click("#modalBtns .danger");
  /* Compila → Modifica → Schiaccia → Cattura → Compila */
  for (let i = 0; i < 3; i++) { await page.waitForTimeout(300); await page.click("#actBtn"); }
  await page.waitForSelector("#fill .fillTray");
  await page.setInputFiles("#fill input[type=file]", { name: "modulo.png", mimeType: "image/png", buffer: Buffer.from(png) });
  await page.waitForFunction(() => document.getElementById("loader").hidden && document.querySelector(".fillCheck") && document.querySelector(".capGo"), null, { timeout: 120000 }).catch(() => {});
  check(await page.locator(".fillCheck input").isChecked() && /Avanti/.test(await page.locator(".capGo").first().textContent()), "Giro: da Compila una foto va in Cattura con «Rendi compilabile» già accesa e «Avanti: rendi compilabile»");
  check(errors.length === 0, `Giro: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
// --- lavoro salvato di Cattura e Compila (R-APP-18): riaprendo l'app si torna dove si era; più tardi, nella finestra dei lavori
{
  const ctx = await browser.newContext({ locale: "it-IT", viewport: { width: 400, height: 860 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/fonts.googleapis.com/**", (r) => r.abort());
  await page.goto(url);await page.waitForTimeout(600);
  const png = await page.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 1400; c.height = 1900; const g = c.getContext("2d");
    g.fillStyle = "#3a3a3a"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#fff"; g.fillRect(100, 100, 1200, 1700);
    g.fillStyle = "#000"; g.font = "28px Arial"; g.lineWidth = 2;
    ["Cognome", "Nome", "Indirizzo", "Telefono", "Data", "Firma"].forEach((s, i) => { const y = 300 + i * 150; g.fillText(s, 180, y); g.beginPath(); g.moveTo(400, y + 4); g.lineTo(1200, y + 4); g.stroke(); });
    return [...new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/png"))).arrayBuffer())];
  });
  await page.click("#actBtn");await page.waitForTimeout(300);
  await page.setInputFiles("#galInput", { name: "foglio.png", mimeType: "image/png", buffer: Buffer.from(png) });
  await page.waitForFunction(() => document.getElementById("loader").hidden && document.querySelector("#capture .thumb"), null, { timeout: 120000 });
  await page.locator(".styleSeg, #capture .seg").last().locator("button").nth(2).click().catch(() => {});
  await page.waitForTimeout(3500);
  await page.reload();
  await page.waitForFunction(() => document.body.classList.contains("act-cap") && document.querySelector("#capture .thumb"), null, { timeout: 30000 }).catch(() => {});
  const back = await page.evaluate(() => ({ cap: document.body.classList.contains("act-cap"), n: document.querySelectorAll("#capture .thumb").length, toast: document.getElementById("toast").textContent }));
  check(back.cap && back.n === 1 && /ripreso/.test(back.toast), `Lavoro salvato: riaperta l'app, Cattura torna con la sua pagina (${back.n} pagine, «${back.toast}»)`);
  /* Compila: dalle pagine di Cattura, un campo cambiato, poi ricarico */
  await page.click("#capture .fillCheck .bx").catch(() => {});
  await page.click(".capGo").catch(() => {});
  await page.waitForFunction(() => document.getElementById("loader").hidden && document.querySelector(".fbox"), null, { timeout: 180000 }).catch(() => {});
  const n0 = await page.evaluate(() => window.__cpl ? window.__cpl.fields.length : 0);
  await page.locator(".fbox").first().click();await page.waitForSelector(".fsheet");
  await page.locator(".ftypes button").nth(1).click();await page.click(".fsheet .acts .btn.ok");
  await page.waitForTimeout(3500);
  await page.reload();
  await page.waitForFunction(() => document.body.classList.contains("act-fill") && document.querySelector(".fbox"), null, { timeout: 60000 }).catch(() => {});
  const f = await page.evaluate(() => window.__cpl ? { n: window.__cpl.fields.length, t: window.__cpl.fields[0] && window.__cpl.fields[0].type } : { n: 0 });
  check(n0 > 0 && f.n === n0 && f.t === "number", `Lavoro salvato: riaperta l'app, Compila torna con i campi e le modifiche (${f.n} campi, primo: ${f.t})`);
  /* più tardi: niente ritorno automatico, il lavoro sta nella finestra dei lavori */
  await page.evaluate(() => new Promise((res) => { const r = indexedDB.open("schiaccia", 3); r.onsuccess = () => { const tx = r.result.transaction("jobs", "readwrite"), st = tx.objectStore("jobs"); st.getAll().onsuccess = (e) => { e.target.result.forEach((j) => { j.t -= 3600000; st.put(j, j.id); }); }; tx.oncomplete = res; }; }));
  await page.reload();
  await page.waitForSelector("#modal:not([hidden]) .job", { timeout: 15000 }).catch(() => {});
  const card = await page.locator("#modal .job .ty").first().textContent().catch(() => "");
  check(/Compila/.test(card) && !(await page.evaluate(() => document.body.classList.contains("act-fill"))), `Lavoro salvato: dopo un'ora il lavoro aspetta nella finestra dei lavori («${card}»)`);
  await page.click("#modal .job .jgo").catch(() => {});
  await page.waitForFunction(() => document.body.classList.contains("act-fill") && document.querySelector(".fbox"), null, { timeout: 60000 }).catch(() => {});
  check(await page.evaluate(() => window.__cpl && window.__cpl.fields.length) === n0, "Lavoro salvato: «Riprendi» riporta in Compila");
  check(errors.length === 0, `Lavoro salvato: nessun errore JavaScript${errors.length ? " → " + errors.join("; ") : ""}`);
  await ctx.close();
}
await browser.close(); server.close();
console.log(failed ? `\n${failed} controlli falliti` : "\nTutto a posto");
process.exit(failed ? 1 : 0);
