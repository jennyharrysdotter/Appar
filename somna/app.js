"use strict";
const R = Rules, $ = id => document.getElementById(id), DB = "somna_db", GH = "somna_gh";
const START = { v: 1, nights: {}, watch: {}, thoughts: null, tonight: null, voice: true, rate: .8, scan: { type: "upp", min: 10 }, set: { bed: "23:00", rise: "07:00", changed: null } };
const EVE = [
  { t: "Telefonen använder jag i soffan, inte i sängen.", on: false, g: null },
  { t: "När jag lägger ifrån mig telefonen lägger jag mig på spikmattan i svagt ljus.", on: true, g: "matta" },
  { t: "Jag går till sängen när jag är sömnig och släcker direkt. Är jag klarvaken efter en stund går jag upp igen.", on: false, g: null }
].map(s => ({ ...s, since: null, kept: false, rested: false }));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast("Kunde inte spara. Telefonens lagring kan vara full."); return false; } }
function clean(x) { // släpper bara igenom kända fält, även från en importerad säkerhetskopia
  const o = structuredClone(START); o.eve = { steps: structuredClone(EVE), snooze: null }; if (!x || typeof x !== "object") return o;
  const day = /^\d{4}-\d{2}-\d{2}$/, num = (v, max) => Number.isFinite(v) && v >= 0 && v <= max ? v : 0;
  for (const [k, n] of Object.entries(x.nights || {})) if (day.test(k) && n && !R.calc(n).err) o.nights[k] = {
    out: n.out, wake: n.wake, up: n.up, onset: num(n.onset, 960), waso: num(n.waso, 960), rest: num(n.rest, 5) || null,
    body: [].concat(n.body || []).filter((x, i, a) => ["lugn", "varv", "kropp", "ben"].includes(x) && a.indexOf(x) === i), // var ett enda svar före 1.3
     ease: typeof n.ease === "boolean" ? n.ease : null, warm: n.warm === true,
    med: ["ingen", "tablett", "melatonin"].includes(n.med) ? n.med : "ingen", amt: ["1/4", "1/2", "1"].includes(n.amt) ? n.amt : null };
  for (const [k, w] of Object.entries(x.watch || {})) if (day.test(k) && w && num(w.sleep, 1440)) o.watch[k] = { sleep: num(w.sleep, 1440), awake: num(w.awake, 1440) };
  if (x.thoughts && day.test(x.thoughts.key)) o.thoughts = { key: x.thoughts.key, text: String(x.thoughts.text || "").slice(0, 5000) };
  if (x.tonight && day.test(x.tonight.key)) o.tonight = { key: x.tonight.key, pill: x.tonight.pill === true };
  if (x.eve && Array.isArray(x.eve.steps)) {
    o.eve.steps = o.eve.steps.map((d, i) => { const s = x.eve.steps[i]; return !s ? d : { t: String(s.t || "").slice(0, 300), on: s.on === true, g: d.g, since: day.test(s.since) ? s.since : null, kept: s.kept === true, rested: s.rested === true }; });
    if (day.test(x.eve.snooze)) o.eve.snooze = x.eve.snooze;
  }
  if ([.65, .8, .95].includes(x.rate)) o.rate = x.rate;
  if (x.scan && Object.hasOwn(Guides.SCAN, x.scan.type) && Guides.LENGTHS.includes(x.scan.min)) o.scan = { type: x.scan.type, min: x.scan.min };
  o.voice = x.voice !== false;
  const s = x.set || {}; if (R.mins(s.bed) !== null) o.set.bed = s.bed; if (R.mins(s.rise) !== null) o.set.rise = s.rise;
  if (day.test(s.changed)) o.set.changed = s.changed; return o;
}
let db = clean(read(DB, null)), page = "idag", form = null, toastT;
const save = () => store(DB, db), today = () => R.ymd(new Date());
function toast(t) { $("toast").textContent = t; $("toast").classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => $("toast").classList.remove("on"), 3500); }
const nice = k => { const a = k.split("-").map(Number); return new Date(a[0], a[1] - 1, a[2], 12); };

function go(p) { page = p; if (p === "natt") return nightOpen(); render(); $("view").focus({ preventScroll: true }); scrollTo(0, 0); }
function render() {
  document.querySelectorAll("#tabs button").forEach(b => b.dataset.go === page ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  $("view").innerHTML = ({ idag: vToday, morgon: vMorning, kvall: vEve, vecka: vWeek, mer: vMore }[page])();
  if (page === "vecka") drawNights();
}

// ---- Idag ----
function vToday() {
  const h = new Date().getHours(), t = today(), eve = h >= 19 || h < 4, done = db.nights[t], tip = R.tip(db.nights, t);
  const th = db.thoughts, old = th && th.key <= t && !eve;
  let s = eve
    ? `<h1>Kvällen behöver inte leda till något</h1><p>Du kan inte tvinga fram sömn, och du behöver inte heller. Varva ner för att det är skönt. Lägg dig när du är sömnig, tidigast ${esc(db.set.bed)}.</p>
       ${eveHtml()}<section class="part"><h2>Lägg ifrån dig tankarna</h2><label class="soft small" for="th">Skriv det som snurrar. Det ligger kvar till i morgon.</label>
       <textarea id="th">${esc(th && th.key === R.nightKey(new Date()) ? th.text : "")}</textarea><button class="main" data-act="thoughts">Lägg undan till i morgon</button></section>`
    : `<h1>${h < 11 ? "God morgon" : "Hej"}</h1>`;
  if (!eve) s += `<h2>${esc(tip[0])}</h2><p>${esc(tip[1])}</p>`;
  s += `<section class="part"><h2>${done ? "Natten är sparad" : "Hur var natten?"}</h2><p class="soft">${done ? "Du behöver inte tänka mer på den." : "Uppskatta på ett ungefär. Det tar under en minut."}</p>
    <button class="${done || eve ? "quiet" : "main"}" data-act="morning">${done ? "Ändra eller fyll i en tidigare natt" : "Fyll i natten"}</button></section>`;
  if (old) s += `<section class="part"><h2>Det du la undan</h2><p>${esc(th.text).replace(/\n/g, "<br>")}</p><button class="quiet" data-act="clearThoughts">Ta bort</button></section>`;
  return s;
}

// ---- Min kväll ---- Inga bockar, sviter eller påminnelser.
function eveHtml() {
  const e = db.eve, on = e.steps.filter(s => s.on && s.t); let ch = false;
  on.forEach(s => { if (!s.since) { s.since = today(); ch = true; } }); if (ch) save();
  const q = R.eveAsk(e, today()), s = q && e.steps[q.i];
  return `<section class="part"><h2>Min kväll</h2>${on.length ? `<ul class="steps">${on.map(x => `<li>${esc(x.t)}</li>`).join("")}</ul>` : `<p>Inga steg just nu.</p>`}
    ${on.some(x => x.g === "matta") ? `<button class="main" data-act="mat">Starta spikmattan, cirka 15 minuter</button>` : ""}
    <button class="quiet" data-act="scan">Kroppsscanning, 5 till 20 minuter</button>
    ${!q ? "" : q.kind === "keep" ? `<p><b>Känns det skönt att behålla?</b><br>${esc(s.t)}</p><button class="quiet" data-act="eveKeep" data-i="${q.i}">Ja, behåll</button><button class="quiet" data-act="eveRest" data-i="${q.i}">Låt det vila</button>`
      : `<p><b>Vill du lägga till ett steg?</b><br>${esc(s.t)}</p><button class="quiet" data-act="eveAdd" data-i="${q.i}">Lägg till</button><button class="quiet" data-act="eveWait">Inte än</button>`}
    <button class="text" data-act="eveEdit">Ändra stegen</button></section>`;
}
function vEve() {
  return `<h1>Min kväll</h1><p>Högst tre steg, gärna kopplade till något du redan gör. Ett räcker långt.</p>${db.eve.steps.map((s, i) => `<section class="part"><label class="q" for="e${i}">Steg ${i + 1}</label><textarea id="e${i}" maxlength="300">${esc(s.t)}</textarea><label class="check"><input type="checkbox" id="c${i}"${s.on ? " checked" : ""}> Visa på kvällen</label></section>`).join("")}<button class="main" data-act="eveSave">Spara stegen</button><button class="quiet" data-act="back">Avbryt</button>`;
}

// ---- Morgon ----
function openMorning(key) {
  const last = Object.keys(db.nights).sort().pop(), p = last ? db.nights[last] : null;
  form = { key, ...(db.nights[key] ? structuredClone(db.nights[key]) : { out: p ? p.out : db.set.bed, wake: db.set.rise, up: db.set.rise, onset: null, waso: null, rest: null, body: [], ease: null, warm: false, med: db.tonight && db.tonight.key === key && db.tonight.pill ? "tablett" : "ingen", amt: null }) };
  // Insomningen sparas som minuter men fylls i som klockslag. Ingen sömn alls: insomningen räcker till uppstigningen.
  const saved = !!db.nights[key]; form.none = saved && form.onset === R.span(form.out, form.up);
  form.asleep = saved && !form.none ? R.hhmm(R.mins(form.out) + form.onset) : "";
  if (form.none) form.waso = null;
  go("morgon");
}
function chips(name, title, opts) {
  return `<fieldset><legend>${title}</legend><div class="chips">${opts.map(([v, l]) => `<button type="button" data-chip="${name}" data-v='${JSON.stringify(v)}' aria-pressed="${form[name] === v}">${l}</button>`).join("")}</div></fieldset>`;
}
const BODY = [["lugn", "Lugn"], ["varv", "Uppvarvad"], ["kropp", "Pirr i kroppen"], ["ben", "Pirr i benen"]];
function bodyChips() {
  return `<fieldset><legend>Hur var kroppen när du la dig?</legend><p class="soft small">Välj flera om det stämmer.</p><div class="chips">${BODY.map(([v, l]) => `<button type="button" data-body="${v}" aria-pressed="${form.body.includes(v)}">${l}</button>`).join("")}</div></fieldset>`;
}
function vMorning() {
  const f = form, day = k => nice(k).toLocaleDateString("sv-SE", { weekday: "long", day: "numeric", month: "long" });
  const keys = [...Array(14)].map((_, i) => R.addDays(today(), -i)); if (!keys.includes(f.key)) keys.push(f.key);
  return `<h1>Hur var natten?</h1><p><label class="q" for="nk">Natten till</label><select id="nk">${keys.map(k => `<option value="${k}"${k === f.key ? " selected" : ""}>${day(k)}${db.nights[k] ? ", sparad" : ""}</option>`).join("")}</select></p><p class="soft">Gissa. Ungefär räcker.</p>
  <div class="times"><label for="t-out">Släckte för att sova</label><input type="time" id="t-out" data-t="out" value="${f.out}">
  ${f.none ? "" : `<label for="t-asleep">Somnade ungefär</label><input type="time" id="t-asleep" data-t="asleep" value="${f.asleep}">
  <label for="t-wake">Vaknade för gott</label><input type="time" id="t-wake" data-t="wake" value="${f.wake}">`}
  <label for="t-up">Gick upp</label><input type="time" id="t-up" data-t="up" value="${f.up}"></div>`
  + chips("none", "Fick du någon sömn?", [[false, "Ja"], [true, "Nej, inget alls"]])
  + (f.none ? "" : chips("waso", "Vaken efter att du somnat, sammanlagt", [[0, "Inget"], [15, "15 min"], [30, "½ tim"], [60, "1 tim"], [90, "1½ tim"], [120, "2 tim"], [180, "3 tim"], [240, "4 tim"]]))
  + chips("rest", "Hur utvilad känner du dig?", [[1, "Inte alls"], [2, "Lite"], [3, "Sådär"], [4, "Ganska"], [5, "Utvilad"]])
  + bodyChips()
  + (f.body.includes("ben") ? chips("ease", "Släppte pirret i benen när du rörde på dig?", [[true, "Ja"], [false, "Nej"]]) : "")
  + chips("warm", "Vaknade du varm eller svettig?", [[false, "Nej"], [true, "Ja"]])
  + chips("med", "Tog du något för sömnen?", [["ingen", "Nej"], ["tablett", "Sömntablett"], ["melatonin", "Melatonin"]])
  + (f.med === "tablett" ? chips("amt", "Hur mycket?", [["1/4", "¼"], ["1/2", "½"], ["1", "Hel"]]) : "")
  + `<div id="fe" role="alert"></div><button class="main" data-act="saveNight">Spara natten</button><button class="quiet" data-act="back">Avbryt</button>`;
}
function saveNight() {
  const f = { ...form }, bad = [f.out, f.up].some(t => R.mins(t) === null);
  if (f.none && !bad) { f.wake = f.up; f.onset = R.span(f.out, f.up); f.waso = 0; }
  const miss = f.rest === null || (!f.none && (R.mins(f.asleep) === null || f.waso === null));
  if (!f.none && !miss && !bad) f.onset = R.span(f.out, f.asleep);
  const err = miss ? "Fyll i när du somnade, hur länge du var vaken och hur utvilad du är. Resten är frivilligt."
    : !f.none && !bad && R.mins(f.wake) !== null && f.onset > R.span(f.out, f.wake) ? "Du verkar ha somnat innan du släckte eller efter att du vaknade. Kontrollera klockslagen." : R.calc(f).err;
  if (err) { $("fe").innerHTML = `<p class="err">${esc(err)}</p>`; return; }
  const { key, none, asleep, dirty, ...n } = f; if (!n.body.includes("ben")) n.ease = null; if (n.med !== "tablett") n.amt = null;
  db.nights[key] = n; if (save()) { form = null; go("idag"); toast("Natten till " + nice(key).toLocaleDateString("sv-SE", { weekday: "long" }) + " är sparad."); }
}

// ---- Vecka ----
function vWeek() {
  const t = today(), list = R.range(db.nights, t, 7), s = R.summary(list), prev = R.summary(R.range(db.nights, t, 7, 7));
  let h = `<h1>Senaste veckan</h1>`;
  if (!list.length) return h + `<p>Här syns mönstret när du har fyllt i några nätter. Enstaka nätter säger inte så mycket.</p><button class="main" data-act="morning">Fyll i natten</button>` + watchList();
  h += `<ul class="nights" id="bars"></ul><div class="axis" id="axis"></div><div class="key"><span>Sov</span><span>Vaken i sängen</span></div>`;
  if (!s) h += `<p>Efter tre nätter visas ett genomsnitt.</p>`;
  else {
    h += `<dl><dt>Insomning</dt><dd>${R.dur(s.onset)}</dd><dt>Vaken i sängen, totalt</dt><dd>${R.dur(s.awake)}</dd><dt>Sömn, din uppskattning</dt><dd>${R.dur(s.sleep)}</dd><dt>Nätter utan sömntablett</dt><dd>${s.count - s.pill} av ${s.count}</dd>${s.warm ? `<dt>Nätter du vaknade varm</dt><dd>${s.warm} av ${s.count}</dd>` : ""}</dl>`;
    if (prev) { const d = s.onset - prev.onset; h += `<p>${Math.abs(d) < 10 ? "Insomningen är ungefär som veckan före." : `Insomningen tar ${R.dur(Math.abs(d))} ${d < 0 ? "kortare" : "längre"} tid än veckan före.`}</p>`; }
    const both = list.filter(x => db.watch[x.key]);
    if (both.length >= 3) { const w = both.reduce((a, x) => a + db.watch[x.key].sleep, 0) / both.length, o = both.reduce((a, x) => a + x.c.sleep, 0) / both.length; h += `<section class="part"><h2>Klockans bild</h2><p>Samma nätter uppskattar klockan ${R.dur(w)} sömn och du ${R.dur(o)}. Klockor missar ofta stilla vakenhet. ${w - o >= 45 ? "Skillnaden kan ändå vara ett tecken på att du sover mer än det känns." : "Det är hur du mår på dagen som är viktigast."}</p></section>`; }
  }
  h += `<section class="part">${planHtml()}</section>`;
  if (R.legs(db.nights, t)) h += `<section class="part"><h2>Pirret i benen</h2><p>Flera nätter har det pirrat i benen och släppt när du rört dig. Det mönstret kan passa med restless legs, som ibland hänger ihop med järnbrist. Appen kan inte avgöra det, men ett blodprov kan ge besked. Ta inte järn utan prov.</p></section>`;
  return h + watchList();
}
function watchList() {
  const k = Object.keys(db.watch).sort().reverse().slice(0, 14); if (!k.length) return "";
  return `<section class="part"><h2>Klockans nätter</h2><p class="soft small">Klockans uppskattning, för den som är nyfiken. Din egen känsla väger tyngre.</p><dl id="wl">${k.map(x => `<dt>${nice(x).toLocaleDateString("sv-SE", { weekday: "short", day: "numeric", month: "short" })}</dt><dd>${R.dur(db.watch[x].sleep)}${db.watch[x].awake ? `<br><span class="soft small">vaken ${R.dur(db.watch[x].awake)}</span>` : ""}</dd>`).join("")}</dl></section>`;
}
function planHtml() {
  const p = R.proposal(db.nights, db.set, today()), base = `<h2>Din sovtid</h2><p>Tidigast ${esc(db.set.bed)}, upp ${esc(db.set.rise)}.`;
  if (p.kind === "wait") return base + ` Efter fem nätter på en vecka kan appen föreslå en justering.</p>`;
  if (p.kind === "settle") return base + ` Låt ändringen verka en vecka innan du ändrar igen.</p>`;
  if (p.kind === "pill") return base + ` Appen väntar med förslag, eftersom flera nätter var med sömntablett.</p>`;
  if (p.kind === "keep") return base + ` Behåll den, det ser stabilt ut.</p>`;
  if (p.kind === "floor") return base + ` Du är vaken mycket i sängen, men appen kortar inte tiden mer. Fortsätt lägga dig först när du är sömnig.</p>`;
  if (p.kind === "earlier") return base + ` Du sover större delen av tiden i sängen. Du kan prova att lägga dig från ${p.bed}.</p><button class="main" data-act="setBed" data-v="${p.bed}">Prova ${p.bed}</button>`;
  return base + ` Du är vaken en stor del av tiden i sängen. Något kortare tid där kan göra sömnen mer samlad.</p><button class="quiet" data-act="askLater" data-v="${p.bed}">Se förslaget</button><div id="ask"></div>`;
}
function drawNights() {
  const ul = $("bars"); if (!ul) return; const list = R.range(db.nights, today(), 7), off = m => (m - 720 + 1440) % 1440;
  const a = Math.floor(Math.min(...list.map(x => off(R.mins(x.n.out)))) / 60) * 60, b = Math.ceil(Math.max(...list.map(x => off(R.mins(x.n.out)) + x.c.tib)) / 60) * 60;
  for (const x of list) {
    const li = document.createElement("li"), d = document.createElement("span"), tr = document.createElement("div"); d.textContent = nice(x.key).toLocaleDateString("sv-SE", { weekday: "short" });
    tr.className = "track"; tr.setAttribute("role", "img"); tr.setAttribute("aria-label", `Sov ${R.dur(x.c.sleep)}, vaken i sängen ${R.dur(x.c.awake)}`);
    const o = off(R.mins(x.n.out)), on = x.n.onset || 0, sl = R.span(x.n.out, x.n.wake) - on, w = x.n.waso || 0, half = (sl - w) / 2;
    const seg = (s, l, c) => { if (l <= 0) return; const i = document.createElement("i"); i.className = c; i.style.left = (s - a) / (b - a) * 100 + "%"; i.style.width = l / (b - a) * 100 + "%"; tr.append(i); };
    seg(o, x.c.tib, ""); seg(o + on, half, "s"); seg(o + on + half + w, half, "s"); li.append(d, tr); ul.append(li);
  }
  $("axis").innerHTML = `<span>${R.hhmm(a + 720)}</span><span>${R.hhmm((a + b) / 2 + 720)}</span><span>${R.hhmm(b + 720)}</span>`;
}

// ---- Klocka ----
function ghCfg() { const c = read(GH, {}); if (c.src === "minform") { const m = read("minform_gh", {}); return { ...c, url: m.url, key: m.key }; } return c; }
const okUrl = u => { try { const x = new URL(u); return x.protocol === "https:" && x.hostname === "script.google.com" && x.pathname.startsWith("/macros/"); } catch (e) { return false; } };
let syncing = false;
async function sync(force) {
  const c = ghCfg(); if (syncing || !okUrl(c.url) || !c.key || !navigator.onLine || !$("night").hidden) return;
  // Saknas nattens sömn på morgonen räcker en halvtimme sedan förra hämtningen, annars tre timmar.
  const wait = new Date().getHours() >= 5 && !db.watch[today()] ? 18e5 : 3 * 36e5;
  if (!force && c.at && Date.now() - c.at < wait) return;
  syncing = true; const keep = read(GH, {}), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 45000);
  try {
    const u = new URL(c.url); u.searchParams.set("key", c.key); u.searchParams.set("days", "14"); if (force) u.searchParams.set("fresh", "1");
    const j = await (await fetch(u, { signal: ctl.signal, redirect: "follow" })).json();
    if (!j.ok) throw Error(j.error || "Skriptet svarade med ett fel.");
    const w = {}; for (const [k, d] of Object.entries(j.days || {})) if (d && d.sleepMin) w[k] = { sleep: Number(d.sleepMin), awake: Number(d.sl && d.sl.awake) || 0 };
    db.watch = { ...db.watch, ...clean({ watch: w }).watch }; save();
    const e = (j.errors || []).find(x => /^sömn/.test(x));
    store(GH, { ...keep, at: Date.now(), n: Object.keys(w).length, err: e ? "Google lämnade ingen sömndata: " + String(e).slice(0, 120) : null });
  } catch (e) { store(GH, { ...keep, err: e.name === "AbortError" ? "Skriptet svarade inte i tid." : e instanceof SyntaxError || e instanceof TypeError ? "Kunde inte nå skriptet." : String(e.message).slice(0, 160) }); }
  finally { clearTimeout(timer); syncing = false; if (page === "mer" || page === "vecka") render(); }
}
function watchHtml() {
  const c = ghCfg(), mf = read("minform_gh", {}), has = okUrl(c.url) && c.key;
  if (has) return `<p>${c.err ? esc(c.err) : c.at ? `Ansluten. ${c.n} nätter hämtade ${new Date(c.at).toLocaleString("sv-SE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.` : "Ansluten. Inget hämtat ännu."}</p><button class="quiet" data-act="sync">Hämta nu</button><button class="text" data-act="unlink">Koppla från</button>`;
  return (okUrl(mf.url) && mf.key ? `<p>Min Form på den här telefonen är redan kopplad till klockan. Somna kan använda samma koppling och sparar då bara sömnen.</p><button class="main" data-act="useMf">Använd kopplingen från Min Form</button>` : `<p>Ingen koppling från Min Form hittades i den här webbläsaren. Klistra in samma adress och nyckel som där.</p>`)
    + `<details><summary>Fyll i själv</summary><p><label class="q" for="gu">Webbappens adress</label><input id="gu" type="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec"></p><p><label class="q" for="gk">Nyckel</label><input id="gk" type="password" autocomplete="off"></p><button class="quiet" data-act="saveGh">Spara och hämta</button></details>`;
}

// ---- Mer ----
function vMore() {
  return `<h1>Mer</h1><section class="part"><h2>Dina tider</h2><div class="times"><label for="s-bed">Tidigast i säng</label><input type="time" id="s-bed" value="${db.set.bed}"><label for="s-rise">Upp, alla dagar</label><input type="time" id="s-rise" value="${db.set.rise}"></div><p class="soft small">Samma uppstigningstid även på helgen ger kroppen en tydlig rytm.</p><button class="quiet" data-act="saveTimes">Spara tiderna</button></section>
  <section class="part"><h2>Min kväll</h2><p>Stegen visas under Idag från klockan 19.</p><button class="quiet" data-act="eveEdit">Ändra stegen</button><button class="quiet" data-act="mat">Prova spikmattans guide</button><button class="quiet" data-act="scan">Prova kroppsscanningen</button></section>
  <section class="part"><h2>Klockan</h2>${watchHtml()}</section>
  <section class="part"><h2>Rösten i nattläget</h2><p>Somna använder telefonens egen svenska röst, utan musik.</p><fieldset><legend>Tempo</legend><div class="chips">${[[.65, "Långsam"], [.8, "Lugn"], [.95, "Normal"]].map(([v, l]) => `<button data-act="rate" data-v="${v}" aria-pressed="${db.rate === v}">${l}</button>`).join("")}</div></fieldset><button class="quiet" data-act="tryVoice">Provlyssna</button><button class="quiet" data-act="voice" aria-pressed="${db.voice}">${db.voice ? "Stäng av rösten" : "Slå på rösten"}</button></section>
  <section class="part"><h2>Säkerhetskopia</h2><p>Allt ligger bara i den här telefonen. Rensar du webbläsaren försvinner det.</p><button class="quiet" data-act="export">Spara en kopia</button><label class="quiet" for="imp">Läs in en kopia</label><input id="imp" type="file" accept="application/json,.json" hidden></section>
  <section class="part"><h2>När appen inte räcker</h2><p>Somna är självhjälp och ställer inga diagnoser. Ring 1177 för råd om du har svårt att hålla dig vaken på dagen, om någon hör andningsuppehåll eller om du mår sämre. Sluta inte tvärt med sömntabletter du tar regelbundet.</p><p>Har du tankar på att ta ditt liv, ring 112 eller Mind 90101.</p></section>
  <section class="part"><button class="text" data-act="wipe">Radera allt i Somna</button><p class="soft small">Version 1.5</p></section>`;
}
function exportDb() { const a = document.createElement("a"), u = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: "application/json" })); a.href = u; a.download = "somna-" + today() + ".json"; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }

// ---- Natt ---- Ingen klocka, ingen statistik, högst tre val.
const G = {
  tankar: ["Tankarna snurrar", [["Du behöver inte somna nu.", 5], ["Du behöver bara ligga här en stund.", 7], ["Känn hur madrassen bär dig.", 9], ["När en tanke kommer, säg tyst för dig själv: där är en tanke.", 12], ["Du behöver inte svara på den.", 10], ["Den får vara kvar, som ett ljud i ett annat rum.", 14], ["Känn nästa utandning. Låt den ta den tid den tar.", 14], ["Kommer det en ny tanke, är inget fel. Där är en tanke.", 18], ["Är det något viktigt, så är det viktigt i morgon också.", 14], ["Tillbaka till madrassen. Till tyngden.", 20], ["Tankarna får prata. Du behöver inte lyssna klart.", 20], ["Det finns inget du ska klara av här.", 12]]],
  vaken: ["Jag är klarvaken", [["Då behöver du inte ligga kvar.", 5], ["Sätt dig upp först. Res dig när du känner dig stadig.", 9], ["Gå till ett annat rum. Tänd bara en svag lampa.", 9], ["Gör något lugnt som inte spelar någon roll. Några sidor i en bok. En filt i soffan.", 11], ["Låt klockan vara.", 6], ["När ögonlocken blir tunga går du tillbaka till sängen.", 8], ["Är du vaken igen, gör du bara likadant.", 6]]],
  // Långa tystnader, sammanlagt ungefär 15 minuter.
  matta: ["Spikmattan", [["Lägg dig till rätta på mattan. Ta den tid du behöver.", 45], ["Det sticker mest i början. Blir det för mycket, lägg en tunn tröja emellan, eller kliv av.", 60], ["Du ska inte somna här. Du ska bara ligga.", 75], ["Kommer det tankar, så är det här en bra plats för dem.", 95], ["Låt axlarna bli tunga.", 105], ["Pirrar det i kroppen får det pirra.", 115], ["Låt nästa utandning bli lite längre.", 120], ["Det är tyst. Det får vara tyst.", 130], ["Inget att klara av. Inget att bli klar med.", 120], ["Snart är det färdigt. Rör lite på fingrar och tår.", 25], ["Rulla över på sidan och res dig sakta.", 12], ["Är du sömnig går du till sängen. Annars sitter du en stund i svagt ljus.", 8]]],
  vakenPill: ["Jag är klarvaken", [["Du har tagit en sömntablett. Stanna i sängen om du kan, den kan göra dig ostadig.", 8], ["Sitt gärna upp mot kudden en stund.", 9], ["Låt blicken vila på något mörkt.", 10], ["Du behöver inte somna. Du behöver bara ha det så bra som det går.", 14], ["Måste du upp, tänd lampan och håll i dig.", 8], ["Ta inte mer än du har fått ordinerat.", 8], ["Lägg dig ner igen när kroppen känns tung.", 10]]]
};
let run = 0, lock = null;
const pill = () => !!(db.tonight && db.tonight.key === R.nightKey(new Date()) && db.tonight.pill);
const bar = c => { document.querySelector("meta[name=theme-color]").content = c || (matchMedia("(prefers-color-scheme: dark)").matches ? "#101A24" : "#DCE4EA"); };
function nightOpen() {
  $("night").hidden = false; bar("#000000"); ["view", "tabs"].forEach(x => { $(x).inert = true; });
  if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => { });
  nightHome();
}
function nightHome() {
  stop(); $("night").innerHTML = `<div class="in"><h1>Vad är starkast just nu?</h1><button class="pick" data-g="tankar">Tankarna snurrar</button><button class="pick" data-act="scanMenu">Kroppen är uppvarvad</button><button class="pick" data-g="vaken">Jag är klarvaken</button><button class="pill" data-act="pill" aria-pressed="${pill()}">${pill() ? "Sömntablett tagen i kväll. Ändra" : "Jag har tagit sömntablett i kväll"}</button><div class="row"><button data-act="voice">${db.voice ? "Rösten är på" : "Rösten är av"}</button><button data-act="nightClose">Lämna nattläget</button></div></div>`;
}
// Tre varianter och tre längder. Senaste valet ligger kvar.
function scanMenu() {
  stop(); $("night").innerHTML = `<div class="in"><h1>Kroppsscanning</h1><div class="row len" role="group" aria-label="Längd">${Guides.LENGTHS.map(m => `<button data-act="scanLen" data-v="${m}" aria-pressed="${db.scan.min === m}">${m} min</button>`).join("")}</div>${Object.entries(Guides.SCAN).map(([k, v]) => `<button class="pick" data-act="scanGo" data-v="${k}">${v.name}<br><span class="sub">${v.about}</span></button>`).join("")}<div class="row"><button data-act="nightHome">Tillbaka</button></div></div>`;
}
function nightClose() { stop(); $("night").hidden = true; bar(); ["view", "tabs"].forEach(x => { $(x).inert = false; }); if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); go("idag"); sync(); }
function stop() { run++; try { speechSynthesis.cancel(); } catch (e) { } if (lock) { lock.release().catch(() => { }); lock = null; } }
function say(t) {
  return new Promise(done => {
    const max = setTimeout(done, 4000 + t.length * 220), end = () => { clearTimeout(max); done(); };
    if (!db.voice || !("speechSynthesis" in window)) { clearTimeout(max); return setTimeout(done, 1500 + t.length * 45); }
    const v = speechSynthesis.getVoices().find(x => /^sv/i.test(x.lang)), u = new SpeechSynthesisUtterance(t);
    u.lang = "sv-SE"; if (v) u.voice = v; u.rate = db.rate; u.pitch = .9; u.volume = .7; u.onend = end; u.onerror = () => { clearTimeout(max); setTimeout(done, 1500 + t.length * 45); }; speechSynthesis.speak(u);
  });
}
async function guide(name) {
  stop(); const id = run, rows = name === "scan" ? Guides.build(db.scan.type, db.scan.min, db.rate) : G[name === "vaken" && pill() ? "vakenPill" : name][1];
  $("night").innerHTML = `<div class="in"><p class="line" id="ln" aria-live="off"></p><div class="row"><button data-act="nightHome">Avsluta</button></div></div>`;
  if (navigator.wakeLock) navigator.wakeLock.request("screen").then(l => { if (id === run) lock = l; else l.release(); }).catch(() => { });
  for (const [t, p] of rows) { if (id !== run) return; $("ln").textContent = t; await say(t); if (id !== run) return; if (db.voice && p > 20) $("ln").textContent = ""; await new Promise(r => setTimeout(r, p * 1000)); }
  if (id !== run) return; stop();
  $("night").innerHTML = name === "vaken" || name === "matta" ? `<div class="in"><div class="row">${name === "vaken" && !pill() && db.eve.steps.some(s => s.on && s.g === "matta") ? `<button data-g="matta">Spikmattan</button>` : ""}<button data-act="nightHome">Tillbaka</button></div></div>`
    : `<div class="in"><p class="line">${pill() ? "Ligg kvar och vila." : "Ligg kvar om det är skönt. Annars går du upp en stund."}</p><div class="row"><button data-g="${name}">En gång till</button><button data-g="vaken">Jag är klarvaken</button><button data-act="nightHome">Tillbaka</button></div></div>`;
}

// ---- Händelser ----
const A = {
  morning: () => openMorning(today()), back: () => { form = null; go("idag"); }, saveNight, nightHome, nightClose,
  thoughts: () => { const t = $("th").value.trim(); db.thoughts = t ? { key: R.nightKey(new Date()), text: t.slice(0, 5000) } : null; if (save()) toast(t ? "Undanlagt till i morgon." : "Tomt, inget sparat."); },
  clearThoughts: () => { db.thoughts = null; save(); render(); },
  pill: () => { db.tonight = { key: R.nightKey(new Date()), pill: !pill() }; save(); nightHome(); },
  voice: () => { db.voice = !db.voice; save(); $("night").hidden ? render() : nightHome(); },
  tryVoice: () => { if (!("speechSynthesis" in window)) return toast("Telefonen saknar talsyntes."); speechSynthesis.cancel(); const v = speechSynthesis.getVoices(); if (v.length && !v.some(x => /^sv/i.test(x.lang))) toast("Ingen svensk röst hittades i telefonen."); const old = db.voice; db.voice = true; say("Du behöver inte somna nu. Du behöver bara ligga här en stund."); db.voice = old; },
  scan: () => { nightOpen(); scanMenu(); }, scanMenu,
  scanLen: b => { db.scan.min = +b.dataset.v; save(); scanMenu(); }, scanGo: b => { db.scan.type = b.dataset.v; save(); guide("scan"); },
  rate: b => { db.rate = +b.dataset.v; save(); render(); A.tryVoice(); },
  mat: () => { nightOpen(); guide("matta"); }, eveEdit: () => go("kvall"),
  eveKeep: b => { db.eve.steps[+b.dataset.i].kept = true; save(); render(); },
  eveRest: b => { Object.assign(db.eve.steps[+b.dataset.i], { on: false, since: null, rested: true }); save(); render(); toast("Steget vilar. Du kan ta tillbaka det när du vill."); },
  eveAdd: b => { Object.assign(db.eve.steps[+b.dataset.i], { on: true, since: today() }); save(); render(); },
  eveWait: () => { db.eve.snooze = R.addDays(today(), 3); save(); render(); },
  eveSave: () => {
    db.eve.steps.forEach((s, i) => { const t = $("e" + i).value.trim(), on = $("c" + i).checked && !!t; if (on && (!s.on || t !== s.t)) { s.since = today(); s.kept = false; } if (!on) { s.since = null; if (s.on) s.rested = true; } else s.rested = false; s.t = t; s.on = on; });
    if (save()) { go("idag"); toast("Stegen är sparade."); }
  },
  setBed: b => { db.set.bed = b.dataset.v; db.set.changed = today(); save(); render(); toast("Ny tidigaste tid: " + db.set.bed); },
  askLater: b => { $("ask").innerHTML = `<p>Gäller något av det här dig just nu?</p><ul><li>Svårt att hålla dig vaken på dagen</li><li>Epilepsi, bipolär sjukdom eller obehandlad sömnapné</li><li>Arbete eller körning där sömnighet är farlig</li></ul><button class="quiet" data-act="risk">Ja, något av det</button><button class="main" data-act="setBed" data-v="${esc(b.dataset.v)}">Nej, prova från ${esc(b.dataset.v)}</button>`; },
  risk: () => { $("ask").innerHTML = "<p>Behåll då din nuvarande tid. Kortare tid i sängen kan göra dig sömnigare på dagen, och det är inte värt risken.</p>"; },
  saveTimes: () => { const b = $("s-bed").value, r = $("s-rise").value; if (R.mins(b) === null || R.mins(r) === null) return toast("Fyll i båda tiderna."); const w = R.span(b, r); if (w < R.MIN_WINDOW || w > 660) return toast("Lägg minst 6 tim 30 min och högst 11 tim mellan tiderna."); if (b !== db.set.bed || r !== db.set.rise) db.set = { bed: b, rise: r, changed: today() }; if (save()) toast("Sparat."); },
  useMf: () => { store(GH, { src: "minform" }); render(); sync(true); }, sync: () => { toast("Hämtar från klockan …"); sync(true); },
  unlink: () => { localStorage.removeItem(GH); render(); },
  saveGh: () => { const u = $("gu").value.trim(), k = $("gk").value.trim(); if (!okUrl(u)) return toast("Adressen ska börja med https://script.google.com/macros/"); if (!k) return toast("Fyll i nyckeln."); store(GH, { url: u, key: k }); render(); sync(true); },
  export: exportDb, wipe: () => { if (confirm("Radera alla nätter och inställningar i Somna? Det går inte att ångra.")) { localStorage.removeItem(DB); localStorage.removeItem(GH); db = clean(null); go("idag"); toast("Allt är raderat."); } }
};
document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.go) return go(b.dataset.go);
  if (b.dataset.g) return guide(b.dataset.g);
  if (b.dataset.body) { // Lugn utesluter de andra
    const v = b.dataset.body, on = form.body.includes(v), y = scrollY;
    form.body = on ? form.body.filter(x => x !== v) : v === "lugn" ? ["lugn"] : [...form.body.filter(x => x !== "lugn"), v];
    form.dirty = true; render(); scrollTo(0, y); document.querySelector(`[data-body="${v}"]`).focus({ preventScroll: true }); return;
  }
  if (b.dataset.chip) { const n = b.dataset.chip; form[n] = JSON.parse(b.dataset.v); form.dirty = true; const y = scrollY, v = b.dataset.v; render(); scrollTo(0, y); [...document.querySelectorAll(`[data-chip="${n}"]`)].find(x => x.dataset.v === v)?.focus({ preventScroll: true }); return; }
  if (A[b.dataset.act]) A[b.dataset.act](b);
});
document.addEventListener("input", e => { if (form && e.target.dataset.t) { form[e.target.dataset.t] = e.target.value; form.dirty = true; } });
document.addEventListener("change", async e => {
  if (e.target.id === "nk" && form) { // påbörjade svar följer med till en natt som inte redan är sparad
    const k = e.target.value; if (form.dirty && !db.nights[k] && !db.nights[form.key]) { form.key = k; render(); } else openMorning(k); return;
  }
  if (e.target.id !== "imp" || !e.target.files[0]) return;
  try { const j = JSON.parse(await e.target.files[0].text()); if (!j || !j.nights) throw 0; const n = clean(j), c = Object.keys(n.nights).length; if (confirm(`Kopian har ${c} nätter. Den ersätter det som finns i Somna nu.`)) { db = n; save(); render(); toast("Kopian är inläst."); } } catch (x) { toast("Filen gick inte att läsa."); }
  e.target.value = "";
});
let shown = today() + (new Date().getHours() >= 19);
document.addEventListener("visibilitychange", () => { if (document.hidden) return; sync(); const n = today() + (new Date().getHours() >= 19); if (n !== shown && page === "idag" && !($("th") && $("th").value)) render(); shown = n; });
try { speechSynthesis.getVoices(); } catch (e) { }
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
bar(); render(); sync();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { });
