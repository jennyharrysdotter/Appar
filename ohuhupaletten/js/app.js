import { t, getLang, setLang } from './i18n.js';
import * as R from './registry.js';
import { computeBlend, alternativesFor } from './blend.js';
import { generatePalette, shadowsFor, withLch, inDir, DIRECTIONS } from './palette.js';
import { blendSheet, paletteSheet, shareOrDownload } from './sheets.js';
import { viewTools, onToolsAction, onToolsInput, loadGuideImage, onFillAction, onFillFile } from './tools.js';
import { deltaE } from './color.js';
import * as F from './favorites.js';
import { loadImage, analyzePixels, matchPens, nearestPens } from './image.js';
import { normalizeHex } from './color.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = x => (Math.round(x * 10) / 10).toFixed(1);
const FAR = 10; // ΔE över detta = "ingen nära penna"

const BLEND_KEY = 'obl.blend.v1';
const PAL_KEY = 'obl.palette.v1';
const TIP_KEY = 'obl.tip.palette';
const tipSeen = () => { try { return localStorage.getItem(TIP_KEY) === '1'; } catch { return false; } };
const P = { type: 'random', mood: 'all', theme: 'spring', dirs: [], count: 4, anchor: null, locks: [], result: null };
try { Object.assign(P, JSON.parse(localStorage.getItem(PAL_KEY)) || {}); } catch {}
// äldre sparat val (en riktning, 'red' = röd/rosa) -> lista
if (P.dir && P.dir !== 'any' && !(P.dirs || []).length) P.dirs = P.dir === 'red' ? ['red', 'pink'] : [P.dir];
if (!Array.isArray(P.dirs)) P.dirs = [];
delete P.dir;
const savePal = () => { try { localStorage.setItem(PAL_KEY, JSON.stringify(P)); } catch {} };
const PTYPES = ['random', 'mono', 'analog', 'complement', 'triad', 'theme'];
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const DIRS = ['any', 'red', 'pink', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'brown', 'grey'];
const dirsFor = () => (DIR_TYPES.includes(P.type) ? P.dirs : []);
const dirsLabel = ds => ds.map(d => t('dir_' + d).toLowerCase()).join(' + ');
const DIR_TYPES = ['random', 'mono', 'theme'];
const HOLIDAYS = ['christmas', 'easter', 'midsummer', 'halloween', 'valentine', 'newyear'];
const PMOODS = ['all', 'vivid', 'muted', 'pastel', 'dark', 'earthy', 'grey'];
const APP_URL = 'https://jennyharrysdotter.github.io/Appar/ohuhupaletten/';
let installPrompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; if (S.view === 'info') render(); });
addEventListener('appinstalled', () => { installPrompt = null; if (S.view === 'info') render(); });
const isStandalone = () => matchMedia('(display-mode: standalone)').matches;
const inAppBrowser = () => /FBAN|FBAV|Instagram|Snapchat|Messenger|; wv\)/i.test(navigator.userAgent);
const S = {
  view: 'blend', start: null, end: null, n: 5, mode: 'vivid', locks: {}, result: null, error: null,
  m: { q: '', fam: '', grp: '', has: 'all' }, lastCommunity: null,
};
try { Object.assign(S, JSON.parse(localStorage.getItem(BLEND_KEY)) || {}); } catch {}
const saveBlend = () => { try { localStorage.setItem(BLEND_KEY, JSON.stringify({ start: S.start, end: S.end, n: S.n, mode: S.mode, locks: S.locks })); } catch {} };

function toast(msg, ms = 3200) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove('show'), ms);
}

const swStyle = p => (p?.isBlender ? '' : p?.hex ? `background:${p.hex}` : '');
const swClass = p => (p?.isBlender ? 'blendersw' : p?.hex ? '' : 'nohex');
const badge = p => (p.isBlender ? '' : `<span class="badge ${p.hex ? p.hexSource : 'none'}">${t('src' + (p.hex ? p.hexSource : 'none'))}${p.hex && p.uncertain ? ' ≈' : ''}</span>`);
const sub = p => p.name || p.group || '';
const info = k => `<button class="infobtn" data-act="help" data-k="${k}" aria-label="Förklaring">i</button>`;
// Sortering på kod: familj (bokstäver) i bokstavsordning, sedan nummer i stigande ordning.
// Vid samma nummer (t.ex. R015 och R15) kommer koden med inledande nolla först.
const codeKey = c => { const m = c.match(/^([A-Z]*)(\d*)$/) || [, c, '']; return [m[1], m[2] === '' ? -1 : parseInt(m[2], 10), m[2].length]; };
const byCode = (a, b) => { const x = codeKey(a.code), y = codeKey(b.code); return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1] || y[2] - x[2]; };

// ---------------- Beräkning ----------------
function recompute() {
  S.result = null; S.error = null;
  const s = R.getPen(S.start), e = R.getPen(S.end);
  if (!s?.lab || !e?.lab) { if (!s?.lab) S.start = null; if (!e?.lab) S.end = null; return; }
  if (s.code === e.code) { S.error = 'sameEnds'; return; }
  const anchors = { 0: s, [S.n - 1]: e };
  const seen = new Set([s.code, e.code]);
  for (const [k, code] of Object.entries(S.locks)) {
    const i = Number(k), p = R.getPen(code);
    if (i > 0 && i < S.n - 1 && p?.lab && !seen.has(code)) { anchors[i] = p; seen.add(code); } else delete S.locks[k];
  }
  const r = computeBlend({ pens: R.colorPens(), n: S.n, anchors, mode: S.mode });
  if (r.error) S.error = r.error; else S.result = r;
  saveBlend();
}

// ---------------- Vyer ----------------
function render() {
  document.documentElement.lang = getLang();
  $('#tagline').textContent = t('appTagline');
  document.querySelectorAll('[data-t]').forEach(el => (el.textContent = t(el.dataset.t)));
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === S.view));
  const main = $('#main');
  if (S.view === 'blend') main.innerHTML = viewBlend();
  if (S.view === 'palette') main.innerHTML = viewPalette();
  if (S.view === 'favorites') main.innerHTML = viewFavorites();
  if (S.view === 'markers') { main.innerHTML = viewMarkers(); renderMarkerList(); }
  if (S.view === 'info') main.innerHTML = viewInfo();
}

function penButton(which) {
  const p = R.getPen(S[which]);
  if (!p) return `<button class="penbtn empty" data-act="pick" data-which="${which}"><div class="label">${t(which)}</div><div class="sw"></div><div class="nm">${t('choose')}</div></button>`;
  return `<button class="penbtn" data-act="pick" data-which="${which}"><div class="label">${t(which)}</div><div class="sw" style="${swStyle(p)}"></div>
    <div><div class="code">${esc(p.code)}</div><div class="nm">${esc(sub(p))}</div></div></button>`;
}

function viewBlend() {
  const usable = R.colorPens().length;
  if (!usable) {
    return `<div class="card empty"><div class="art"><i></i><i></i><i></i><i></i><i></i></div>
      <h2>${t('noColorsTitle')}</h2><p class="muted">${t('noColorsBody')}</p>
      <button class="btn primary" data-act="go" data-view="markers">${t('goMarkers')}</button></div>`;
  }
  let html = `${S.start || S.end ? `<div class="resetrow"><button class="btn ghost" data-act="resetBlend">↺ ${t('reset')}</button></div>` : ''}<div class="card"><div class="ends">${penButton('start')}
      <button class="swapbtn" data-act="swapEnds" aria-label="${t('swapEnds')}">⇄</button>${penButton('end')}</div></div>
    <div class="card">
      <div class="ctrl"><div><div class="label" style="margin:0">${t('steps')}</div></div>
        <div class="stepper"><button data-act="n" data-d="-1" aria-label="Färre">−</button><span>${S.n}</span><button data-act="n" data-d="1" aria-label="Fler">+</button></div></div>
      <div class="label">${t('path')}</div>
      <div class="seg"><button data-act="mode" data-mode="direct" class="${S.mode === 'direct' ? 'on' : ''}">${t('pathDirect')}</button>
        <button data-act="mode" data-mode="vivid" class="${S.mode === 'vivid' ? 'on' : ''}">${t('pathVivid')}</button></div>
      <p class="small" style="margin:8px 2px 0">${t(S.mode === 'vivid' ? 'pathVividHint' : 'pathDirectHint')}</p>
    </div>`;

  if (S.error) return html + `<div class="note"><span>${t(S.error)}</span></div>`;
  if (!S.result) return html + `<div class="note info"><span>${t('pickBoth')}</span></div>`;

  const r = S.result;
  const anyExternal = r.items.some(x => x.pen.hexSource === 'external');
  const anyUncertain = r.items.some(x => x.pen.uncertain);
  const anyLocked = Object.keys(S.locks).length > 0;
  html += `<div class="card"><div class="row" style="justify-content:space-between;margin-bottom:10px"><h2 style="margin:0;display:flex;align-items:center;gap:8px">${t('yourBlend')} ${info('result')}</h2>
      ${anyLocked ? `<button class="btn ghost" data-act="unlockAll">${t('unlockAll')}</button>` : ''}</div>
    <div class="band">${r.items.map(x => `<div style="background:${x.pen.hex}"></div>`).join('')}</div>
    <div class="ideal" title="Ideal övergång">${r.items.map(x => `<div style="background:${x.targetHex}"></div>`).join('')}</div>
    <div class="legend"><span>${t('bandLegend')}</span>${info('ideal')}</div>
    <div class="stats"><div class="stat"><b>${Math.round(r.evenness * 100)} %</b><span>${t('evenness')}</span>${info('evenness')}</div>
      <div class="stat"><b>ΔE ${fmt(r.steps.reduce((a, b) => a + b, 0) / r.steps.length)}</b><span>${t('avgStep')}</span>${info('step')}</div></div>
    <ul class="steplist">`;
  r.items.forEach((x, i) => {
    const end = i === 0 || i === S.n - 1;
    const locked = !!S.locks[i];
    html += `<li class="stepitem ${end ? '' : 'tap'}" ${end ? '' : `data-act="alts" data-i="${i}"`}>
      <div class="chip-sw" style="background:${x.pen.hex}">${end ? '' : `<i style="background:${x.targetHex}"></i>`}</div>
      <div class="txt"><div class="code">${esc(x.pen.code)}${x.pen.uncertain ? ' <span class="small">≈</span>' : ''}</div><div class="nm">${esc(sub(x.pen))}</div>
        ${end ? '' : `<div class="de ${x.dist > FAR ? 'far' : ''}">ΔE ${fmt(x.dist)} ${t('fromIdeal')}${x.dist > FAR ? ' ⚠' : ''}</div>`}</div>
      ${end ? `<span class="tag">${t(i === 0 ? 'start' : 'end')}</span>`
            : `<button class="lockbtn ${locked ? 'on' : ''}" data-act="lock" data-i="${i}">${locked ? '🔒' : t('lock')}</button>`}
    </li>`;
    if (i < S.n - 1) html += `<li class="gap">ΔE ${fmt(r.steps[i])}</li>`;
  });
  html += `</ul><p class="small" style="margin:10px 2px 0">${t('tapToSwap')}</p>
    <div class="stack-btns"><button class="btn" data-act="saveBlend">♡ ${t('favSave')}</button>
    <button class="btn" data-act="sheetBlend">🖨 ${t('sheetBtn')}</button></div></div>`;
  if (r.maxDist > FAR) html += `<div class="note"><span>⚠ ${t('farWarn')}</span></div>`;
  html += `<div class="note"><span><b>${t('digital')}</b>${t('digitalLong')}${anyExternal ? ' ' + t('externalWarn') : ''}${anyUncertain ? ' ≈ ' + t('uncertain') : ''}</span></div>`;
  return html;
}

function rollPalette() {
  const pens = R.colorPens();
  if (!pens.length) return;
  const locks = P.locks.map(c => R.getPen(c)).filter(p => p?.lab);
  const anchor = P.anchor ? R.getPen(P.anchor) : null;
  const r = generatePalette({ pens, type: P.type, mood: P.mood, theme: P.theme || 'spring', count: P.count, anchor: anchor?.lab ? anchor : null, locks, dir: dirsFor() });
  const fresh = r.bases.map(b => ({ code: b.pen.code, shadows: b.shadows.map(x => x.code) }));
  // Låsta pennor behåller sin plats; nya förslag fyller de olåsta platserna i ordning.
  if (P.result && P.locks.length && P.result.length === P.count) {
    const newOnes = fresh.filter(b => !P.locks.includes(b.code));
    P.result = P.result.map(old => P.locks.includes(old.code) ? (fresh.find(b => b.code === old.code) || old) : newOnes.shift() || old);
  } else P.result = fresh;
  savePal();
}

/** Byt ut en enda grundfärg (plats i) och ge den nya skuggor – övriga ligger kvar orörda. */
function replaceOne(i, code = null) {
  const pens = R.colorPens(); if (!pens.length || !P.result) return;
  const others = P.result.filter((_, j) => j !== i);
  const taken = new Set(others.flatMap(b => [b.code, ...b.shadows]));
  let pick = code;
  if (!pick) {
    const prev = P.result[i].code;
    for (let k = 0; k < 8 && (!pick || pick === prev || taken.has(pick)); k++) {
      const r = generatePalette({ pens, type: P.type, mood: P.mood, theme: P.theme || 'spring', count: P.count,
        locks: others.map(b => R.getPen(b.code)).filter(p => p?.lab), dir: dirsFor() });
      pick = r.bases.map(b => b.pen.code).find(c => !taken.has(c) && c !== prev) || null;
    }
    if (!pick) return toast(t('palNoAlt'));
  }
  const all = withLch(pens);
  const base = all.find(p => p.code === pick);
  taken.add(pick);
  P.result[i] = { code: pick, shadows: shadowsFor(base, all, taken).map(x => x.code) };
  P.locks = P.locks.filter(c => c !== P.result[i].code);
  savePal();
}

function openPalAlternatives(i) {
  const cur = R.getPen(P.result[i].code);
  const taken = new Set(P.result.filter((_, j) => j !== i).flatMap(b => [b.code, ...b.shadows]));
  const W = l => [l[0], l[1] * 1.8, l[2] * 1.8];
  const list = R.colorPens().filter(p => !taken.has(p.code) && p.code !== cur.code)
    .map(p => ({ p, d: deltaE(W(p.lab), W(cur.lab)), real: deltaE(p.lab, cur.lab) })).sort((a, b) => a.d - b.d).slice(0, 24);
  openSheet(`<div class="sheet-head"><div class="row"><h3 class="grow">${t('palAltTitle')}</h3><button class="btn ghost" data-close>${t('close')}</button></div>
      <div class="row" style="margin-top:10px"><div class="chip-sw" style="background:${cur.hex};width:44px;height:44px"></div>
        <div class="grow"><div class="small">${t('palAltNow')}</div><div style="font-weight:700">${esc(cur.code)}</div></div></div></div>
    <ul class="plist" id="paList">${list.map(a => `<li class="prow" data-code="${esc(a.p.code)}"><div class="sw" style="background:${a.p.hex}"></div>
      <div class="txt"><div class="code">${esc(a.p.code)}</div><div class="nm">${esc(sub(a.p))}</div></div><span class="de">ΔE ${fmt(a.real)}</span></li>`).join('')}</ul>`, body => {
    body.querySelector('#paList').addEventListener('click', e => {
      const row = e.target.closest('.prow'); if (!row) return;
      replaceOne(i, row.dataset.code); closeSheet(); render();
    });
  });
}

// ---------- Färger från bild ----------
let IMG = null; // { data, thumb, correct, n, clusters, paperFound, paperUsed, swap: {hex: code}, busy }
function runImageAnalysis() {
  const r = analyzePixels(IMG.data, { correctPaper: IMG.correct, w: IMG.w, cropToPaper: IMG.crop, ignoreBlack: IMG.noBlack });
  Object.assign(IMG, r);
}
function imageItems() {
  if (!IMG?.clusters) return [];
  const pens = R.colorPens();
  const items = matchPens(IMG.clusters, pens, 50);
  // egna byten
  for (const it of items) { const c = IMG.swap[it.hex]; if (c && R.getPen(c)?.lab) { it.pen = R.getPen(c); it.d = deltaE(it.pen.lab, it.lab); it.swapped = true; } }
  // slå ihop om ett byte gav samma penna två gånger
  const seen = new Map(); const out = [];
  for (const it of items) { const ex = seen.get(it.pen.code); if (ex) ex.share += it.share; else { seen.set(it.pen.code, it); out.push(it); } }
  return out.slice(0, IMG.n);
}
function imageToBases(items) {
  const all = withLch(R.colorPens());
  const used = new Set(items.map(i => i.pen.code));
  return items.map(i => ({ code: i.pen.code, shadows: shadowsFor(all.find(p => p.code === i.pen.code), all, used).map(x => x.code) }));
}
function viewImageCard() {
  if (!IMG) return `<div class="card imgcard"><div class="row"><div class="grow"><h2 style="margin:0 0 4px">📷 ${t('imgTitle')}</h2>
      <p class="small" style="margin:0">${t('imgIntro')}</p></div></div>
      <button class="btn" data-act="imgPick" style="width:100%;margin-top:12px">${t('imgPick')}</button></div>`;
  if (IMG.busy) return `<div class="card imgcard"><h2 style="margin:0">📷 ${t('imgTitle')}</h2><p class="muted">${t('imgBusy')}</p></div>`;
  const items = imageItems();
  const total = items.reduce((a, b) => a + b.share, 0) || 1;
  return `<div class="card imgcard">
    <div class="row" style="justify-content:space-between"><h2 style="margin:0">📷 ${t('imgTitle')} ${info('image')}</h2>
      <button class="btn ghost" data-act="imgClear">✕</button></div>
    <img class="imgthumb" src="${IMG.thumb}" alt="">
    <div class="imgopts">
      ${IMG.paperFound || !IMG.correct ? `<button class="optchip ${IMG.correct ? 'on' : ''}" data-act="imgCorrect">${IMG.correct ? '✓ ' : ''}${t('imgOptLight')}</button>` : ''}
      ${IMG.cropped || !IMG.crop ? `<button class="optchip ${IMG.crop ? 'on' : ''}" data-act="imgCrop">${IMG.crop ? '✓ ' : ''}${t('imgOptCrop')}</button>` : ''}
      ${IMG.blackShare > 0.01 || !IMG.noBlack ? `<button class="optchip ${IMG.noBlack ? 'on' : ''}" data-act="imgBlack">${IMG.noBlack ? '✓ ' : ''}${t('imgOptBlack')}</button>` : ''}
    </div>
    <p class="small" style="margin:6px 2px 0">${[IMG.paperUsed ? t('imgPaperOn') : IMG.paperFound ? t('imgPaperOff') : t('imgNoPaper'), IMG.cropped ? t('imgCropped') : '', IMG.blackIgnored ? t('imgBlackOff', Math.round(IMG.blackShare * 100)) : ''].filter(Boolean).join(' ')}</p>
    <div class="ctrl" style="margin:12px 0"><div class="label" style="margin:0">${t('imgCount')}</div>
      <div class="stepper"><button data-act="imgN" data-d="-1" aria-label="Färre">−</button><span>${IMG.n}</span><button data-act="imgN" data-d="1" aria-label="Fler">+</button></div></div>
    ${items.length ? `<div class="band">${items.map(i => `<div style="background:${i.pen.hex};flex:${Math.max(0.35, i.share / total * items.length)}"></div>`).join('')}</div>
    <p class="small" style="margin:8px 2px 0">${t('imgPairHint')}</p>
    <ul class="plist">${items.map((i, k) => `<li class="prow" data-act="imgAlt" data-k="${k}">
        <div class="pair2" aria-label="${t('imgLegendImage')} → ${t('imgLegendPen')}">
          <figure><i style="background:${i.hex}"></i><figcaption>${t('imgCapImage')}</figcaption></figure>
          <span class="arrow">→</span>
          <figure><i style="background:${i.pen.hex}"></i><figcaption>${t('imgCapPen')}</figcaption></figure></div>
        <div class="txt"><div class="code">${esc(i.pen.code)}${i.pen.uncertain ? ' <span class="small">≈</span>' : ''}</div><div class="nm">${esc(sub(i.pen))}</div></div>
        <div style="text-align:right"><div class="de ${i.d > FAR ? 'far' : ''}">ΔE ${fmt(i.d)}${i.d > FAR ? ' ⚠' : ''}</div><div class="small">${Math.round(i.share / total * 100)} %</div></div></li>`).join('')}</ul>
    <p class="small" style="margin:8px 2px 0">${t('imgTapHint')}</p>
    <div class="stack-btns"><button class="btn primary" data-act="imgUse">${t('imgUse')}</button>
      <button class="btn" data-act="imgSave">♡ ${t('favSave')}</button></div>
    <div class="note" style="margin-bottom:0"><span><b>${t('imgNoteTitle')}</b>${t('imgNote')}</span></div>` : `<p class="muted">${t('imgEmpty')}</p>`}
    <button class="btn ghost" data-act="imgPick" style="width:100%;margin-top:8px">${t('imgPickOther')}</button>
  </div>`;
}

function openImageAlternatives(k) {
  const items = imageItems(); const it = items[k]; if (!it) return;
  const exclude = new Set(items.filter((_, j) => j !== k).map(i => i.pen.code));
  const list = nearestPens(it.lab, R.colorPens(), exclude, 20);
  openSheet(`<div class="sheet-head"><div class="row"><h3 class="grow">${t('palAltTitle')}</h3><button class="btn ghost" data-close>${t('close')}</button></div>
      <div class="row" style="margin-top:10px"><div class="chip-sw" style="background:${it.hex};width:44px;height:44px"></div>
        <div class="grow"><div class="small">${t('imgLegendImage')}</div><div style="font-weight:700">${it.hex}</div></div></div></div>
    <ul class="plist" id="iaList">${list.map(a => `<li class="prow" data-code="${esc(a.p.code)}"><div class="sw" style="background:${a.p.hex}${a.p.code === it.pen.code ? ';outline:3px solid var(--ink);outline-offset:2px' : ''}"></div>
      <div class="txt"><div class="code">${esc(a.p.code)}</div><div class="nm">${esc(sub(a.p))}</div></div><span class="de">ΔE ${fmt(a.d)}</span></li>`).join('')}</ul>`, body => {
    body.querySelector('#iaList').addEventListener('click', e => {
      const row = e.target.closest('.prow'); if (!row) return;
      IMG.swap[it.hex] = row.dataset.code; closeSheet(); render();
    });
  });
}

function viewPalette() {
  if (!R.colorPens().length) return viewBlend();
  const anc = P.anchor ? R.getPen(P.anchor) : null;
  const changed = P.result || P.anchor || P.type !== 'random' || P.mood !== 'all' || P.count !== 4;
  let html = `${changed ? `<div class="resetrow"><button class="btn ghost" data-act="resetPal">↺ ${t('reset')}</button></div>` : ''}${viewImageCard()}<div class="card">
      <div class="label" style="display:flex;align-items:center;gap:8px">${t('palType')} ${info('ptype')}</div>
      <div class="chips wrap" style="padding-top:2px">${PTYPES.map(k => `<button data-act="pType" data-v="${k}" class="${P.type === k ? 'on' : ''}">${t('pt_' + k)}</button>`).join('')}</div>
      <p class="small" style="margin:4px 2px 12px">${t('pth_' + P.type)}</p>
      ${P.type === 'theme' ? `
      <div class="label">${t('palSeasons')}</div>
      <div class="chips wrap" style="padding-top:2px">${SEASONS.map(k => `<button data-act="pTheme" data-v="${k}" class="${P.theme === k ? 'on' : ''}">${t('th_' + k)}</button>`).join('')}</div>
      <div class="label" style="margin-top:10px">${t('palHolidays')}</div>
      <div class="chips wrap" style="padding-top:2px">${HOLIDAYS.map(k => `<button data-act="pTheme" data-v="${k}" class="${P.theme === k ? 'on' : ''}">${t('th_' + k)}</button>`).join('')}</div>` : ''}
      <div class="label" ${P.type === 'theme' ? 'style="margin-top:10px"' : ''}>${t('palMood')}</div>
      <div class="chips wrap" style="padding-top:2px">${PMOODS.map(k => `<button data-act="pMood" data-v="${k}" class="${P.mood === k ? 'on' : ''}">${t('pm_' + k)}</button>`).join('')}</div>
      ${DIR_TYPES.includes(P.type) ? `<div class="label" style="margin-top:10px">${t('palDir')}</div>
      <div class="chips wrap" style="padding-top:2px">${DIRS.map(k => `<button data-act="pDir" data-v="${k}" aria-pressed="${k === 'any' ? !P.dirs.length : P.dirs.includes(k)}" class="dirchip ${(k === 'any' ? !P.dirs.length : P.dirs.includes(k)) ? 'on' : ''}">${k === 'any' ? '' : `<i class="dot d-${k}"></i>`}${t('dir_' + k)}</button>`).join('')}</div>
      <p class="small" style="margin:6px 2px 0">${P.dirs.length > 1 ? t('dirCombo', dirsLabel(P.dirs)) : t('dirHint')}</p>` : ''}
      <div class="ctrl" style="margin:14px 0"><div class="label" style="margin:0">${t('palCount')}</div>
        <div class="stepper"><button data-act="pCount" data-d="-1" aria-label="Färre">−</button><span>${P.count}</span><button data-act="pCount" data-d="1" aria-label="Fler">+</button></div></div>
      ${P.type === 'theme' ? '' : `<div class="label">${t('palAnchor')}</div>
      <div class="row">
        <button class="btn grow anchorbtn" data-act="pAnchor">${anc ? `<i style="background:${anc.hex}"></i><b>${esc(anc.code)}</b>` : t('palAnchorNone')}</button>
        ${anc ? `<button class="btn" data-act="pAnchorClear" aria-label="${t('palAnchorClear')}">✕</button>` : ''}</div>`}
    </div>
    <button class="btn primary big" data-act="pRoll">🎲 ${t(P.result ? 'palReroll' : 'palRoll')}</button>`;
  const res = (P.result || []).map((b, idx) => ({ idx, pen: R.getPen(b.code), shadows: b.shadows.map(c => R.getPen(c)).filter(p => p?.hex) })).filter(b => b.pen?.hex);
  if (res.length) {
    html += `<div class="card"><h2 style="margin:0 0 10px;display:flex;align-items:center;gap:8px">${t('palResult')} ${info('pshadow')}</h2>
      <div class="band">${res.map(b => `<div style="background:${b.pen.hex}"></div>`).join('')}</div>
      ${tipSeen() ? '' : `<div class="tip"><b>${t('tipTitle')}</b>
        <ul><li>🔒 ${t('tipLock')}</li><li>🎲 ${t('tipOne')}</li><li>👆 ${t('tipTap')}</li></ul>
        <button class="btn primary" data-act="tipOk">${t('tipOk')}</button></div>`}
      <ul class="steplist">${res.map(b => {
        const locked = P.locks.includes(b.pen.code);
        return `<li class="palrow">
          <div class="stepitem"><span class="posnr">${b.idx + 1}</span>
            <button class="pentap" data-act="pAlt" data-i="${b.idx}"><div class="chip-sw" style="background:${b.pen.hex}"></div>
            <div class="txt"><div class="code">${esc(b.pen.code)}${b.pen.uncertain ? ' <span class="small">≈</span>' : ''}</div><div class="nm">${esc(sub(b.pen))}</div></div></button>
            ${locked ? '' : `<button class="lockbtn" data-act="pOne" data-i="${b.idx}" aria-label="${t('palOne')}">🎲</button>`}
            <button class="lockbtn ${locked ? 'on' : ''}" data-act="pLock" data-code="${esc(b.pen.code)}">${locked ? '🔒' : t('lock')}</button></div>
          <div class="shadows"><span class="small">${t('palShadows')}</span>${b.shadows.length ? b.shadows.map(x => `<span class="sh"><i style="background:${x.hex}"></i>${esc(x.code)}</span>`).join('') : `<span class="small">${t('palNoShadow')}</span>`}</div>
        </li>`; }).join('')}</ul>
      <p class="small" style="margin:10px 2px 0">${t('palLockHint')}</p>
      <div class="stack-btns"><button class="btn" data-act="savePal">♡ ${t('favSave')}</button>
      <button class="btn" data-act="sheetPal">🖨 ${t('sheetBtn')}</button></div></div>
      <div class="note"><span><b>${t('digital')}</b>${t('digitalLong')}</span></div>`;
  }
  return html;
}

const KIND = { blend: 'favKindBlend', palette: 'favKindPalette' };
const fmtDate = iso => { try { return new Date(iso).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };
const penChip = code => { const p = R.getPen(code); return `<span class="sh"><i class="${p?.hex ? '' : 'nohex'}" style="${p?.hex ? 'background:' + p.hex : ''}"></i>${esc(code)}</span>`; };

function viewFavorites() {
  const list = F.getFavs();
  let html = `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${t('favTitle')}</h2>
      <span class="small">${list.length}</span></div>
      ${list.length ? '' : `<p class="muted">${t('favEmpty')}</p>`}</div>`;
  for (const f of list) {
    const codes = f.kind === 'blend' ? f.codes : f.bases.map(b => b.code);
    html += `<div class="card fav">
      <div class="row" style="align-items:flex-start"><div class="grow"><h2 style="margin:0 0 2px">${esc(f.name)}</h2>
        <div class="small">${t(KIND[f.kind])}${f.kind === 'palette' && f.type ? ' · ' + (f.type === 'theme' && f.theme ? t('th_' + f.theme) : t('pt_' + f.type)) : ''}${f.kind === 'blend' ? ' · ' + t(f.mode === 'direct' ? 'pathDirect' : 'pathVivid') : ''} · ${fmtDate(f.created)}</div></div></div>
      <div class="band small-band" style="margin-top:10px">${codes.map(c => { const p = R.getPen(c); return `<div class="${p?.hex ? '' : 'nohex'}" style="${p?.hex ? 'background:' + p.hex : ''}"></div>`; }).join('')}</div>
      ${f.kind === 'blend'
        ? `<div class="favcodes">${codes.map(penChip).join('<span class="arrow">→</span>')}</div>`
        : `<div class="favcodes col">${f.bases.map(b => `<div>${penChip(b.code)}${b.shadows?.length ? `<span class="small" style="margin:0 4px">${t('palShadows')}</span>${b.shadows.map(penChip).join('')}` : ''}</div>`).join('')}</div>`}
      <div class="row wrap" style="margin-top:12px">
        <button class="btn primary grow" data-act="favOpen" data-id="${f.id}">${t('favOpen')}</button>
        <button class="btn" data-act="favRename" data-id="${f.id}">${t('favRename')}</button>
        <button class="btn danger" data-act="favDelete" data-id="${f.id}">${t('favDelete')}</button></div>
    </div>`;
  }
  html += `<div class="card"><div class="label">${t('favBackup')}</div><p class="muted" style="margin-top:0">${t('favBackupInfo')}</p>
    <div class="tools"><button class="btn" data-act="favExport" ${list.length ? '' : 'disabled'}>${t('favExport')}</button><button class="btn" data-act="favImport">${t('favImport')}</button></div></div>`;
  return html;
}

function openWorksheet(canvas, filename) {
  const url = canvas.toDataURL('image/png');
  openSheet(`<div class="sheet-head"><div class="row"><h3 class="grow">${t('sheetTitle')}</h3><button class="btn ghost" data-close>${t('close')}</button></div></div>
    <img src="${url}" alt="" class="sheetprev">
    <p class="small">${t('sheetHint')}</p>
    <div class="stack-btns" style="margin-bottom:6px"><button class="btn primary" id="wsShare">${t('sheetShare')}</button>
    <button class="btn" id="wsDl">${t('sheetDownload')}</button></div>`, body => {
    body.querySelector('#wsShare').addEventListener('click', async () => { const r = await shareOrDownload(canvas, filename); if (r === 'downloaded') toast(t('sheetSaved')); });
    body.querySelector('#wsDl').addEventListener('click', () => {
      const a = Object.assign(document.createElement('a'), { href: url, download: filename }); document.body.appendChild(a); a.click(); a.remove(); toast(t('sheetSaved'));
    });
  });
}

function openNameSheet(title, initial, onSave) {
  openSheet(`<div class="sheet-head"><div class="row"><h3 class="grow">${title}</h3><button class="btn ghost" data-close>${t('close')}</button></div></div>
    <form id="nameForm" autocomplete="off"><label class="field"><span>${t('favName')}</span><input name="n" value="${esc(initial)}" maxlength="60" enterkeyhint="done"></label>
    <div class="err" id="nameErr"></div><button class="btn primary" type="submit" style="width:100%">${t('save')}</button></form>`, body => {
    const f = body.querySelector('#nameForm'); const inp = f.n;
    setTimeout(() => { inp.focus(); inp.select(); }, 80);
    f.addEventListener('submit', e => { e.preventDefault(); const v = inp.value.trim(); if (!v) { body.querySelector('#nameErr').textContent = t('favNameEmpty'); return; } onSave(v); closeSheet(); render(); });
  });
}

function viewMarkers() {
  const v = R.validate();
  const countOk = v.colors === R.EXPECTED.colors && v.blenders === R.EXPECTED.blenders;
  const fams = Object.keys(v.families).sort();
  const c = S.lastCommunity;
  return `<div class="card"><h2>${t('registry')}</h2>
      <div class="summary">
        <div class="stat"><b>${v.colors}</b><span>${t('colors')} + ${v.blenders} ${t('blender')}</span></div>
        <div class="stat"><b>${v.withHex}<span style="font-size:14px;color:var(--ink-3)"> / ${v.colors}</span></b><span>${t('withHex')}</span></div>
      </div>
      <div class="okline ${countOk ? 'ok' : 'bad'}">${v.colors} + ${v.blenders} (${R.EXPECTED.colors} + ${R.EXPECTED.blenders})</div>
      <div class="okline ${v.duplicates.length ? 'bad' : 'ok'}">${v.duplicates.length ? t('duplicates') + ': ' + v.duplicates.join(', ') : t('noDuplicates')}</div>
      <div class="row wrap" style="margin-top:10px;gap:6px">
        <span class="badge official">${t('srcofficial')} ${v.bySource.official}</span>
        <span class="badge external">${t('srcexternal')} ${v.bySource.external}</span>
        <span class="badge swatch">${t('srcswatch')} ${v.bySource.swatch}</span>
        <span class="badge none">${t('srcnone')} ${v.missing.length}</span></div>
      ${v.uncertain.length ? `<details><summary>≈ ${t('uncertainList')} (${v.uncertain.length})</summary><div class="codes">${v.uncertain.map(m => `<span>${esc(m)}</span>`).join('')}</div></details>` : ''}
      ${v.missing.length ? `<details><summary>${t('missingList')} (${v.missing.length})</summary><div class="codes">${v.missing.map(m => `<span>${esc(m)}</span>`).join('')}</div></details>` : ''}
    </div>
    <div class="card"><p class="muted" style="margin-top:0">${t('communityInfo')}</p>
      <button class="btn primary" data-act="community" style="width:100%">${t('fetchCommunity')}</button>
      ${c ? `<p class="muted" style="margin-bottom:0">${esc(t('communityDone', c))}${c.conflicts.length ? ' ⚠ ' + esc(c.conflicts.join(', ')) : ''}</p>` : ''}
    </div>
    <div class="card"><div class="tools">
      <button class="btn" data-act="add">＋ ${t('addMarker')}</button><button class="btn" data-act="import">${t('import')}</button>
      <button class="btn" data-act="exportJson">${t('exportJson')}</button><button class="btn" data-act="exportCsv">${t('exportCsv')}</button></div></div>
    <div class="card">
      <div class="seg" style="margin-bottom:12px"><button data-act="mView" data-v="list" class="${S.mView !== 'shade' ? 'on' : ''}">${t('mViewList')}</button>
        <button data-act="mView" data-v="shade" class="${S.mView === 'shade' ? 'on' : ''}">${t('mViewShade')}</button></div>
      ${S.mView === 'shade' ? viewShadeOrder() : `<input class="search" id="mSearch" type="search" placeholder="${t('searchCode')}" value="${esc(S.m.q)}" autocomplete="off" autocapitalize="characters">
      <div class="chips">${[['all', 'all'], ['with', 'withValue'], ['missing', 'missingValue']].map(([k, l]) => `<button data-act="mHas" data-v="${k}" class="${S.m.has === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div>
      <div class="chips"><button data-act="mGrp" data-v="" class="${!S.m.grp ? 'on' : ''}">${t('group')}: ${t('all')}</button>${v.groups.map(g => `<button data-act="mGrp" data-v="${esc(g)}" class="${S.m.grp === g ? 'on' : ''}">${esc(g)}</button>`).join('')}</div>
      <div class="chips"><button data-act="mFam" data-v="" class="${!S.m.fam ? 'on' : ''}">${t('all')}</button>${fams.map(f => `<button data-act="mFam" data-v="${esc(f)}" class="${S.m.fam === f ? 'on' : ''}">${esc(f)} <span style="opacity:.6">${v.families[f]}</span></button>`).join('')}<button data-act="mFam" data-v="Blender" class="${S.m.fam === 'Blender' ? 'on' : ''}">0</button></div>
      <ul class="plist" id="mList"></ul>`}
    </div>`;
}

const matches = (p, q) => !q || p.code.toLowerCase().includes(q) || (p.name || '').toLowerCase().includes(q) || (p.group || '').toLowerCase().includes(q);

const SHADE_ORDER = ['red', 'pink', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'brown', 'grey'];
const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
function viewShadeOrder() {
  const pens = withLch(R.colorPens());
  const groups = Object.fromEntries(SHADE_ORDER.map(k => [k, []]));
  for (const p of pens) {
    let k = ['grey', 'brown', 'red', 'pink', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple'].find(d => inDir(p, d));
    if (!k) k = p.C < 0.04 ? 'grey' : ['orange', 'yellow', 'green', 'teal', 'blue', 'purple'].sort((a, b) => hueDist(p.h, DIRECTIONS[a].c) - hueDist(p.h, DIRECTIONS[b].c))[0];
    groups[k].push(p);
  }
  return `<p class="small" style="margin:0 2px 12px">${t('shadeIntro')}</p>` + SHADE_ORDER.filter(k => groups[k].length).map(k => {
    const list = groups[k].sort((a, b) => b.L - a.L);
    return `<div class="shadegrp"><div class="label" style="display:flex;align-items:center;gap:6px;margin-bottom:6px"><i class="dot d-${k}"></i>${t('dir_' + k)} <span style="font-weight:500">· ${list.length}</span></div>
      <div class="shadestrip">${list.map(p => `<button class="shadetile" data-act="edit" data-code="${esc(p.code)}"><i style="background:${p.hex}"></i><span>${esc(p.code)}</span></button>`).join('')}</div></div>`;
  }).join('');
}

function renderMarkerList() {
  if (S.mView === 'shade') return;
  const q = S.m.q.trim().toLowerCase();
  const list = R.getPens().slice().sort((a, b) => (a.isBlender - b.isBlender) || byCode(a, b)).filter(p => matches(p, q)
    && (!S.m.fam || p.family === S.m.fam) && (!S.m.grp || p.group === S.m.grp)
    && (S.m.has === 'all' || (S.m.has === 'with' ? p.hex : !p.hex && !p.isBlender)));
  $('#mList').innerHTML = list.length ? list.map(p => `<li class="prow" data-act="edit" data-code="${esc(p.code)}">
      <div class="sw ${swClass(p)}" style="${swStyle(p)}"></div>
      <div class="txt"><div class="code">${esc(p.code)}</div><div class="nm">${esc(p.isBlender ? t('blenderNote') : [p.name, p.group, p.set].filter(Boolean).join(' · '))}</div></div>
      ${badge(p)}</li>`).join('') : `<li class="muted" style="padding:14px 4px">${t('noResults')}</li>`;
}

function viewInstall() {
  if (isStandalone()) return `<div class="card"><h2>${t('installTitle')}</h2><p class="muted" style="margin:0">✓ ${t('installDone')}</p></div>`;
  return `<div class="card" id="install"><h2>${t('installTitle')}</h2>
    ${inAppBrowser() ? `<div class="note" style="margin-top:0">${t('installOpenedInApp')}</div>` : ''}
    ${installPrompt ? `<button class="btn primary" data-act="install" style="width:100%;margin-bottom:12px">${t('installButton')}</button>` : ''}
    <ol class="steps">${t('installSteps').map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    <p class="muted">${t('installTips')}</p>
    <div class="label" style="margin-top:12px">${t('installAddress')}</div>
    <div class="row"><code class="addr grow">${APP_URL}</code><button class="btn" data-act="copyLink">${t('copyLink')}</button></div>
  </div>`;
}

const toolCtx = {
  t: (...a) => t(...a), esc: x => esc(x), fmt: x => fmt(x), sub: p => sub(p), R,
  openSheet: (...a) => openSheet(...a), closeSheet: () => closeSheet(), toast: (...a) => toast(...a),
  openPicker: (...a) => openPicker(...a), render: () => render(), openWorksheet: (...a) => openWorksheet(...a),
  lastPalette: () => (P.result || []).map(b => b.code),
  lastBlend: () => (S.result ? S.result.items.map(x => x.pen.code) : []),
  info: k => info(k),
  currentPalette: () => (P.result || []).filter(b => R.getPen(b.code)?.hex),
  newPalette: () => {
    const pens = R.colorPens();
    const r = generatePalette({ pens, type: P.type === 'image' ? 'random' : P.type, mood: P.mood, theme: P.theme || 'spring', count: P.count, dir: dirsFor() });
    return r.bases.map(b => ({ code: b.pen.code, shadows: b.shadows.map(x => x.code) }));
  },
};

function viewInfo() {
  return viewTools(toolCtx) + viewInstall() + `<div class="card"><h2>${t('aboutTitle')}</h2>
      ${['about1', 'about2', 'aboutPath', 'about3', 'about4'].map(k => `<p class="muted">${t(k)}</p>`).join('')}</div>
    <div class="card"><h2>${t('dataTitle')}</h2><p class="muted">${t('dataBody')}</p>
      <p class="small">${esc(R.COMMUNITY_LABEL)}</p></div>
    <div class="card"><button class="btn danger" data-act="reset" style="width:100%">${t('resetData')}</button></div>
    <p class="small" style="text-align:center">Ohuhupaletten v0.2 · ${t('digital')}</p>`;
}

// ---------------- Sheets ----------------
const sheet = $('#sheet');
function openSheet(html, mount) {
  $('#sheetBody').innerHTML = html;
  if (!sheet.open) sheet.showModal();
  mount?.($('#sheetBody'));
}
const closeSheet = () => sheet.open && sheet.close();
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });

function openPicker(which, onPick, current = S[which], title = `${t(which)} – ${t('choose')}`) {
  const pens = R.colorPens().slice().sort(byCode);
  const fams = [...new Set(pens.map(p => p.family))];
  let q = '', fam = '';
  openSheet(`<div class="sheet-head"><div class="row"><h3 class="grow">${title}</h3><button class="btn ghost" data-close>${t('close')}</button></div>
      <input class="search" id="pSearch" type="search" placeholder="${t('searchCode')}" autocomplete="off" autocapitalize="characters" style="margin-top:10px">
      <div class="chips" id="pFams"><button data-f="" class="on">${t('all')}</button>${fams.map(f => `<button data-f="${esc(f)}">${esc(f)}</button>`).join('')}</div></div>
    <div class="grid" id="pGrid"></div>`, body => {
    const draw = () => {
      const list = pens.filter(p => matches(p, q) && (!fam || p.family === fam));
      body.querySelector('#pGrid').innerHTML = list.length ? list.map(p => `<button class="tile ${current === p.code ? 'on' : ''}" data-code="${esc(p.code)}">
        <div class="sw" style="background:${p.hex}"></div><div class="code">${esc(p.code)}</div></button>`).join('') : `<p class="muted">${t('noResults')}</p>`;
    };
    draw();
    body.querySelector('#pSearch').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); draw(); });
    body.querySelector('#pFams').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; fam = b.dataset.f;
      body.querySelectorAll('#pFams button').forEach(x => x.classList.toggle('on', x === b)); draw();
    });
    body.querySelector('#pGrid').addEventListener('click', e => {
      const b = e.target.closest('.tile'); if (!b) return;
      if (onPick) onPick(b.dataset.code); else { S[which] = b.dataset.code; S.locks = {}; recompute(); }
      closeSheet(); render();
    });
  });
}

function openAlternatives(i) {
  const r = S.result, cur = r.items[i];
  let q = '';
  openSheet(`<div class="sheet-head"><div class="row"><h3 class="grow">${t('alternatives')} · ${i + 1}/${S.n}</h3><button class="btn ghost" data-close>${t('close')}</button></div>
      <div class="row" style="margin-top:10px"><div class="chip-sw" style="background:${cur.targetHex};width:44px;height:44px"></div>
        <div class="grow"><div class="small">${t('idealHere')}</div><div style="font-weight:600">${cur.targetHex}</div></div></div>
      <input class="search" id="aSearch" type="search" placeholder="${t('searchCode')}" autocomplete="off" autocapitalize="characters" style="margin-top:10px"></div>
    <ul class="plist" id="aList"></ul>`, body => {
    const all = alternativesFor(r, i, R.colorPens(), 500);
    const draw = () => {
      const list = (q ? all.filter(a => matches(a.pen, q)) : all.slice(0, 30));
      body.querySelector('#aList').innerHTML = list.map(a => `<li class="prow" data-code="${esc(a.pen.code)}">
        <div class="sw" style="background:${a.pen.hex}${a.pen.code === cur.pen.code ? ';outline:3px solid var(--ink);outline-offset:2px' : ''}"></div>
        <div class="txt"><div class="code">${esc(a.pen.code)}</div><div class="nm">${esc(sub(a.pen))}</div></div>
        <span class="de ${a.d > FAR ? 'far' : ''}">ΔE ${fmt(a.d)}</span>${badge(a.pen)}</li>`).join('') || `<li class="muted">${t('noResults')}</li>`;
    };
    draw();
    body.querySelector('#aSearch').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); draw(); });
    body.querySelector('#aList').addEventListener('click', e => {
      const row = e.target.closest('.prow'); if (!row) return;
      S.locks[i] = row.dataset.code; recompute(); closeSheet(); render();
    });
  });
}

function shadingGuide(p) {
  const all = withLch(R.colorPens()); const me = all.find(x => x.code === p.code); if (!me) return '';
  const grey = me.C < 0.04;
  const same = all.filter(x => x.code !== me.code && (grey ? x.C < 0.05 && Math.abs(x.lab[1] - me.lab[1]) + Math.abs(x.lab[2] - me.lab[2]) < 0.03 : x.C >= Math.max(0.02, me.C * 0.45) && hueDist(x.h, me.h) <= 28));
  const lighter = same.filter(x => x.L > me.L + 0.03).sort((a, b) => a.L - b.L).slice(0, 3).reverse();
  const darker = same.filter(x => x.L < me.L - 0.03).sort((a, b) => b.L - a.L).slice(0, 3);
  const tile = (x, cls = '') => `<div class="shadetile ${cls}"><i style="background:${x.hex}"></i><span>${esc(x.code)}</span></div>`;
  return `<div class="label">${t('shadeGuide')}</div>
    <div class="shadestrip">${lighter.map(x => tile(x)).join('')}${tile(me, 'me')}${darker.map(x => tile(x)).join('')}</div>
    <p class="small" style="margin:4px 2px 0">${lighter.length || darker.length ? t('shadeGuideHint') : t('shadeGuideNone')}</p>`;
}

function openEditor(code) {
  const isNew = !code;
  const p = isNew ? { code: '', family: '', name: '', set: null, hex: null, hexSource: 'swatch', hexNote: '', isBlender: false, custom: true } : R.getPen(code);
  const sets = [['', t('setUnknown')], ['Honolulu 168', 'Honolulu 168'], ['Midtones 48', 'Midtones 48']];
  openSheet(`<div class="sheet-head"><div class="row"><h3 class="grow">${isNew ? t('addMarker') : t('editMarker')}</h3><button class="btn ghost" data-close>${t('close')}</button></div></div>
    <form id="ed" autocomplete="off">
      ${p.lab && !p.isBlender ? `<div style="margin:-4px 0 8px">${shadingGuide(p)}</div>` : ''}
      <label class="field"><span>${t('code')}</span><input name="code" value="${esc(p.code)}" ${isNew ? '' : 'readonly'} autocapitalize="characters"></label>
      <label class="field"><span>${t('name')}</span><input name="name" value="${esc(p.name || '')}"></label>
      <label class="field"><span>${t('group')}</span><input name="group" value="${esc(p.group || '')}"></label>
      <div class="row"><label class="field grow"><span>${t('family')}</span><input name="family" value="${esc(p.family || '')}" ${p.isBlender ? 'readonly' : ''} autocapitalize="characters"></label>
        <label class="field grow"><span>${t('set')}</span><select name="set">${sets.map(([v, l]) => `<option value="${v}" ${(p.set || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      ${p.isBlender ? `<p class="muted">${t('blenderNote')}</p>` : `
      <label class="field"><span>${t('hex')}</span><div class="hexrow"><input name="hex" value="${esc(p.hex || '')}" placeholder="#rrggbb" inputmode="text" autocapitalize="none">
        <input type="color" name="picker" value="${p.hex || '#ffffff'}"></div><div class="preview ${p.hex ? '' : 'nohex'}" id="prev" style="${p.hex ? 'background:' + p.hex : ''}"></div></label>
      ${p.uncertain && p.hex ? `<p class="note" style="margin:0">≈ ${t('uncertain')}</p>` : ''}
      <label class="field"><span>${t('source')}</span><select name="hexSource">${R.SOURCES.map(s => `<option value="${s}" ${(p.hexSource || 'swatch') === s ? 'selected' : ''}>${t('src' + s)}</option>`).join('')}</select></label>
      <label class="field"><span>${t('note')}</span><input name="hexNote" value="${esc(p.hexNote || '')}"></label>`}
      <div class="err" id="edErr"></div>
      <div class="row wrap"><button class="btn primary grow" type="submit">${t('save')}</button>
        ${!isNew && p.hex ? `<button class="btn" type="button" data-ed="clear">${t('clearValue')}</button>` : ''}
        ${!isNew && p.custom ? `<button class="btn danger" type="button" data-ed="delete">${t('delete')}</button>` : ''}</div>
    </form>`, body => {
    const f = body.querySelector('#ed');
    const prev = body.querySelector('#prev');
    const sync = hex => { if (!prev) return; const h = normalizeHex(hex); prev.className = 'preview' + (h ? '' : ' nohex'); prev.style.background = h || ''; };
    f.hex?.addEventListener('input', () => { const h = normalizeHex(f.hex.value); if (h) f.picker.value = h; sync(f.hex.value); });
    f.picker?.addEventListener('input', () => { f.hex.value = f.picker.value; sync(f.picker.value); });
    body.querySelector('[data-ed="clear"]')?.addEventListener('click', () => { R.updatePen(p.code, { hex: null }); after(); });
    body.querySelector('[data-ed="delete"]')?.addEventListener('click', () => { R.deletePen(p.code); after(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const err = body.querySelector('#edErr');
      const raw = f.hex ? f.hex.value.trim() : '';
      if (raw && !normalizeHex(raw)) { err.textContent = t('invalidHex'); return; }
      const fields = { name: f.name.value.trim() || null, group: f.group.value.trim() || null, set: f.set.value || null, family: f.family.value.trim() || null };
      if (!p.isBlender) Object.assign(fields, { hex: raw || null, hexSource: raw ? f.hexSource.value : null, hexNote: f.hexNote.value.trim() || null, uncertain: normalizeHex(raw) === p.hex ? !!p.uncertain : false });
      if (isNew) {
        const res = R.addPen({ code: f.code.value, ...fields });
        if (res.error) { err.textContent = t(res.error === 'duplicate' ? 'duplicateCode' : 'emptyCode'); return; }
      } else R.updatePen(p.code, fields);
      after();
    });
  });
  function after() { closeSheet(); recompute(); render(); toast(t('saved')); }
}

// ---------------- Export / import ----------------
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const stamp = () => new Date().toISOString().slice(0, 10);

let fileTarget = 'pens';
$('#fillInput').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (file) await onFillFile(toolCtx, file);
});
$('#guideInput').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try { await loadGuideImage(file); render(); setTimeout(() => document.querySelector('.guidewrap')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }
  catch { toast('⚠ ' + t('imgFailed'), 5000); }
});
$('#imgInput').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  IMG = { busy: true, correct: true, crop: true, noBlack: true, n: 6, swap: {} }; render();
  try {
    const { data, thumb, w } = await loadImage(file);
    Object.assign(IMG, { data, thumb, w, busy: false });
    await new Promise(r => setTimeout(r, 20));
    runImageAnalysis();
  } catch (err) { IMG = null; toast('⚠ ' + t('imgFailed'), 5000); }
  render();
  setTimeout(() => document.querySelector('.imgcard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
});
$('#fileInput').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    if (fileTarget === 'favs') { const r = F.importFavs(await file.text()); render(); toast(t('favImported', r), 5000); }
    else { const r = R.importText(await file.text()); recompute(); render(); toast(t('importDone', r), 6000); }
  }
  catch (err) { toast('⚠ ' + err.message, 6000); }
});

// ---------------- Händelser ----------------
document.addEventListener('click', async e => {
  const tab = e.target.closest('.tabs [data-view]');
  if (tab) { S.view = tab.dataset.view; render(); scrollTo(0, 0); return; }
  if (e.target.closest('[data-close]')) { closeSheet(); return; }
  const el = e.target.closest('[data-act]');
  if (!el || sheet.contains(el)) return;
  const a = el.dataset.act;
  if (/^(chart|guide)/.test(a)) { await onToolsAction(toolCtx, a, el, e); return; }
  if (/^fill/.test(a)) { await onFillAction(toolCtx, a, el, e); return; }
  if (a === 'go') { S.view = el.dataset.view; render(); }
  if (a === 'pick') openPicker(el.dataset.which);
  if (a === 'swapEnds') { [S.start, S.end] = [S.end, S.start]; S.locks = {}; recompute(); render(); }
  if (a === 'n') { S.n = Math.min(10, Math.max(3, S.n + Number(el.dataset.d))); S.locks = {}; recompute(); render(); }
  if (a === 'mode') { S.mode = el.dataset.mode; recompute(); render(); }
  if (a === 'lock') {
    e.stopPropagation();
    const i = el.dataset.i;
    if (S.locks[i]) delete S.locks[i]; else S.locks[i] = S.result.items[i].pen.code;
    recompute(); render();
  } else if (a === 'alts') openAlternatives(Number(el.dataset.i));
  if (a === 'install' && installPrompt) { installPrompt.prompt(); installPrompt.userChoice.finally(() => { installPrompt = null; render(); }); }
  if (a === 'copyLink') { try { await navigator.clipboard.writeText(APP_URL); toast(t('copied')); } catch { toast(APP_URL, 6000); } }
  if (a === 'help') {
    e.stopPropagation();
    const [title, paras] = t('help')[el.dataset.k];
    openSheet(`<div class="sheet-head"><div class="row"><h3 class="grow">${title}</h3><button class="btn ghost" data-close>${t('close')}</button></div></div>
      ${paras.map(x => `<p class="muted" style="font-size:15px">${esc(x)}</p>`).join('')}`);
  }
  if (a === 'pType') { P.type = el.dataset.v; P.locks = []; rollPalette(); render(); }
  if (a === 'pDir') { const v = el.dataset.v; P.dirs = v === 'any' ? [] : P.dirs.includes(v) ? P.dirs.filter(d => d !== v) : [...P.dirs, v]; P.locks = []; rollPalette(); render(); }
  if (a === 'pTheme') { P.theme = el.dataset.v; P.locks = []; rollPalette(); render(); }
  if (a === 'pMood') { P.mood = el.dataset.v; P.locks = []; rollPalette(); render(); }
  if (a === 'pCount') { P.count = Math.min(10, Math.max(3, P.count + Number(el.dataset.d))); P.locks = P.locks.slice(0, P.count); rollPalette(); render(); }
  if (a === 'imgPick') $('#imgInput').click();
  if (a === 'imgClear') { IMG = null; render(); }
  if (a === 'imgCorrect') { IMG.correct = !IMG.correct; IMG.swap = {}; runImageAnalysis(); render(); }
  if (a === 'imgCrop') { IMG.crop = !IMG.crop; IMG.swap = {}; runImageAnalysis(); render(); }
  if (a === 'imgBlack') { IMG.noBlack = !IMG.noBlack; IMG.swap = {}; runImageAnalysis(); render(); }
  if (a === 'imgN') { IMG.n = Math.min(10, Math.max(3, IMG.n + Number(el.dataset.d))); render(); }
  if (a === 'imgAlt') openImageAlternatives(Number(el.dataset.k));
  if (a === 'imgUse') {
    const bases = imageToBases(imageItems());
    Object.assign(P, { result: bases, locks: [], count: Math.min(10, Math.max(3, bases.length)) }); savePal(); render();
    setTimeout(() => document.querySelector('.palrow')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    toast(t('imgUsed'));
  }
  if (a === 'imgSave') {
    const items = imageItems();
    openNameSheet(t('favSavePalette'), `${t('pt_image')} – ${items.map(i => i.pen.code).join(', ')}`, name => {
      F.addFav({ kind: 'palette', name, type: 'image', mood: 'all', bases: imageToBases(items) }); toast(t('favSaved'));
    });
  }
  if (a === 'sheetBlend' && S.result) {
    const pens = S.result.items.map(x => x.pen);
    openWorksheet(blendSheet(pens, pens.map(p => p.code).join(' → ')), `ovningsblad-${pens[0].code}-${pens[pens.length - 1].code}.png`);
  }
  if (a === 'sheetPal' && P.result) {
    const bases = P.result.map(b => ({ pen: R.getPen(b.code), shadows: b.shadows.map(c => R.getPen(c)).filter(p => p?.hex) })).filter(b => b.pen?.hex);
    openWorksheet(paletteSheet(bases, bases.map(b => b.pen.code).join(' · ')), `ovningsblad-palett-${stamp()}.png`);
  }
  if (a === 'mView') { S.mView = el.dataset.v; render(); }
  if (a === 'tipOk') { try { localStorage.setItem(TIP_KEY, '1'); } catch {} render(); }
  if (a === 'pRoll') { rollPalette(); render(); }
  if (a === 'pOne') { replaceOne(Number(el.dataset.i)); render(); }
  if (a === 'pAlt') openPalAlternatives(Number(el.dataset.i));
  if (a === 'pLock') { const c = el.dataset.code; P.locks = P.locks.includes(c) ? P.locks.filter(x => x !== c) : [...P.locks, c].slice(0, P.count); savePal(); render(); }
  if (a === 'pAnchor') openPicker('palAnchor', code => { P.anchor = code; P.locks = []; rollPalette(); }, P.anchor, t('palAnchor'));
  if (a === 'pAnchorClear') { P.anchor = null; P.locks = []; rollPalette(); render(); }
  if (a === 'resetBlend') { Object.assign(S, { start: null, end: null, n: 5, mode: 'vivid', locks: {}, result: null, error: null }); saveBlend(); render(); toast(t('resetDoneView')); }
  if (a === 'resetPal') { Object.assign(P, { type: 'random', mood: 'all', theme: 'spring', dirs: [], count: 4, anchor: null, locks: [], result: null }); savePal(); render(); toast(t('resetDoneView')); }
  if (a === 'saveBlend' && S.result) {
    const s0 = R.getPen(S.start), e0 = R.getPen(S.end);
    openNameSheet(t('favSaveBlend'), `${s0.code} → ${e0.code}`, name => {
      F.addFav({ kind: 'blend', name, start: S.start, end: S.end, n: S.n, mode: S.mode, codes: S.result.items.map(x => x.pen.code) });
      toast(t('favSaved'));
    });
  }
  if (a === 'savePal' && P.result) {
    openNameSheet(t('favSavePalette'), P.type === 'theme' ? `${t('th_' + P.theme)}${P.mood !== 'all' ? ', ' + t('pm_' + P.mood).toLowerCase() : ''}${P.dirs.length ? ', ' + dirsLabel(P.dirs) : ''} – ${P.result.map(b => b.code).join(', ')}` : `${t('pt_' + P.type)} – ${P.result.map(b => b.code).join(', ')}`, name => {
      F.addFav({ kind: 'palette', name, type: P.type, mood: P.mood, theme: P.type === 'theme' ? P.theme : undefined, dirs: P.dirs, bases: P.result.map(b => ({ code: b.code, shadows: b.shadows })) });
      toast(t('favSaved'));
    });
  }
  if (a === 'favOpen') {
    const f = F.getFav(el.dataset.id);
    if (f?.kind === 'blend') {
      // lås alla mellansteg så att exakt den sparade övergången visas
      const locks = {}; f.codes.forEach((c, i) => { if (i > 0 && i < f.codes.length - 1) locks[i] = c; });
      Object.assign(S, { start: f.start, end: f.end, n: f.codes.length, mode: f.mode || 'vivid', locks, view: 'blend' });
      recompute(); render(); scrollTo(0, 0);
    } else if (f) {
      Object.assign(P, { type: f.type === 'image' ? P.type : f.type || 'random', mood: f.mood || 'all', theme: f.theme || P.theme, dirs: Array.isArray(f.dirs) ? f.dirs : f.dir === 'red' ? ['red', 'pink'] : f.dir && f.dir !== 'any' ? [f.dir] : [], count: Math.min(10, Math.max(3, f.bases.length)), anchor: null, locks: [], result: f.bases.map(b => ({ code: b.code, shadows: b.shadows || [] })) });
      savePal(); S.view = 'palette'; render(); scrollTo(0, 0);
    }
  }
  if (a === 'favRename') { const f = F.getFav(el.dataset.id); if (f) openNameSheet(t('favRename'), f.name, name => F.renameFav(f.id, name)); }
  if (a === 'favDelete') { const f = F.getFav(el.dataset.id); if (f && confirm(t('favDeleteConfirm', f.name))) { F.deleteFav(f.id); render(); toast(t('favDeleted')); } }
  if (a === 'favExport') download(`ohuhupaletten-favoriter-${stamp()}.json`, F.exportFavs(), 'application/json');
  if (a === 'favImport') { fileTarget = 'favs'; $('#fileInput').click(); }
  if (a === 'unlockAll') { S.locks = {}; recompute(); render(); }
  if (a === 'mHas') { S.m.has = el.dataset.v; render(); }
  if (a === 'mFam') { S.m.fam = el.dataset.v; render(); }
  if (a === 'mGrp') { S.m.grp = el.dataset.v; render(); }
  if (a === 'edit') openEditor(el.dataset.code);
  if (a === 'add') openEditor(null);
  if (a === 'import') { fileTarget = 'pens'; $('#fileInput').click(); }
  if (a === 'exportJson') download(`ohuhu-pens-${stamp()}.json`, R.exportJSON(), 'application/json');
  if (a === 'exportCsv') download(`ohuhu-pens-${stamp()}.csv`, R.exportCSV(), 'text/csv');
  if (a === 'community') {
    el.disabled = true; el.textContent = t('fetching');
    try { S.lastCommunity = await R.importCommunity(); recompute(); }
    catch { toast(t('fetchFailed'), 6000); }
    render();
  }
  if (a === 'reset' && confirm(t('resetConfirm'))) { R.resetLocal(); S.lastCommunity = null; recompute(); render(); toast(t('resetDone')); }
});

document.addEventListener('input', e => {
  if (onToolsInput(toolCtx, e)) return;
  if (e.target.id === 'mSearch') { S.m.q = e.target.value; renderMarkerList(); }
});

// ---------------- Start ----------------
await R.loadRegistry();
setLang(getLang());
recompute();
render();
