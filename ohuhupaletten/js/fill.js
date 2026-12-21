// Färglägg min mall: hitta slutna ytor i en fotad linjeteckning, fyll dem med pennor och visa resultatet.
// Allt sker i telefonen – ingen AI, bilden sparas inte.
const MAX_SIDE = 820;

/** Läs in mallen, skala ned och ta fram gråskala (0–1). */
export async function loadTemplate(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    const gray = new Float32Array(w * h);
    for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    return { w, h, gray };
  } finally { URL.revokeObjectURL(url); }
}

/** Hitta linjer (lokalt mörkare än omgivningen) och de slutna ytorna mellan dem. */
export function segment(tpl) {
  const { w, h, gray } = tpl, N = w * h;
  // integralbild för lokalt medelvärde
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += gray[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
  const R = Math.max(8, Math.round(Math.max(w, h) / 40));
  const mean = (x, y) => {
    const x0 = Math.max(0, x - R), y0 = Math.max(0, y - R), x1 = Math.min(w, x + R + 1), y1 = Math.min(h, y + R + 1);
    return (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  };
  // jämna ut ljuset: dela med den ljusa nivån i omgivningen så att papperet blir vitt
  const R2 = R * 3;
  const meanR = (x, y, r) => {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1);
    return (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  };
  // integralbilder över bara ljusa pixlar (papper) – linjer drar då inte ned ljusnivån
  const IS = new Float64Array((w + 1) * (h + 1)), IC = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let rs = 0, rc = 0; for (let x = 0; x < w; x++) {
    const v = gray[y * w + x]; if (v > mean(x, y) * 0.9) { rs += v; rc++; }
    const k = (y + 1) * (w + 1) + x + 1; IS[k] = IS[k - w - 1] + rs; IC[k] = IC[k - w - 1] + rc; } }
  const box = (A, x, y, r) => { const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1);
    return A[y1 * (w + 1) + x1] - A[y0 * (w + 1) + x1] - A[y1 * (w + 1) + x0] + A[y0 * (w + 1) + x0]; };
  const norm = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, cnt = box(IC, x, y, R2);
    const bg = cnt > 10 ? box(IS, x, y, R2) / cnt : meanR(x, y, R2);
    norm[i] = Math.min(1, gray[i] / Math.max(0.05, bg * 0.97));
  }
  tpl.norm = norm;
  let line = new Uint8Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, v = gray[i];
    if (v < mean(x, y) * 0.8 || v < 0.3) line[i] = 1;
  }
  // stäng små glapp i linjerna (1 px utvidgning)
  const thick = new Uint8Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!line[y * w + x]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h) thick[yy * w + xx] = 1; }
  }
  line = thick;
  // sammanhängande ytor (4-grannar)
  const labels = new Int32Array(N).fill(-1);
  const regions = []; const stack = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (line[s] || labels[s] >= 0) continue;
    const id = regions.length; let sp = 0, area = 0, sx = 0, sy = 0, border = false; const samples = [];
    stack[sp++] = s; labels[s] = id;
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i / w) | 0;
      area++; sx += x; sy += y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
      if (samples.length < 400 && (area % 7 === 1)) samples.push(i);
      if (x > 0 && !line[i - 1] && labels[i - 1] < 0) { labels[i - 1] = id; stack[sp++] = i - 1; }
      if (x < w - 1 && !line[i + 1] && labels[i + 1] < 0) { labels[i + 1] = id; stack[sp++] = i + 1; }
      if (y > 0 && !line[i - w] && labels[i - w] < 0) { labels[i - w] = id; stack[sp++] = i - w; }
      if (y < h - 1 && !line[i + w] && labels[i + w] < 0) { labels[i + w] = id; stack[sp++] = i + w; }
    }
    const cx = sx / area, cy = sy / area;
    // punkt inne i ytan nära tyngdpunkten (för siffror i målarguiden)
    let best = samples[0], bd = Infinity;
    for (const i of samples) { const d = (i % w - cx) ** 2 + ((i / w | 0) - cy) ** 2; if (d < bd) { bd = d; best = i; } }
    regions.push({ id, area, px: best % w, py: (best / w) | 0, border });
  }
  const minArea = Math.max(40, N * 0.0003);
  regions.forEach(r => {
    r.tiny = r.area < minArea;
    // bakgrund: stora ytor som når kanten, eller den största ytan om den täcker mer än en femtedel (t.ex. innanför en ram)
    r.bg = (r.border && r.area > N * 0.04) || r.area > N * 0.2;
  });
  // grannar: ytor som ligger på var sin sida om en tunn linje
  const adj = regions.map(() => new Set());
  const step = 2;
  for (let y = step; y < h - step; y++) for (let x = step; x < w - step; x++) {
    if (!line[y * w + x]) continue;
    const a = labels[y * w + x - step - 1] ?? -1, b = labels[y * w + x + step + 1] ?? -1;
    const c = labels[(y - step - 1) * w + x] ?? -1, d = labels[(y + step + 1) * w + x] ?? -1;
    if (a >= 0 && b >= 0 && a !== b) { adj[a].add(b); adj[b].add(a); }
    if (c >= 0 && d >= 0 && c !== d) { adj[c].add(d); adj[d].add(c); }
  }
  return { w, h, labels, regions, adj, fillable: regions.filter(r => !r.tiny && !r.bg).length, hasBg: regions.some(r => r.bg && !r.border) };
}

/**
 * Fördela pennor på ytorna. Grannar får helst olika pennor; stora ytor sprids jämnt över färgerna.
 * @param {string[]} codes  pennkoder att använda
 */
export function assignColors(seg, codes, rnd = Math.random, withBg = false) {
  const out = new Map();
  const list = seg.regions.filter(r => !r.tiny && (!r.bg || (withBg && !r.border))).sort((a, b) => b.area - a.area);
  const usage = new Map(codes.map(c => [c, 0]));
  for (const r of list) {
    const taken = new Set([...seg.adj[r.id]].map(n => out.get(n)).filter(Boolean));
    let cands = codes.filter(c => !taken.has(c));
    if (!cands.length) cands = codes.slice();
    // föredra minst använda (jämn fördelning), slumpa bland dem
    const min = Math.min(...cands.map(c => usage.get(c)));
    const pool = cands.filter(c => usage.get(c) === min);
    const pick = pool[Math.floor(rnd() * pool.length)];
    out.set(r.id, pick); usage.set(pick, usage.get(pick) + 1);
  }
  return out;
}

const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

/** Förhandsvisning: pennfärgen gånger mallens gråskala (linjerna syns som på papper). */
export function renderPreview(tpl, seg, colors, getPen) {
  const { w, h, gray } = tpl;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); const im = g.createImageData(w, h); const d = im.data;
  const rgb = new Map();
  for (const [id, code] of colors) { const p = getPen(code); if (p?.hex) rgb.set(id, hexRgb(p.hex)); }
  for (let i = 0; i < w * h; i++) {
    const L = tpl.norm ? tpl.norm[i] : Math.min(1, gray[i] * 1.12); // papperet blir vitt
    let col = rgb.get(seg.labels[i]);
    if (!col && seg.labels[i] < 0 && L > 0.5) {
      // ljus kantpixel vid en linje: låna grannytans färg så att färgen går ända fram
      const x = i % w;
      for (const o of [-1, 1, -w, w, -2, 2, -2 * w, 2 * w, -3, 3, -3 * w, 3 * w]) {
        const j = i + o; if (j < 0 || j >= w * h || Math.abs((j % w) - x) > 3) continue;
        const cc = rgb.get(seg.labels[j]); if (cc) { col = cc; break; }
      }
    }
    const k = i * 4;
    if (col) { const shade = Math.min(1, L / 0.92); d[k] = col[0] * shade; d[k + 1] = col[1] * shade; d[k + 2] = col[2] * shade; }
    else { d[k] = d[k + 1] = d[k + 2] = L * 255; }
    d[k + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return c;
}

/** Vilken yta (id) ligger under punkten (0–1-koordinater)? Linjer ger närmaste yta. */
export function regionAt(seg, fx, fy) {
  const { w, h, labels, regions } = seg;
  const x0 = Math.round(fx * (w - 1)), y0 = Math.round(fy * (h - 1));
  for (let r = 0; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const id = labels[y * w + x]; if (id >= 0 && !regions[id].tiny) return id;
  }
  return -1;
}

/** A4-målarguide: mallen i gråskala med en siffra per yta + förklaring siffra → penna. */
export function numberSheet(tpl, seg, colors, getPen) {
  const W = 1240, H = 1754, M = 80;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#1d1b1a'; g.font = '700 44px system-ui, sans-serif'; g.fillText('Målarguide', M, M + 28);
  g.fillStyle = '#8a847d'; g.font = '400 22px system-ui, sans-serif'; g.fillText('Färglägg varje yta med pennan för siffran. Ohuhupaletten · ' + new Date().toLocaleDateString('sv-SE'), M, M + 66);
  const codes = [...new Set([...colors.values()])];
  const num = new Map(codes.map((cd, i) => [cd, i + 1]));
  // mallen (ljusad gråskala)
  const t = document.createElement('canvas'); t.width = tpl.w; t.height = tpl.h;
  const tg = t.getContext('2d'); const im = tg.createImageData(tpl.w, tpl.h);
  for (let i = 0; i < tpl.w * tpl.h; i++) { const v = Math.min(255, (tpl.norm ? tpl.norm[i] : tpl.gray[i] * 1.15) * 255); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; }
  tg.putImageData(im, 0, 0);
  const legendRows = Math.ceil(codes.length / 3);
  const maxW = W - 2 * M, maxH = H - (M + 110) - 110 - legendRows * 56;
  const s = Math.min(maxW / tpl.w, maxH / tpl.h), iw = tpl.w * s, ih = tpl.h * s, ix = M + (maxW - iw) / 2, iy = M + 100;
  g.drawImage(t, ix, iy, iw, ih);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const r of seg.regions) {
    const cd = colors.get(r.id); if (!cd) continue;
    const fs = Math.max(13, Math.min(26, Math.sqrt(r.area) * s * 0.35));
    g.font = `700 ${fs}px system-ui, sans-serif`; g.fillStyle = '#1d1b1a';
    g.fillText(String(num.get(cd)), ix + r.px * s, iy + r.py * s);
  }
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  let y = iy + ih + 60; const cw = maxW / 3;
  codes.forEach((cd, i) => {
    const p = getPen(cd), x = M + (i % 3) * cw, yy = y + Math.floor(i / 3) * 56;
    g.fillStyle = '#1d1b1a'; g.font = '800 26px system-ui, sans-serif'; g.fillText(String(i + 1), x, yy + 28);
    g.fillStyle = p?.hex || '#ddd'; g.beginPath(); g.roundRect(x + 40, yy, 38, 38, 8); g.fill();
    g.fillStyle = '#1d1b1a'; g.font = '700 24px system-ui, sans-serif'; g.fillText(cd, x + 90, yy + 28);
  });
  return c;
}
