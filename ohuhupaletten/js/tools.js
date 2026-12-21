// Verktyg: färgomvandlare, blandningskarta och färgläggningsguide.
import { normalizeHex, hexToOklab, deltaE } from './color.js';
import { blendingChart, coloringGuide, shareOrDownload } from './sheets.js';
import { loadTemplate, segment, assignColors, renderPreview, regionAt, numberSheet } from './fill.js';

export const TOOLS = { conv: '#c0392b', chart: [], guide: null, fill: null };
const MAX_CHART = 8;

export function viewTools(c) {
  const { t, esc, fmt, sub, R } = c;
  const convHex = normalizeHex(TOOLS.conv) || '#c0392b';
  const chartPens = TOOLS.chart.map(code => R.getPen(code)).filter(p => p?.hex);
  const G = TOOLS.guide;
  return viewFill(c) + `
  <div class="card"><h2>🎯 ${t('convTitle')}</h2><p class="small" style="margin-top:0">${t('convIntro')}</p>
    <div class="hexrow"><input id="convHex" class="search" value="${esc(TOOLS.conv)}" placeholder="#rrggbb" autocapitalize="none" autocomplete="off">
      <input type="color" id="convPick" value="${convHex}"></div>
    <ul class="plist" id="convList">${convList(c)}</ul></div>

  <div class="card"><h2>▦ ${t('chartTitle')}</h2><p class="small" style="margin-top:0">${t('chartIntro')}</p>
    <div class="chipsel">${chartPens.map(p => `<button class="sh" data-act="chartDel" data-code="${esc(p.code)}"><i style="background:${p.hex}"></i>${esc(p.code)} ✕</button>`).join('')}
      ${chartPens.length < MAX_CHART ? `<button class="btn" data-act="chartAdd">＋ ${t('chartAdd')}</button>` : ''}</div>
    <div class="row wrap" style="margin-top:8px">
      ${c.lastPalette().length ? `<button class="btn ghost" data-act="chartFromPal">${t('chartFromPal')}</button>` : ''}
      ${c.lastBlend().length ? `<button class="btn ghost" data-act="chartFromBlend">${t('chartFromBlend')}</button>` : ''}
      ${chartPens.length ? `<button class="btn ghost" data-act="chartClear">${t('chartClear')}</button>` : ''}</div>
    <button class="btn primary" data-act="chartMake" style="width:100%;margin-top:10px" ${chartPens.length >= 2 ? '' : 'disabled'}>🖨 ${t('chartMake')}</button></div>

  <div class="card"><h2>🖍 ${t('guideTitle')}</h2><p class="small" style="margin-top:0">${t('guideIntro')}</p>
    ${!G ? `<button class="btn" data-act="guidePick" style="width:100%">${t('guidePick')}</button>` : `
      <div class="guidewrap" data-act="guideTap"><img src="${G.src}" alt="" draggable="false">
        ${G.pins.map((p, i) => { const pen = p.code ? R.getPen(p.code) : null; return `<button class="gpin" data-act="guidePin" data-i="${i}" style="left:${p.x * 100}%;top:${p.y * 100}%;background:${pen?.hex || '#bbb'}"><span>${i + 1}</span></button>`; }).join('')}</div>
      <p class="small" style="margin:8px 2px">${t('guideTapHint')}</p>
      ${G.pins.length ? `<ul class="plist">${G.pins.map((p, i) => { const pen = p.code ? R.getPen(p.code) : null; return `<li class="prow" data-act="guidePin" data-i="${i}"><span class="gnum">${i + 1}</span><div class="sw" style="background:${pen?.hex || '#ddd'}"></div>
        <div class="txt"><div class="code">${esc(pen?.code || '?')}</div><div class="nm">${esc(pen ? sub(pen) : t('guideNoPen'))}</div></div></li>`; }).join('')}</ul>` : ''}
      <div class="stack-btns"><button class="btn primary" data-act="guideMake" ${G.pins.some(p => p.code) ? '' : 'disabled'}>🖨 ${t('guideMake')}</button>
        <button class="btn ghost" data-act="guidePick">${t('guideOther')}</button></div>`}
  </div>`;
}

export function convList(c) {
  const lab = hexToOklab(TOOLS.conv);
  if (!lab) return `<li class="muted" style="padding:10px 4px">${c.t('invalidHex')}</li>`;
  return c.R.colorPens().map(p => ({ p, d: deltaE(p.lab, lab) })).sort((a, b) => a.d - b.d).slice(0, 6)
    .map(({ p, d }) => `<li class="prow"><div class="pair2"><figure><i style="background:${normalizeHex(TOOLS.conv)}"></i><figcaption>${c.t('convYour')}</figcaption></figure><span class="arrow">→</span>
      <figure><i style="background:${p.hex}"></i><figcaption>${c.t('imgCapPen')}</figcaption></figure></div>
      <div class="txt"><div class="code">${c.esc(p.code)}</div><div class="nm">${c.esc(c.sub(p))}</div></div><span class="de">ΔE ${c.fmt(d)}</span></li>`).join('');
}

export function onToolsInput(c, e) {
  if (e.target.id === 'convHex') { TOOLS.conv = e.target.value; const h = normalizeHex(TOOLS.conv); if (h) document.getElementById('convPick').value = h; document.getElementById('convList').innerHTML = convList(c); return true; }
  if (e.target.id === 'convPick') { TOOLS.conv = e.target.value; document.getElementById('convHex').value = e.target.value; document.getElementById('convList').innerHTML = convList(c); return true; }
  return false;
}

export async function onToolsAction(c, a, el, e) {
  const { t, R } = c;
  if (a === 'chartAdd') c.openPicker('chart', code => { if (!TOOLS.chart.includes(code)) TOOLS.chart.push(code); }, null, t('chartAdd'));
  if (a === 'chartDel') { TOOLS.chart = TOOLS.chart.filter(x => x !== el.dataset.code); c.render(); }
  if (a === 'chartClear') { TOOLS.chart = []; c.render(); }
  if (a === 'chartFromPal') { TOOLS.chart = c.lastPalette().slice(0, MAX_CHART); c.render(); }
  if (a === 'chartFromBlend') { TOOLS.chart = c.lastBlend().slice(0, MAX_CHART); c.render(); }
  if (a === 'chartMake') {
    const pens = TOOLS.chart.map(x => R.getPen(x)).filter(p => p?.hex);
    if (pens.length >= 2) c.openWorksheet(blendingChart(pens), `blandningskarta-${pens.length}-pennor.png`);
  }
  if (a === 'guidePick') document.getElementById('guideInput').click();
  if (a === 'guideTap' && TOOLS.guide) {
    const img = el.querySelector('img'); const r = img.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    const pin = { x, y, code: null }; TOOLS.guide.pins.push(pin); c.render();
    c.openPicker('guide', code => { pin.code = code; TOOLS.guide.last = code; }, TOOLS.guide.last, t('guideChoose', TOOLS.guide.pins.length));
  }
  if (a === 'guidePin' && TOOLS.guide) {
    e.stopPropagation();
    const i = Number(el.dataset.i), pin = TOOLS.guide.pins[i];
    c.openSheet(`<div class="sheet-head"><div class="row"><h3 class="grow">${t('guidePinTitle', i + 1)}</h3><button class="btn ghost" data-close>${t('close')}</button></div></div>
      <div class="stack-btns" style="margin-bottom:8px"><button class="btn primary" id="gpChange">${t('guideChange')}</button><button class="btn danger" id="gpDel">${t('guideRemove')}</button></div>`, body => {
      body.querySelector('#gpChange').addEventListener('click', () => { c.closeSheet(); c.openPicker('guide', code => { pin.code = code; TOOLS.guide.last = code; }, pin.code, t('guideChoose', i + 1)); });
      body.querySelector('#gpDel').addEventListener('click', () => { TOOLS.guide.pins.splice(i, 1); c.closeSheet(); c.render(); });
    });
  }
  if (a === 'guideMake' && TOOLS.guide) {
    const img = new Image(); img.src = TOOLS.guide.src; await img.decode();
    const pins = TOOLS.guide.pins.filter(p => p.code);
    c.openWorksheet(coloringGuide(img, TOOLS.guide.pins, code => R.getPen(code), [...new Set(pins.map(p => p.code))].join(' · ')), `fargläggningsguide-${new Date().toISOString().slice(0, 10)}.png`);
  }
}

/** Läs in målarbilden (nedskalad, sparas bara i minnet). */
export async function loadGuideImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const s = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * s); cv.height = Math.round(img.naturalHeight * s);
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
    TOOLS.guide = { src: cv.toDataURL('image/jpeg', 0.9), pins: [], last: null };
  } finally { URL.revokeObjectURL(url); }
}


// ---------- Färglägg din mall ----------
function fillCodes(c) {
  const F = TOOLS.fill;
  const bases = F.src === 'new' ? F.newBases : c.currentPalette();
  const codes = bases.flatMap(b => (F.shadows ? [b.code, ...b.shadows] : [b.code]));
  return [...new Set(codes)].filter(code => c.R.getPen(code)?.hex);
}
function recolor(c, newPalette = false) {
  const F = TOOLS.fill;
  if (F.src === 'new' && (newPalette || !F.newBases?.length)) F.newBases = c.newPalette();
  if (F.src === 'palette' && !c.currentPalette().length) { F.src = 'new'; F.newBases = c.newPalette(); }
  F.codes = fillCodes(c);
  F.colors = assignColors(F.seg, F.codes, Math.random, F.bg);
  redraw(c);
}
function redraw(c) {
  const F = TOOLS.fill;
  F.canvas = renderPreview(F.tpl, F.seg, F.colors, code => c.R.getPen(code));
  F.preview = F.canvas.toDataURL('image/png');
}

function viewFill(c) {
  const { t, esc } = c; const F = TOOLS.fill;
  const head = `<h2>🎨 ${t('fillTitle')} ${c.info('fill')}</h2>`;
  if (!F) return `<div class="card">${head}<p class="small" style="margin-top:0">${t('fillIntro')}</p>
    <button class="btn primary" data-act="fillPick" style="width:100%">${t('fillPick')}</button></div>`;
  if (F.busy) return `<div class="card">${head}<p class="muted">${t('fillBusy')}</p></div>`;
  if (F.seg.fillable < 2) return `<div class="card">${head}<div class="note" style="margin-top:0">${t('fillNone')}</div>
    <button class="btn" data-act="fillPick" style="width:100%">${t('fillOther')}</button></div>`;
  const used = [...new Set(F.colors.values())];
  return `<div class="card" id="fillcard">${head}
    <div class="fillwrap" data-act="fillTap"><img src="${F.preview}" alt="" draggable="false"></div>
    <p class="small" style="margin:6px 2px 10px">${t('fillFound', F.seg.fillable)} ${t('fillTapHint')}</p>
    <div class="label">${t('fillSrc')}</div>
    <div class="seg"><button data-act="fillSrc" data-v="palette" class="${F.src === 'palette' ? 'on' : ''}">${t('fillSrcPal')}</button>
      <button data-act="fillSrc" data-v="new" class="${F.src === 'new' ? 'on' : ''}">${t('fillSrcNew')}</button></div>
    <p class="small" style="margin:6px 2px 0">${t(F.src === 'new' ? 'fillSrcNewHint' : 'fillSrcPalHint')}</p>
    <div class="imgopts"><button class="optchip ${F.shadows ? 'on' : ''}" data-act="fillShadows">${F.shadows ? '✓ ' : ''}${t('fillShadows')}</button>
      ${F.seg.hasBg ? `<button class="optchip ${F.bg ? 'on' : ''}" data-act="fillBg">${F.bg ? '✓ ' : ''}${t('fillBg')}</button>` : ''}</div>
    <div class="chipsel" style="margin-top:10px">${used.map(code => { const p = c.R.getPen(code); return `<span class="sh"><i style="background:${p?.hex}"></i>${esc(code)}</span>`; }).join('')}</div>
    <button class="btn primary big" data-act="fillRoll" style="margin-top:12px">🎲 ${t(F.src === 'new' ? 'fillRollNew' : 'fillRoll')}</button>
    <div class="stack-btns"><button class="btn" data-act="fillShare">${t('fillShare')}</button>
      <button class="btn" data-act="fillSheet">🖨 ${t('fillSheet')}</button>
      <button class="btn ghost" data-act="fillPick">${t('fillOther')}</button></div>
    <div class="note" style="margin-bottom:0"><span><b>${t('fillNoteTitle')}</b>${t('fillNote')}</span></div>
  </div>`;
}

export async function onFillFile(c, file) {
  TOOLS.fill = { busy: true, src: c.currentPalette().length ? 'palette' : 'new', shadows: false, newBases: [] }; c.render();
  try {
    const tpl = await loadTemplate(file);
    await new Promise(r => setTimeout(r, 20));
    const seg = segment(tpl);
    Object.assign(TOOLS.fill, { tpl, seg, busy: false });
    if (seg.fillable >= 2) recolor(c, true);
  } catch { TOOLS.fill = null; c.toast('⚠ ' + c.t('imgFailed'), 5000); }
  c.render();
  setTimeout(() => document.getElementById('fillcard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
}

export async function onFillAction(c, a, el, e) {
  const F = TOOLS.fill; const { t, R } = c;
  if (a === 'fillPick') { document.getElementById('fillInput').click(); return; }
  if (!F || F.busy) return;
  if (a === 'fillSrc') { F.src = el.dataset.v; recolor(c, F.src === 'new'); c.render(); }
  if (a === 'fillShadows') { F.shadows = !F.shadows; recolor(c); c.render(); }
  if (a === 'fillBg') { F.bg = !F.bg; recolor(c); c.render(); }
  if (a === 'fillRoll') { recolor(c, F.src === 'new'); c.render(); }
  if (a === 'fillShare') { const r = await shareOrDownload(F.canvas, `fargsatt-mall-${new Date().toISOString().slice(0, 10)}.png`); if (r === 'downloaded') c.toast(t('sheetSaved')); }
  if (a === 'fillSheet') c.openWorksheet(numberSheet(F.tpl, F.seg, F.colors, code => R.getPen(code)), `malarguide-${new Date().toISOString().slice(0, 10)}.png`);
  if (a === 'fillTap') {
    const img = el.querySelector('img'); const r = img.getBoundingClientRect();
    const id = regionAt(F.seg, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    if (id < 0) return;
    const cur = F.colors.get(id);
    const opts = [...new Set([...F.codes, ...F.colors.values()])];
    c.openSheet(`<div class="sheet-head"><div class="row"><h3 class="grow">${t('fillAreaTitle')}</h3><button class="btn ghost" data-close>${t('close')}</button></div></div>
      <div class="grid" id="fillOpts">${opts.map(code => { const p = R.getPen(code); return `<button class="tile ${code === cur ? 'on' : ''}" data-code="${c.esc(code)}"><div class="sw" style="background:${p?.hex}"></div><div class="code">${c.esc(code)}</div></button>`; }).join('')}</div>
      <div class="stack-btns" style="margin:14px 0 6px"><button class="btn" id="fillOther">${t('fillOtherPen')}</button><button class="btn ghost" id="fillWhite">${t('fillWhite')}</button></div>`, body => {
      const set = code => { if (code) F.colors.set(id, code); else F.colors.delete(id); redraw(c); c.closeSheet(); c.render(); };
      body.querySelector('#fillOpts').addEventListener('click', ev => { const b = ev.target.closest('.tile'); if (b) set(b.dataset.code); });
      body.querySelector('#fillWhite').addEventListener('click', () => set(null));
      body.querySelector('#fillOther').addEventListener('click', () => { c.closeSheet(); c.openPicker('fill', code => { F.colors.set(id, code); redraw(c); }, cur, t('fillOtherPen')); });
    });
  }
}
