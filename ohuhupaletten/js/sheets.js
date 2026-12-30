// Övningsblad (A4, 150 dpi) för utskrift: provrutor, blandningsfält och skuggövningar.
const W = 1240, H = 1754, M = 90;
const INK = '#1d1b1a', SOFT = '#8a847d', LINE = '#3a3633';

function setup(title, subtitle) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = INK; g.font = '700 46px system-ui, sans-serif'; g.textBaseline = 'alphabetic';
  g.fillText(title, M, M + 30);
  g.fillStyle = SOFT; g.font = '400 24px system-ui, sans-serif';
  g.fillText(subtitle, M, M + 70);
  g.fillText('Ohuhupaletten · ' + new Date().toLocaleDateString('sv-SE'), M, H - 50);
  return { c, g, y: M + 120 };
}
function heading(ctx, text, hint) {
  const { g } = ctx;
  g.fillStyle = INK; g.font = '700 30px system-ui, sans-serif'; g.fillText(text, M, ctx.y);
  if (hint) { g.fillStyle = SOFT; g.font = '400 21px system-ui, sans-serif'; g.fillText(hint, M, ctx.y + 32); ctx.y += 32; }
  ctx.y += 26;
}
function box(g, x, y, w, h, r = 10) {
  g.strokeStyle = LINE; g.lineWidth = 2.5;
  g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke();
}
function chip(g, x, y, hex, code, size = 30) {
  g.fillStyle = hex || '#eee'; g.beginPath(); g.roundRect(x, y, size, size, 7); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; g.stroke();
  g.fillStyle = INK; g.font = '700 22px system-ui, sans-serif'; g.fillText(code, x + size + 8, y + size - 7);
}

/** Provrutor: liten digital referens + tom ruta att färga i, i ett rutnät. */
function swatchGrid(ctx, pens, cols = 4) {
  const { g } = ctx;
  const cw = (W - 2 * M) / cols, bh = 110;
  pens.forEach((p, i) => {
    const x = M + (i % cols) * cw, y = ctx.y + Math.floor(i / cols) * (bh + 60);
    chip(g, x, y, p.hex, p.code);
    box(g, x, y + 40, cw - 30, bh);
  });
  ctx.y += Math.ceil(pens.length / cols) * (bh + 60) + 40;
}

export function blendSheet(pens, title) {
  const ctx = setup('Övningsblad – övergång', title);
  const { g } = ctx;
  heading(ctx, '1. Färgprov', 'Färglägg en ruta med varje penna och jämför med färgen på skärmen.');
  swatchGrid(ctx, pens, Math.min(5, Math.max(3, pens.length)));
  heading(ctx, '2. Blanda två och två', 'Börja med den ljusa pennan i hela fältet, lägg den mörka från höger och blanda mot mitten.');
  const pairs = pens.slice(0, -1).map((p, i) => [p, pens[i + 1]]);
  const rowH = Math.min(92, (H - ctx.y - 520) / Math.max(1, pairs.length));
  pairs.forEach(([a, b]) => {
    chip(g, M, ctx.y + rowH / 2 - 15, a.hex, a.code);
    const bx = M + 170, bw = W - 2 * M - 340;
    box(g, bx, ctx.y + 6, bw, rowH - 18);
    chip(g, bx + bw + 20, ctx.y + rowH / 2 - 15, b.hex, b.code);
    ctx.y += rowH;
  });
  ctx.y += 30;
  heading(ctx, '3. Hela övergången', 'Lägg pennorna i ordning från vänster till höger och mjuka upp skarvarna.');
  const bw = W - 2 * M, bh = 120;
  for (let r = 0; r < 2 && ctx.y + bh + 70 < H - 90; r++) {
    pens.forEach((p, i) => {
      const x = M + (bw * (i + 0.5)) / pens.length;
      g.fillStyle = p.hex; g.beginPath(); g.arc(x, ctx.y + 10, 10, 0, 7); g.fill();
      g.fillStyle = INK; g.font = '700 20px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(p.code, x, ctx.y + 46); g.textAlign = 'left';
    });
    box(g, M, ctx.y + 60, bw, bh);
    ctx.y += bh + 100;
  }
  return ctx.c;
}

export function paletteSheet(bases, title) {
  const ctx = setup('Övningsblad – palett', title);
  const { g } = ctx;
  heading(ctx, '1. Färgprov', 'Grundfärgen och dess skuggor. Färglägg rutorna och jämför.');
  // radhöjd anpassas så att upp till 10 grundfärger får plats på ett A4
  const rowH = Math.min(150, Math.max(78, (H - ctx.y - 560) / bases.length));
  const bh = Math.max(26, rowH - 84), compact = rowH < 120;
  bases.forEach(b => {
    const items = [b.pen, ...b.shadows];
    items.forEach((p, i) => {
      const x = M + i * 260;
      chip(g, x, ctx.y, p.hex, p.code, compact ? 26 : 30);
      if (!compact) { g.fillStyle = SOFT; g.font = '400 18px system-ui, sans-serif'; g.fillText(i === 0 ? 'grundfärg' : i === 1 ? 'skugga' : 'djup skugga', x, ctx.y + 40 + bh + 22); }
      box(g, x, ctx.y + (compact ? 32 : 40), 230, bh);
    });
    ctx.y += rowH;
  });
  if (compact) { g.fillStyle = SOFT; g.font = '400 18px system-ui, sans-serif'; g.fillText('Kolumner: grundfärg · skugga · djup skugga', M, ctx.y + 4); ctx.y += 20; }
  ctx.y += 45;
  heading(ctx, '2. Skugga en kula', 'Ljuset kommer uppifrån vänster (☀). Grundfärg överallt, skuggor nedåt höger.');
  const n = bases.length, cols = n <= 3 ? n : n <= 8 ? 4 : 5, cw = (W - 2 * M) / cols, rows = Math.ceil(n / cols);
  const rad = Math.max(34, Math.min(105, cw / 2 - 36, ((H - ctx.y - 110) / rows - 110) / 2));
  bases.forEach((b, i) => {
    const cx = M + (i % cols) * cw + cw / 2, cy = ctx.y + Math.floor(i / cols) * (rad * 2 + 110) + rad + 20;
    g.strokeStyle = LINE; g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy, rad, 0, 7); g.stroke();
    g.setLineDash([6, 8]); g.beginPath(); g.ellipse(cx + 18, cy + rad + 16, rad * 0.8, 14, 0, 0, 7); g.stroke(); g.setLineDash([]);
    g.fillStyle = INK; g.font = '400 26px system-ui, sans-serif'; g.fillText('☀', cx - rad - 10, cy - rad + 6);
    g.font = '700 20px system-ui, sans-serif'; g.textAlign = 'center';
    g.font = `700 ${n > 6 ? 16 : 20}px system-ui, sans-serif`;
    g.fillText([b.pen.code, ...b.shadows.map(s => s.code)].join(' → '), cx, cy + rad + 58); g.textAlign = 'left';
  });
  return ctx.c;
}

/** Dela bladet (t.ex. till utskrift) eller ladda ner det som PNG. */
export async function shareOrDownload(canvas, filename) {
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'aborted'; }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 3000);
  return 'downloaded';
}

/** Blandningskarta: rutnät där radens penna läggs först och kolumnens penna ovanpå. */
export function blendingChart(pens, title = '') {
  const ctx = setup('Blandningskarta', title || pens.map(p => p.code).join(' · '));
  const { g } = ctx;
  heading(ctx, 'Så gör du', 'Diagonalen: bara pennan. Övriga rutor: radens penna först, kolumnens penna ovanpå.');
  const n = pens.length, head = 130;
  const cell = Math.min(150, (W - 2 * M - head) / n, (H - ctx.y - 160 - head) / n);
  const x0 = M + head, y0 = ctx.y + head;
  pens.forEach((p, i) => {
    // kolumnrubrik
    const cx = x0 + i * cell + cell / 2;
    g.fillStyle = p.hex; g.beginPath(); g.roundRect(cx - 20, ctx.y + 30, 40, 40, 8); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = INK; g.font = '700 20px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(p.code, cx, ctx.y + 100); g.textAlign = 'left';
    // radrubrik
    const ry = y0 + i * cell + cell / 2;
    g.fillStyle = p.hex; g.beginPath(); g.roundRect(M, ry - 20, 40, 40, 8); g.fill(); g.stroke();
    g.fillStyle = INK; g.fillText(p.code, M + 50, ry + 7);
  });
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const x = x0 + c * cell, y = y0 + r * cell;
    g.strokeStyle = LINE; g.lineWidth = 2; g.strokeRect(x + 4, y + 4, cell - 8, cell - 8);
    if (r === c) { g.fillStyle = SOFT; g.font = '400 16px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('ren', x + cell / 2, y + cell - 14); g.textAlign = 'left'; }
  }
  g.fillStyle = SOFT; g.font = '400 20px system-ui, sans-serif';
  g.fillText('↓ först  ·  → ovanpå', M, y0 + n * cell + 44);
  return ctx.c;
}

/** Färgläggningsguide: bilden med numrerade nålar och en förklaring med pennkoder. */
export function coloringGuide(img, pins, getPen, title = '') {
  const ctx = setup('Färgläggningsguide', title);
  const { g } = ctx;
  const maxW = W - 2 * M, maxH = 1050;
  const s = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
  const iw = img.naturalWidth * s, ih = img.naturalHeight * s, ix = M + (maxW - iw) / 2, iy = ctx.y;
  g.drawImage(img, ix, iy, iw, ih);
  g.strokeStyle = 'rgba(0,0,0,.15)'; g.lineWidth = 1; g.strokeRect(ix, iy, iw, ih);
  pins.forEach((p, i) => {
    const pen = getPen(p.code), x = ix + p.x * iw, y = iy + p.y * ih;
    g.fillStyle = pen?.hex || '#bbb'; g.beginPath(); g.arc(x, y, 19, 0, 7); g.fill();
    g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.lineWidth = 1.5; g.strokeStyle = INK; g.beginPath(); g.arc(x, y, 21, 0, 7); g.stroke();
    g.fillStyle = INK; g.font = '800 20px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - 13, y - 12, 26, 24, 6); g.fill();
    g.fillStyle = INK; g.fillText(String(i + 1), x, y + 7); g.textAlign = 'left';
  });
  ctx.y = iy + ih + 60;
  heading(ctx, 'Pennor');
  // slå ihop nålar med samma penna
  const byCode = new Map();
  pins.forEach((p, i) => { if (!p.code) return; if (!byCode.has(p.code)) byCode.set(p.code, []); byCode.get(p.code).push(i + 1); });
  const cols = 2, cw = (W - 2 * M) / cols; let k = 0;
  for (const [code, nums] of byCode) {
    const pen = getPen(code); const x = M + (k % cols) * cw, y = ctx.y + Math.floor(k / cols) * 52;
    if (y > H - 110) break;
    chip(g, x, y, pen?.hex, code, 34);
    g.fillStyle = SOFT; g.font = '400 20px system-ui, sans-serif'; g.fillText('nr ' + nums.join(', '), x + 160, y + 26);
    k++;
  }
  return ctx.c;
}
