// Färger från bild: hittar bildens viktigaste färger (k-means i OKLab) och matchar dem mot dina pennor.
// Allt sker i telefonen – bilden skickas ingenstans och sparas inte.
import { srgbToLinear, linearToSrgb, linearToOklab, oklabToHex, deltaE, toOklch } from './color.js';

const MAX_SIDE = 300;      // bilden skalas ned före analys (snabbt och räcker för färger)
const K = 14;              // antal färgkluster innan sammanslagning
const PAPER_TARGET = srgbToLinear(248);

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Läs in bildfilen, skala ned och returnera pixlar (linjärt RGB) + en liten förhandsbild. */
export async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Kunde inte läsa bilden')); i.src = url; });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    // förhandsbild
    const ts = Math.min(1, 360 / Math.max(img.naturalWidth, img.naturalHeight));
    const t = document.createElement('canvas'); t.width = Math.round(img.naturalWidth * ts); t.height = Math.round(img.naturalHeight * ts);
    t.getContext('2d').drawImage(img, 0, 0, t.width, t.height);
    return { data, w, h, thumb: t.toDataURL('image/jpeg', 0.8) };
  } finally { URL.revokeObjectURL(url); }
}

/**
 * Analysera pixlar: valfri ljusrättning mot vitt papper, uteslut papperet, klustra färgerna.
 * @returns {{clusters: Array<{lab:number[], hex:string, share:number}>, paperFound:boolean, paperUsed:boolean}}
 */
export function analyzePixels(data, { correctPaper = true, w = 1, cropToPaper = true, ignoreBlack = true } = {}) {
  let px = [], xy = [], ij = [];
  const h = Math.round(data.length / 4 / w);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    if (data[i + 3] < 128) continue;
    px.push([srgbToLinear(data[i]), srgbToLinear(data[i + 1]), srgbToLinear(data[i + 2])]);
    ij.push([j % w, Math.floor(j / w)]);
  }
  if (!px.length) return { clusters: [], paperFound: false, paperUsed: false };
  const findPaper = labsIn => {
    const greyL = labsIn.filter(l => Math.hypot(l[1], l[2]) < 0.05).map(l => l[0]).sort((a, b) => a - b);
    const Lp = greyL.length ? greyL[Math.floor(greyL.length * 0.85)] : 1;
    const idx = [];
    labsIn.forEach((l, i) => { if (l[0] > 0.45 && l[0] >= Lp - 0.07 && Math.hypot(l[1], l[2]) < 0.05) idx.push(i); });
    return idx;
  };

  // Beskär till papperet: ofta syns bord, hand eller mörk bakgrund runt teckningen.
  let cropped = false;
  if (cropToPaper) {
    const l0 = px.map(p => linearToOklab(...p));
    const pi = findPaper(l0);
    if (pi.length >= px.length * 0.05) {
      const xs = pi.map(i => ij[i][0]).sort((a, b) => a - b), ys = pi.map(i => ij[i][1]).sort((a, b) => a - b);
      const q = (a, f) => a[Math.min(a.length - 1, Math.floor(a.length * f))];
      let x0 = q(xs, 0.01), x1 = q(xs, 0.99), y0 = q(ys, 0.01), y1 = q(ys, 0.99);
      const ix = (x1 - x0) * 0.015, iy = (y1 - y0) * 0.015;
      x0 += ix; x1 -= ix; y0 += iy; y1 -= iy;
      if ((x1 - x0) * (y1 - y0) < w * h * 0.85 && (x1 - x0) > w * 0.2 && (y1 - y0) > h * 0.15) {
        const keep = ij.map(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
        px = px.filter((_, i) => keep[i]); ij = ij.filter((_, i) => keep[i]);
        cropped = true;
      }
    }
  }
  xy = ij.map(([x, y]) => [x / w, y / w]);

  // Papper: den ljusaste ofärgade ytan (mobilkameror gör ofta vitt papper ljusgrått).
  const labs0 = px.map(p => linearToOklab(...p));
  const paperIdx = findPaper(labs0);
  const paperFound = paperIdx.length >= px.length * 0.08;
  let gainAt = () => [1, 1, 1];
  if (paperFound && correctPaper) {
    // jämn yta (2:a grad) per kanal anpassad till papperet -> rättar både ljusets färg och ojämn belysning
    const feats = ([x, y]) => [1, x, y, x * x, y * y, x * y];
    const fit = c => {
      const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), bv = new Array(6).fill(0);
      const step = Math.max(1, Math.floor(paperIdx.length / 4000));
      for (let n = 0; n < paperIdx.length; n += step) {
        const i = paperIdx[n], f = feats(xy[i]), v = px[i][c];
        for (let r = 0; r < 6; r++) { bv[r] += f[r] * v; for (let q = 0; q < 6; q++) A[r][q] += f[r] * f[q]; }
      }
      for (let r = 0; r < 6; r++) A[r][r] += 1e-6;
      // Gauss-elimination
      for (let col = 0; col < 6; col++) {
        let piv = col; for (let r = col + 1; r < 6; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
        [A[col], A[piv]] = [A[piv], A[col]]; [bv[col], bv[piv]] = [bv[piv], bv[col]];
        for (let r = col + 1; r < 6; r++) { const m = A[r][col] / A[col][col]; for (let q = col; q < 6; q++) A[r][q] -= m * A[col][q]; bv[r] -= m * bv[col]; }
      }
      const x = new Array(6).fill(0);
      for (let r = 5; r >= 0; r--) { let sum = bv[r]; for (let q = r + 1; q < 6; q++) sum -= A[r][q] * x[q]; x[r] = sum / A[r][r]; }
      return x;
    };
    const coefs = [0, 1, 2].map(fit);
    gainAt = i => { const f = feats(xy[i]); return coefs.map(cf => PAPER_TARGET / Math.max(cf.reduce((a, c, k) => a + c * f[k], 0), 1e-3)); };
  }
  const labs = px.map((p, i) => { const g = gainAt(i); return linearToOklab(Math.min(1, p[0] * g[0]), Math.min(1, p[1] * g[1]), Math.min(1, p[2] * g[2])); });

  // Uteslut papperet (annars blir "vitt" den största färgen)
  const pIdx = new Set(paperIdx);
  const isPaper = (l, i) => pIdx.has(i) || (l[0] > 0.9 && Math.hypot(l[1], l[2]) < 0.04);
  // Svarta konturer (tusch/fineliner) tar ofta stor yta men är inte markerfärger.
  const isBlack = l => l[0] < 0.34 && Math.hypot(l[1], l[2]) < 0.045;
  let blackN = 0;
  const pts = labs.filter((l, i) => {
    if (paperFound && isPaper(l, i)) return false;
    if (isBlack(l)) { blackN++; if (ignoreBlack) return false; }
    return true;
  });
  const blackShare = blackN / Math.max(1, labs.length - (paperFound ? labs.filter((l, i) => isPaper(l, i)).length : 0));
  const meta = { paperFound, paperUsed: paperFound && correctPaper, cropped, blackShare, blackIgnored: ignoreBlack && blackN > 0 };
  if (!pts.length) return { clusters: [], ...meta };

  // k-means++ (fast frö -> samma bild ger samma svar)
  const rnd = mulberry32(42);
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const k = Math.min(K, pts.length);
  const cents = [pts[Math.floor(rnd() * pts.length)].slice()];
  const dist = pts.map(p => d2(p, cents[0]));
  while (cents.length < k) {
    const sum = dist.reduce((a, b) => a + b, 0);
    let r = rnd() * sum, idx = 0;
    for (; idx < pts.length - 1 && r > dist[idx]; idx++) r -= dist[idx];
    cents.push(pts[idx].slice());
    pts.forEach((p, i) => { dist[i] = Math.min(dist[i], d2(p, cents[cents.length - 1])); });
  }
  const assign = new Int32Array(pts.length);
  for (let it = 0; it < 14; it++) {
    const acc = cents.map(() => [0, 0, 0, 0]);
    pts.forEach((p, i) => {
      let best = 0, bd = Infinity;
      for (let c = 0; c < cents.length; c++) { const d = d2(p, cents[c]); if (d < bd) { bd = d; best = c; } }
      assign[i] = best; const a = acc[best]; a[0] += p[0]; a[1] += p[1]; a[2] += p[2]; a[3]++;
    });
    acc.forEach((a, c) => { if (a[3]) cents[c] = [a[0] / a[3], a[1] / a[3], a[2] / a[3]]; });
  }
  const counts = new Array(cents.length).fill(0);
  assign.forEach(c => counts[c]++);
  let clusters = cents.map((lab, c) => ({ lab, n: counts[c] })).filter(c => c.n > 0);
  // slå ihop nästan lika färger
  clusters.sort((a, b) => b.n - a.n);
  const merged = [];
  for (const c of clusters) {
    const m = merged.find(x => deltaE(x.lab, c.lab) < 4.5);
    if (m) { const n = m.n + c.n; m.lab = m.lab.map((v, i) => (v * m.n + c.lab[i] * c.n) / n); m.n = n; }
    else merged.push({ ...c });
  }
  const total = pts.length;
  clusters = merged.map(c => ({ lab: c.lab, hex: oklabToHex(c.lab), share: c.n / total }))
    .filter(c => c.share >= 0.012).sort((a, b) => b.share - a.share);
  return { clusters, ...meta };
}

/**
 * Matcha klusterfärger mot pennor. Samma penna för flera kluster slås ihop.
 * @returns Array<{ pen, hex (färgen i bilden), d (ΔE), share }>
 */
export function matchPens(clusters, pens, n) {
  const out = [];
  for (const c of clusters) {
    let best = null, bd = Infinity;
    for (const p of pens) { const d = deltaE(p.lab, c.lab); if (d < bd) { bd = d; best = p; } }
    if (!best) continue;
    const ex = out.find(o => o.pen.code === best.code);
    if (ex) ex.share += c.share;
    else out.push({ pen: best, hex: c.hex, lab: c.lab, d: bd, share: c.share });
  }
  return out.sort((a, b) => b.share - a.share).slice(0, n);
}

/** Närmaste pennor till en färg (för att byta en matchning). */
export const nearestPens = (lab, pens, exclude = new Set(), limit = 20) =>
  pens.filter(p => !exclude.has(p.code)).map(p => ({ p, d: deltaE(p.lab, lab) })).sort((a, b) => a.d - b.d).slice(0, limit);

export const isGreyish = lab => toOklch(lab)[1] < 0.03;
