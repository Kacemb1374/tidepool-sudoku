/* Tidepool Sudoku: read a sudoku from a photo on the phone itself (offline build).
   Steps: guess the grid's corners -> the player adjusts them -> straighten the grid ->
   find which squares hold a digit -> read each digit with Tesseract (bundled in vendor/). */
(function () {
  'use strict';
  const BASE = new URL('./', location.href).href;
  const W = 48, S = W * 9;            // straightened grid: 48 px per square

  /* ---------- Tesseract worker (one per session, made on first use) ---------- */
  let workerP = null;
  function loadScript(src) {
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  }
  function getWorker() {
    if (workerP) return workerP;
    workerP = (async () => {
      if (!window.Tesseract) await loadScript(BASE + 'vendor/tesseract.min.js');
      const w = await Tesseract.createWorker('eng', 1, {
        workerPath: BASE + 'vendor/worker.min.js', corePath: BASE + 'vendor/core', langPath: BASE + 'vendor/lang',
        workerBlobURL: false, gzip: true
      });
      await w.setParameters({ tessedit_char_whitelist: '123456789', tessedit_pageseg_mode: '10' });
      return w;
    })();
    workerP.catch(() => { workerP = null; });
    return workerP;
  }
  // Fetch the reader once while online, so scanning also works in airplane mode later.
  function warmUp() {
    try { if (localStorage.getItem('tp.scanReady') === '1') return; } catch (e) {}
    if (!navigator.onLine) return;
    getWorker().then(() => { try { localStorage.setItem('tp.scanReady', '1'); } catch (e) {} }).catch(() => {});
  }
  window.addEventListener('load', () => setTimeout(warmUp, 4000));

  /* ---------- image helpers ---------- */
  function loadImage(file) {
    return new Promise((ok, no) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); ok(img); };
      img.onerror = () => { URL.revokeObjectURL(url); no(new Error('img')); };
      img.src = url;
    });
  }
  function toCanvas(img, max) {
    const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  function gray(c) {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, g = new Float32Array(c.width * c.height);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
    return g;
  }
  // Dark-on-light threshold against the local average, so shadows and uneven light don't matter.
  function adaptive(g, w, h, r, c) {
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    const b = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
        b[y * w + x] = g[y * w + x] < sum / ((y1 - y0) * (x1 - x0)) - c ? 1 : 0;
      }
    }
    return b;
  }
  // Connected dark regions (8-neighbour). Returns a label map and per-region stats.
  function components(b, w, h) {
    const lab = new Int32Array(w * h), comps = [], stack = new Int32Array(w * h);
    for (let p = 0; p < w * h; p++) {
      if (!b[p] || lab[p]) continue;
      const id = comps.length + 1; let sp = 0, n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
      stack[sp++] = p; lab[p] = id;
      while (sp) {
        const q = stack[--sp], x = q % w, y = (q - x) / w; n++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const r = ny * w + nx; if (b[r] && !lab[r]) { lab[r] = id; stack[sp++] = r; }
        }
      }
      comps.push({ id, n, x0, y0, x1, y1 });
    }
    return { lab, comps };
  }

  /* ---------- 1. guess the grid's corners ---------- */
  function guessCorners(c) {
    const k = Math.min(1, 600 / Math.max(c.width, c.height)), w = Math.round(c.width * k), h = Math.round(c.height * k);
    const sc = document.createElement('canvas'); sc.width = w; sc.height = h; sc.getContext('2d').drawImage(c, 0, 0, w, h);
    const b = adaptive(gray(sc), w, h, 10, 8), { lab, comps } = components(b, w, h);
    // The grid lines form one large connected shape: take the biggest box that isn't the whole frame.
    // A grid has lines running through its middle; a page edge or a frame does not.
    const cand = comps.filter(cp => { const bw = cp.x1 - cp.x0, bh = cp.y1 - cp.y0; return bw >= w * 0.25 && bh >= h * 0.2 && bw / bh < 1.8 && bh / bw < 1.8; });
    let best = null;
    for (const cp of cand) {
      const bw = cp.x1 - cp.x0, bh = cp.y1 - cp.y0, ix0 = cp.x0 + bw * 0.2, ix1 = cp.x1 - bw * 0.2, iy0 = cp.y0 + bh * 0.2, iy1 = cp.y1 - bh * 0.2;
      let inner = 0;
      for (let y = Math.ceil(iy0); y <= iy1; y++) for (let x = Math.ceil(ix0); x <= ix1; x++) if (lab[y * w + x] === cp.id) inner++;
      if (inner < (bw + bh) * 0.3) continue;
      if (!best || inner > best.score) best = Object.assign({ score: inner }, cp);
    }
    const inset = [[0.08, 0.08], [0.92, 0.08], [0.92, 0.92], [0.08, 0.92]].map(([u, v]) => [u * c.width, v * c.height]);
    if (!best) return inset;
    let tl = null, tr = null, br = null, bl = null, a = Infinity, bq = -Infinity, cq = -Infinity, dq = Infinity;
    for (let y = best.y0; y <= best.y1; y++) for (let x = best.x0; x <= best.x1; x++) {
      if (lab[y * w + x] !== best.id) continue;
      if (x + y < a) { a = x + y; tl = [x, y]; }
      if (x + y > bq) { bq = x + y; br = [x, y]; }
      if (x - y > cq) { cq = x - y; tr = [x, y]; }
      if (x - y < dq) { dq = x - y; bl = [x, y]; }
    }
    return [tl, tr, br, bl].map(([x, y]) => [x / k, y / k]);
  }

  /* ---------- 2. the player adjusts the corners ---------- */
  function adjustCorners(c, corners) {
    return new Promise(resolve => {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'position:fixed;inset:0;z-index:300;background:#0b171c;display:flex;flex-direction:column;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top,0px)) 10px calc(12px + env(safe-area-inset-bottom,0px));box-sizing:border-box;font-family:-apple-system,sans-serif;color:#fff';
      wrap.innerHTML = '<div style="font-size:15px;text-align:center;line-height:1.35;max-width:440px">Drag the four dots onto the four outside corners of the sudoku grid.</div>' +
        '<div style="flex:1;min-height:0;width:100%;display:grid;place-items:center"><canvas style="touch-action:none;border-radius:6px"></canvas></div>' +
        '<div style="display:flex;gap:10px;width:100%;max-width:440px"><button data-a="no" style="flex:1;padding:13px;border-radius:12px;border:1px solid #2a434b;background:#152a32;color:#fff;font-size:16px;font-weight:700">Cancel</button>' +
        '<button data-a="go" style="flex:2;padding:13px;border-radius:12px;border:0;background:#4cc3d0;color:#04262c;font-size:16px;font-weight:700">Read puzzle</button></div>';
      document.body.appendChild(wrap);
      const cv = wrap.querySelector('canvas'), box = cv.parentNode, ctx = cv.getContext('2d');
      const area = box.getBoundingClientRect(), k = Math.min(area.width / c.width, area.height / c.height), dpr = window.devicePixelRatio || 1;
      const cw = Math.floor(c.width * k), ch = Math.floor(c.height * k);
      cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; cv.width = cw * dpr; cv.height = ch * dpr;
      const pts = corners.map(([x, y]) => [x * k, y * k]);
      let drag = -1, grab = [0, 0];
      function draw() {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.drawImage(c, 0, 0, cw, ch);
        ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.rect(0, 0, cw, ch);
        ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 3; i >= 1; i--) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); ctx.fill('evenodd');
        ctx.strokeStyle = '#4cc3d0'; ctx.lineWidth = 2; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.stroke();
        for (const [x, y] of pts) { ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fillStyle = 'rgba(76,195,208,.35)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke(); }
        if (drag >= 0) {   // magnifier, in the corner away from the finger
          const [x, y] = pts[drag], R = 56, z = 3, mx = x < cw / 2 ? cw - R - 8 : R + 8, my = R + 8;
          ctx.save(); ctx.beginPath(); ctx.arc(mx, my, R, 0, 7); ctx.clip();
          ctx.drawImage(c, (x - R / z) / k, (y - R / z) / k, (2 * R / z) / k, (2 * R / z) / k, mx - R, my - R, 2 * R, 2 * R);
          ctx.restore();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(mx, my, R, 0, 7); ctx.stroke();
          ctx.strokeStyle = '#ff5b5b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(mx - 10, my); ctx.lineTo(mx + 10, my); ctx.moveTo(mx, my - 10); ctx.lineTo(mx, my + 10); ctx.stroke();
        }
      }
      const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      cv.addEventListener('pointerdown', e => {
        const [x, y] = pos(e); let bi = -1, bd = 48 * 48;
        pts.forEach(([px, py], i) => { const d = (px - x) ** 2 + (py - y) ** 2; if (d < bd) { bd = d; bi = i; } });
        if (bi < 0) return;
        drag = bi; grab = [pts[bi][0] - x, pts[bi][1] - y]; cv.setPointerCapture(e.pointerId); draw(); e.preventDefault();
      });
      cv.addEventListener('pointermove', e => {
        if (drag < 0) return;
        const [x, y] = pos(e);
        pts[drag] = [Math.max(0, Math.min(cw, x + grab[0])), Math.max(0, Math.min(ch, y + grab[1]))]; draw(); e.preventDefault();
      });
      const up = () => { drag = -1; draw(); };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      wrap.addEventListener('click', e => {
        const a = e.target.dataset && e.target.dataset.a; if (!a) return;
        wrap.remove(); resolve(a === 'go' ? pts.map(([x, y]) => [x / k, y / k]) : null);
      });
      draw();
    });
  }

  /* ---------- 3. straighten the grid ---------- */
  // Homography that maps the square (0,0)-(S,S) onto the four corners (tl, tr, br, bl).
  function homography(q) {
    const src = [[0, 0], [S, 0], [S, S], [0, S]], A = [], bv = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = q[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); bv.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); bv.push(v);
    }
    for (let i = 0; i < 8; i++) {   // Gaussian elimination
      let m = i; for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r;
      [A[i], A[m]] = [A[m], A[i]]; [bv[i], bv[m]] = [bv[m], bv[i]];
      for (let r = 0; r < 8; r++) { if (r === i) continue; const f = A[r][i] / A[i][i]; for (let k = i; k < 8; k++) A[r][k] -= f * A[i][k]; bv[r] -= f * bv[i]; }
    }
    return bv.map((x, i) => x / A[i][i]);
  }
  function warp(c, corners) {
    const g = gray(c), w = c.width, h = c.height, H = homography(corners), out = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = H[6] * x + H[7] * y + 1, u = (H[0] * x + H[1] * y + H[2]) / d, v = (H[3] * x + H[4] * y + H[5]) / d;
      const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
      if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) { out[y * S + x] = 255; continue; }
      const p = y0 * w + x0;
      out[y * S + x] = g[p] * (1 - fx) * (1 - fy) + g[p + 1] * fx * (1 - fy) + g[p + w] * (1 - fx) * fy + g[p + w + 1] * fx * fy;
    }
    return out;
  }

  /* ---------- 4. find the digit in each square ---------- */
  function findDigits(g) {
    const b = adaptive(g, S, S, 12, 12), cells = [];
    for (let r = 0; r < 9; r++) for (let cc = 0; cc < 9; cc++) {
      const m = Math.round(W * 0.12), cw = W - 2 * m, sub = new Uint8Array(cw * cw);
      for (let y = 0; y < cw; y++) for (let x = 0; x < cw; x++) sub[y * cw + x] = b[(r * W + m + y) * S + cc * W + m + x];
      const { lab, comps } = components(sub, cw, cw);
      let best = null;
      for (const cp of comps) {
        const bw = cp.x1 - cp.x0 + 1, bh = cp.y1 - cp.y0 + 1, cx = (cp.x0 + cp.x1) / 2, cy = (cp.y0 + cp.y1) / 2;
        if (bh < cw * 0.38 || bh > cw * 0.98 || bw > cw * 0.9 || cp.n < 18) continue;          // too small, or a grid line
        if (Math.abs(cx - cw / 2) > cw * 0.28 || Math.abs(cy - cw / 2) > cw * 0.28) continue; // not centred
        if (!best || cp.n > best.n) best = cp;
      }
      if (!best) { cells.push(null); continue; }
      // Draw the digit dark on white, centred, at a size Tesseract reads well. Use the grey picture,
      // not the black-and-white one, so the holes in 6, 8 and 9 stay open in blurry photos.
      const bw = best.x1 - best.x0 + 1, bh = best.y1 - best.y0 + 1, out = document.createElement('canvas');
      out.width = out.height = 72;
      const o = out.getContext('2d'), img = o.createImageData(72, 72), sc = 44 / bh, ox = (72 - bw * sc) / 2, oy = (72 - bh * sc) / 2;
      const gx0 = cc * W + m, gy0 = r * W + m;
      let lo = 255, hi = 0;
      for (let y = best.y0; y <= best.y1; y++) for (let x = best.x0; x <= best.x1; x++) { const v = g[(gy0 + y) * S + gx0 + x]; if (v < lo) lo = v; if (v > hi) hi = v; }
      const span = Math.max(30, hi - lo);
      for (let y = 0; y < 72; y++) for (let x = 0; x < 72; x++) {
        const fx = (x - ox) / sc + best.x0, fy = (y - oy) / sc + best.y0, p = (y * 72 + x) * 4;
        let v = 255;
        if (fx >= best.x0 - 1 && fy >= best.y0 - 1 && fx <= best.x1 + 1 && fy <= best.y1 + 1) {
          const sx = Math.round(fx), sy = Math.round(fy);
          v = Math.max(0, Math.min(255, (g[(gy0 + sy) * S + gx0 + sx] - lo) / span * 255));
          v = v < 200 ? v * 0.6 : 255;   // whiten the paper, keep the strokes
        }
        img.data[p] = img.data[p + 1] = img.data[p + 2] = v; img.data[p + 3] = 255;
      }
      o.putImageData(img, 0, 0);
      // The same digit from the black-and-white picture: sharper edges, better for some typefaces.
      const out2 = document.createElement('canvas'); out2.width = out2.height = 72;
      const o2 = out2.getContext('2d'), im2 = o2.createImageData(72, 72);
      for (let y = 0; y < 72; y++) for (let x = 0; x < 72; x++) {
        const sx = Math.floor((x - ox) / sc) + best.x0, sy = Math.floor((y - oy) / sc) + best.y0, p = (y * 72 + x) * 4;
        const ink = sx >= best.x0 && sy >= best.y0 && sx <= best.x1 && sy <= best.y1 && lab[sy * cw + sx] === best.id;
        im2.data[p] = im2.data[p + 1] = im2.data[p + 2] = ink ? 0 : 255; im2.data[p + 3] = 255;
      }
      o2.putImageData(im2, 0, 0);
      cells.push({ canvas: out, canvas2: out2, aspect: bw / bh });
    }
    return cells;
  }

  /* ---------- 5. read them ---------- */
  // A small picture of a digit as numbers, for comparing one digit with another.
  function features(canvas) {
    const t = document.createElement('canvas'); t.width = t.height = 20;
    const x = t.getContext('2d'); x.drawImage(canvas, 0, 0, 20, 20);
    const d = x.getImageData(0, 0, 20, 20).data, f = new Float32Array(400);
    let m = 0; for (let i = 0; i < 400; i++) { f[i] = 1 - d[i * 4] / 255; m += f[i]; }
    m /= 400; let n = 0; for (let i = 0; i < 400; i++) { f[i] -= m; n += f[i] * f[i]; }
    n = Math.sqrt(n) || 1; for (let i = 0; i < 400; i++) f[i] /= n;
    return f;
  }
  async function readCells(cells, progress) {
    const w = await getWorker(), digits = new Array(81).fill(0), conf = new Array(81).fill(0), unsure = new Set();
    const todo = cells.map((c, i) => (c ? i : -1)).filter(i => i >= 0);
    const ask1 = async (canvas, psm) => {
      if (psm) await w.setParameters({ tessedit_pageseg_mode: psm });
      const { data } = await w.recognize(canvas);
      if (psm) await w.setParameters({ tessedit_pageseg_mode: '10' });
      const t = (data.text || '').replace(/[^1-9]/g, '');
      return { d: t.length === 1 ? +t : 0, c: data.confidence };
    };
    // Read both pictures of the digit and keep the more confident answer.
    const ask = async (cell, psm) => {
      const a = await ask1(cell.canvas, psm), b = await ask1(cell.canvas2, psm);
      if (a.d && b.d && a.d === b.d) return { d: a.d, c: Math.max(a.c, b.c) + 5 };
      if (!a.d) return b; if (!b.d) return a;
      const r = a.c >= b.c ? a : b; return { d: r.d, c: Math.min(r.c, 60) };   // they disagree: keep it, but doubt it
    };
    for (let k = 0; k < todo.length; k++) {
      const i = todo[k], cell = cells[i];
      progress && progress(k + 1, todo.length);
      let r = await ask(cell);
      if (!r.d) r = await ask(cell, '8');            // second try, reading it as a word
      if (cell.aspect < 0.36 && r.d !== 1 && r.c < 80) r = { d: 1, c: 60 };   // a thin upright stroke is a 1
      digits[i] = r.d; conf[i] = r.c;
    }
    // Digits in one puzzle share a typeface: compare doubtful squares with the clear ones.
    const feats = {}, sure = [];
    for (const i of todo) { feats[i] = features(cells[i].canvas); if (digits[i] && conf[i] >= 70) sure.push(i); }
    for (const i of todo) {
      if (digits[i] && conf[i] >= 70) continue;
      let best = -1, bs = -2;
      for (const j of sure) { let s = 0; const a = feats[i], b = feats[j]; for (let q = 0; q < 400; q++) s += a[q] * b[q]; if (s > bs) { bs = s; best = j; } }
      // A mark the reader found no digit in is often a smudge or pencil note: only call it a digit when it
      // looks very much like a clear one, so the scan doesn't invent clues in empty squares.
      if (best >= 0 && (digits[i] ? bs > 0.6 && (conf[i] < 45 || bs > 0.85) : bs > 0.8)) digits[i] = digits[best];
      unsure.add(i);
    }
    // A clear read that looks just like a different digit elsewhere gets flagged for a check.
    for (const i of sure) {
      let best = -1, bs = -2;
      for (const j of sure) { if (j === i) continue; let s = 0; const a = feats[i], b = feats[j]; for (let q = 0; q < 400; q++) s += a[q] * b[q]; if (s > bs) { bs = s; best = j; } }
      if (best >= 0 && bs > 0.8 && digits[best] !== digits[i]) unsure.add(i);
    }
    return { digits, unsure: [...unsure].sort((a, b) => a - b) };
  }

  /* ---------- the whole scan ---------- */
  function overlayMsg(text) {
    let el = document.getElementById('tpScanBusy');
    if (!text) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'tpScanBusy';
      el.style.cssText = 'position:fixed;inset:0;z-index:310;display:grid;place-items:center;background:rgba(5,20,25,.45);font-family:-apple-system,sans-serif';
      el.innerHTML = '<div style="background:#fff;color:#0d222b;padding:18px 22px;border-radius:14px;font-weight:700;font-size:16px"></div>';
      document.body.appendChild(el);
    }
    el.firstChild.textContent = text;
  }
  async function read(file) {
    const img = await loadImage(file), c = toCanvas(img, 1400);
    const corners = await adjustCorners(c, guessCorners(c));
    if (!corners) return null;
    overlayMsg('Reading your puzzle…');
    try {
      const cells = findDigits(warp(c, corners));
      const fail = m => Object.assign(new Error(m), { userMsg: m });
      if (cells.filter(Boolean).length < 10) throw fail('I found fewer than 10 digits. Line the dots up with the outside corners of the grid and try again.');
      let ready = false; try { ready = localStorage.getItem('tp.scanReady') === '1'; } catch (e) {}
      if (!workerP && !ready && !navigator.onLine) throw fail('The photo reader downloads the first time you scan. Connect to the internet once, then scanning works offline too.');
      return await readCells(cells, (k, n) => overlayMsg('Reading digit ' + k + ' of ' + n + '…'));
    } finally { overlayMsg(null); }
  }
  window.TPScan = { read, _guessCorners: guessCorners, _warp: warp, _findDigits: findDigits, _readCells: readCells, _toCanvas: toCanvas, _loadImage: loadImage };
})();
