/* Tidepool Sudoku: read a sudoku from a photo on the device itself, with no internet and nothing to download.
   Steps: find the grid's corners -> the player checks them -> straighten the grid ->
   a small neural network reads each square (1-9 or empty) -> the solver double-checks the result.
   The network's weights are in digit-net.json (made by tools/scan, inlined by the build). */
(function () {
  'use strict';
  const NET = /*__NET__*/null;
  const E = ENGINE();
  const N = 28, K = 3, W = N * K, S = W * 9;   // the network sees 28 px per square, averaged down from 84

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

  /* ---------- 1. find the grid's corners ---------- */
  // How much a shape looks like a 9x9 grid once straightened: ink on the ten lines each way, little ink between them.
  function gridScore(b, w, h, q) {
    const H = homography(q, 9);
    const at = (x, y) => {
      const d = H[6] * x + H[7] * y + 1, u = Math.round((H[0] * x + H[1] * y + H[2]) / d), v = Math.round((H[3] * x + H[4] * y + H[5]) / d);
      return u >= 0 && v >= 0 && u < w && v < h ? b[v * w + u] : 0;
    };
    let worst = 1, sum = 0, gap = 0, n = 0;
    for (let l = 0; l <= 9; l++) for (let dir = 0; dir < 2; dir++) {
      let hit = 0;
      for (let t = 0; t < 72; t++) {
        const p = (t + 0.5) / 8; let on = 0;
        for (let o = -0.09; o <= 0.091 && !on; o += 0.03) on = dir ? at(p, l + o) : at(l + o, p);
        // A line is thin: ink on both sides as well means a dark area, not a line.
        if (on && (dir ? at(p, l - 0.14) && at(p, l + 0.14) : at(l - 0.14, p) && at(l + 0.14, p))) on = 0;
        hit += on;
      }
      hit /= 72; sum += hit; if (hit < worst) worst = hit;
    }
    // just inside the lines, near the corners of each square, there should be paper
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) for (const [x, y] of [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) { gap += at(c + x, r + y); n++; }
    return sum / 20 + 0.5 * worst - 0.3 * gap / n;
  }
  // The grid's frame can be joined to something else, like a title bar. Look inside the shape for the
  // ten evenly spaced lines each way, and return the corners of just that part.
  function innerGrid(b, w, h, q, rowsFirst) {
    const M = 270, H = homography(q, M), t = new Uint8Array(M * M);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      const d = H[6] * x + H[7] * y + 1, u = Math.round((H[0] * x + H[1] * y + H[2]) / d), v = Math.round((H[3] * x + H[4] * y + H[5]) / d);
      t[y * M + x] = u >= 0 && v >= 0 && u < w && v < h ? b[v * w + u] : 0;
    }
    // How line-like each row (or column) is, counting only the stretch from lo to hi.
    const fit = (at, lo, hi) => {
      const prof = new Float32Array(M);
      for (let a = 0; a < M; a++) { let n = 0; for (let k = lo; k <= hi; k++) if (at(a, k) && !(at(Math.max(0, a - 5), k) && at(Math.min(M - 1, a + 5), k))) n++; prof[a] = n / (hi - lo + 1); }
      const near = new Float32Array(M);
      for (let a = 0; a < M; a++) near[a] = Math.max(prof[a], prof[Math.max(0, a - 1)], prof[Math.min(M - 1, a + 1)]);
      let best = [-1, 0, M - 1];
      for (let len = Math.round(M * 0.45); len <= M - 1; len++) for (let a = 0; a + len <= M - 1; a++) {
        let sum = 0, min = 1; for (let l = 0; l <= 9; l++) { const v = near[Math.round(a + len * l / 9)]; sum += v; if (v < min) min = v; }
        if (sum / 10 + min > best[0]) best = [sum / 10 + min, a, a + len];
      }
      return best;
    };
    const col = (a, k) => t[k * M + a], row = (a, k) => t[a * M + k];
    let x0 = 0, x1 = M - 1, y0 = 0, y1 = M - 1;
    for (let pass = 0; pass < 3; pass++) {
      if (rowsFirst) [, y0, y1] = fit(row, x0, x1);
      [, x0, x1] = fit(col, y0, y1);
      if (!rowsFirst) [, y0, y1] = fit(row, x0, x1);
    }
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => { const d = H[6] * x + H[7] * y + 1; return [(H[0] * x + H[1] * y + H[2]) / d, (H[3] * x + H[4] * y + H[5]) / d]; });
  }
  // Move one corner at a time, in ever smaller steps, for as long as the lines fit better.
  function nudge(best, w, h) {
    const cell = Math.hypot(best.q[1][0] - best.q[0][0], best.q[1][1] - best.q[0][1]) / 9;
    const slide = () => {   // a title bar can pass for a row: try the whole grid one square over
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const [a, b, c, d] = best.q, mv = (p, along, s) => [p[0] + (along[0]) * s / 9, p[1] + (along[1]) * s / 9];
        const across = [b[0] - a[0], b[1] - a[1]], down = [d[0] - a[0], d[1] - a[1]], down2 = [c[0] - b[0], c[1] - b[1]], across2 = [c[0] - d[0], c[1] - d[1]];
        const q = dy ? [mv(a, down, dy), mv(b, down2, dy), mv(c, down2, dy), mv(d, down, dy)] : [mv(a, across, dx), mv(b, across, dx), mv(c, across2, dx), mv(d, across2, dx)];
        const s = gridScore(best.b, w, h, q);
        if (s > best.score) { best.score = s; best.q = q; }
      }
    };
    slide();
    for (const step of [0.25, 0.12, 0.06, 0.03]) for (let round = 0, moved = true; moved && round < 4; round++) {
      moved = false;
      for (let i = 0; i < 4; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const q = best.q.map(p => p.slice()); q[i][0] += dx * step * cell; q[i][1] += dy * step * cell;
        const s = gridScore(best.b, w, h, q);
        if (s > best.score + 1e-4) { best.score = s; best.q = q; moved = true; }
      }
    }
    slide();
  }
  function findCorners(c) {
    const k = Math.min(1, 900 / Math.max(c.width, c.height)), w = Math.round(c.width * k), h = Math.round(c.height * k);
    const sc = document.createElement('canvas'); sc.width = w; sc.height = h; sc.getContext('2d').drawImage(c, 0, 0, w, h);
    const g = gray(sc), neg = g.map(v => 255 - v);
    let best = null;
    // Dark lines on light paper, light lines on a dark screen; a strict cut-off first, then one that catches faint lines.
    for (const [r, cut] of [[12, 9], [12, 4], [25, 6]]) {
      for (const pic of [g, neg]) {
        const b = adaptive(pic, w, h, r, cut), { lab, comps } = components(b, w, h);
        const cand = comps.filter(cp => { const bw = cp.x1 - cp.x0, bh = cp.y1 - cp.y0; return bw >= w * 0.2 && bh >= h * 0.12 && bw / bh < 2 && bh / bw < 2; })
          .sort((p, q) => q.n - p.n).slice(0, 6);
        for (const cp of cand) {
          let tl = null, tr = null, br = null, bl = null, a = Infinity, bq = -Infinity, cq = -Infinity, dq = Infinity;
          for (let y = cp.y0; y <= cp.y1; y++) for (let x = cp.x0; x <= cp.x1; x++) {
            if (lab[y * w + x] !== cp.id) continue;
            if (x + y < a) { a = x + y; tl = [x, y]; }
            if (x + y > bq) { bq = x + y; br = [x, y]; }
            if (x - y > cq) { cq = x - y; tr = [x, y]; }
            if (x - y < dq) { dq = x - y; bl = [x, y]; }
          }
          let q = [tl, tr, br, bl];
          const area = Math.abs((br[0] - tl[0]) * (bl[1] - tr[1]) - (bl[0] - tr[0]) * (br[1] - tl[1])) / 2;
          if (area < w * h * 0.03) continue;
          let score = gridScore(b, w, h, q);
          if (score < 1.2) {
            const box = [[cp.x0, cp.y0], [cp.x1, cp.y0], [cp.x1, cp.y1], [cp.x0, cp.y1]];
            for (const [q1, rowsFirst] of [[q, false], [box, false], [box, true]]) { const q2 = innerGrid(b, w, h, q1, rowsFirst), s2 = gridScore(b, w, h, q2); if (s2 > score + 0.1) { q = q2; score = s2; } }
          }
          if (!best || score > best.score) best = { score, q, b };
        }
      }
      if (best && best.score > 1.25) break;
    }
    if (best && best.score < 1.4) nudge(best, w, h);
    if (best && best.score > 0.75) return { corners: best.q.map(([x, y]) => [(x + 0.5) / k, (y + 0.5) / k]), score: best.score };
    return { corners: [[0.08, 0.08], [0.92, 0.08], [0.92, 0.92], [0.08, 0.92]].map(([u, v]) => [u * c.width, v * c.height]), score: 0 };
  }

  /* ---------- 2. the player adjusts the corners ---------- */
  function adjustCorners(c, corners) {
    return new Promise(resolve => {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'position:fixed;inset:0;z-index:300;background:#0b171c;display:flex;flex-direction:column;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top,0px)) 10px calc(12px + env(safe-area-inset-bottom,0px));box-sizing:border-box;font-family:-apple-system,sans-serif;color:#fff';
      wrap.innerHTML = '<div style="font-size:15px;text-align:center;line-height:1.35;max-width:440px">The four dots should sit on the outside corners of the sudoku grid. If one is off, touch near it and slide your finger.</div>' +
        '<div style="flex:1;min-height:0;width:100%;display:grid;place-items:center;touch-action:none;-webkit-user-select:none;user-select:none"><canvas style="touch-action:none;border-radius:6px"></canvas></div>' +
        '<div style="display:flex;gap:10px;width:100%;max-width:440px"><button data-a="no" style="flex:1;padding:13px;border-radius:12px;border:1px solid #2a434b;background:#152a32;color:#fff;font-size:16px;font-weight:700">Cancel</button>' +
        '<button data-a="go" style="flex:2;padding:13px;border-radius:12px;border:0;background:#4cc3d0;color:#04262c;font-size:16px;font-weight:700">Read puzzle</button></div>';
      document.body.appendChild(wrap);
      window.scrollTo(0, 0);   // the camera can leave the page shifted
      const cv = wrap.querySelector('canvas'), box = cv.parentNode, ctx = cv.getContext('2d');
      const area = box.getBoundingClientRect(), k = Math.min((area.width - 40) / c.width, area.height / c.height), dpr = window.devicePixelRatio || 1;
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
      // Touch anywhere on the picture area: the nearest dot moves along with the finger. It doesn't have to start on the dot,
      // because the finger hides it, and an iPhone can report touches a little off after the camera closes.
      const start = (x, y) => {
        const r = cv.getBoundingClientRect(), tx = x - r.left, ty = y - r.top; let bd = Infinity;
        pts.forEach(([px, py], i) => { const d = (px - tx) ** 2 + (py - ty) ** 2; if (d < bd) { bd = d; drag = i; } });
        grab = [pts[drag][0] - x, pts[drag][1] - y]; draw();
      };
      const move = (x, y) => { if (drag < 0) return; pts[drag] = [Math.max(0, Math.min(cw, x + grab[0])), Math.max(0, Math.min(ch, y + grab[1]))]; draw(); };
      const up = () => { drag = -1; draw(); };
      if ('ontouchstart' in window) {
        const on = (ev, f) => box.addEventListener(ev, e => { e.preventDefault(); f(e.touches[0]); }, { passive: false });
        on('touchstart', t => { if (drag < 0) start(t.clientX, t.clientY); }); on('touchmove', t => move(t.clientX, t.clientY));
        on('touchend', up); on('touchcancel', up);
      }
      box.addEventListener('mousedown', e => { start(e.clientX, e.clientY); e.preventDefault(); });
      const mm = e => move(e.clientX, e.clientY);
      window.addEventListener('mousemove', mm); window.addEventListener('mouseup', up);
      const done = () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', up); };
      wrap.addEventListener('click', e => {
        const a = e.target.dataset && e.target.dataset.a; if (!a) return;
        done();
        if (a !== 'go') { wrap.remove(); resolve(null); return; }
        e.target.textContent = 'Reading…'; wrap.style.pointerEvents = 'none';
        // Let the button repaint before the reading starts. The caller removes this screen when it is done.
        setTimeout(() => resolve({ corners: pts.map(([x, y]) => [x / k, y / k]), close: () => wrap.remove() }), 60);
      });
      draw();
    });
  }

  /* ---------- 3. straighten the grid ---------- */
  // Homography that maps the square (0,0)-(n,n) onto the four corners (tl, tr, br, bl).
  function homography(q, n) {
    const src = [[0, 0], [n, 0], [n, n], [0, n]], A = [], bv = [];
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
    const g = gray(c), w = c.width, h = c.height, H = homography(corners, S), out = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = H[6] * x + H[7] * y + 1, u = (H[0] * x + H[1] * y + H[2]) / d, v = (H[3] * x + H[4] * y + H[5]) / d;
      const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
      if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) { out[y * S + x] = 255; continue; }
      const p = y0 * w + x0;
      out[y * S + x] = g[p] * (1 - fx) * (1 - fy) + g[p + 1] * fx * (1 - fy) + g[p + w] * (1 - fx) * fy + g[p + w + 1] * fx * fy;
    }
    return out;
  }

  /* ---------- 4. read the squares ---------- */
  // Unpack the network: each layer is 8-bit whole numbers with one scale.
  let layers = null;
  function net() {
    if (layers) return layers;
    layers = {};
    for (const name in NET) {
      const { s, d } = NET[name], raw = atob(d), f = new Float32Array(raw.length);
      for (let i = 0; i < raw.length; i++) f[i] = ((raw.charCodeAt(i) << 24) >> 24) * s;
      layers[name] = f;
    }
    return layers;
  }
  // 3x3 convolution (same size), ReLU, then 2x2 max pooling. Pictures are stored row, column, channel.
  function conv(x, n, ci, w, b) {
    const co = b.length, m = n >> 1, out = new Float32Array(m * m * co).fill(0), acc = new Float32Array(co);
    for (let y = 0; y < m * 2; y++) for (let xx = 0; xx < m * 2; xx++) {
      acc.set(b);
      for (let dy = 0; dy < 3; dy++) {
        const py = y + dy - 1; if (py < 0 || py >= n) continue;
        for (let dx = 0; dx < 3; dx++) {
          const px = xx + dx - 1; if (px < 0 || px >= n) continue;
          for (let c = 0; c < ci; c++) {
            const v = x[(py * n + px) * ci + c]; if (v === 0) continue;
            const o = ((dy * 3 + dx) * ci + c) * co;
            for (let k = 0; k < co; k++) acc[k] += v * w[o + k];
          }
        }
      }
      const q = ((y >> 1) * m + (xx >> 1)) * co;
      for (let k = 0; k < co; k++) if (acc[k] > out[q + k]) out[q + k] = acc[k];
    }
    return out;
  }
  function dense(x, w, b, relu) {
    const co = b.length, out = Float32Array.from(b);
    for (let i = 0; i < x.length; i++) { const v = x[i]; if (v === 0) continue; for (let k = 0; k < co; k++) out[k] += v * w[i * co + k]; }
    if (relu) for (let k = 0; k < co; k++) if (out[k] < 0) out[k] = 0;
    return out;
  }
  // Chance of each answer for one square: index 0 is "empty", 1-9 the digits.
  function classify(x) {
    const L = net();
    let y = conv(x, 28, 1, L.c1, L.b1); y = conv(y, 14, 16, L.c2, L.b2); y = conv(y, 7, 32, L.c3, L.b3);
    y = dense(dense(y, L.d1, L.e1, true), L.d2, L.e2, false);
    let m = -Infinity, t = 0; for (const v of y) if (v > m) m = v;
    for (let i = 0; i < 10; i++) t += y[i] = Math.exp(y[i] - m);
    for (let i = 0; i < 10; i++) y[i] /= t;
    return y;
  }
  const FRAME = N + 4;   // each square is cut out with a 2 px rim, so it can be nudged
  function cutCells(g) {
    const small = new Float32Array(81 * N * N), side = 9 * N;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      let s = 0; for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) s += g[(y * K + j) * S + x * K + i];
      small[y * side + x] = s / (K * K);
    }
    // Light digits on a dark screen? Then flip the picture, so digits are always the dark part.
    let dark = 0, light = 0;
    const mid = (r, c) => { const a = []; for (let y = 5; y < 23; y++) for (let x = 5; x < 23; x++) a.push(small[(r * N + y) * side + c * N + x]); return a.sort((p, q) => p - q); };
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) { const m = mid(r, c); dark += m[162] - m[9]; light += m[314] - m[162]; }
    if (light > dark) for (let i = 0; i < small.length; i++) small[i] = 255 - small[i];
    const cells = [];
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
      const px = new Float32Array(FRAME * FRAME), all = [];
      for (let y = 0; y < FRAME; y++) for (let x = 0; x < FRAME; x++) {
        const sy = Math.max(0, Math.min(side - 1, r * N + y - 2)), sx = Math.max(0, Math.min(side - 1, c * N + x - 2));
        px[y * FRAME + x] = small[sy * side + sx];
      }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) all.push(small[(r * N + y) * side + c * N + x]);
      all.sort((p, q) => p - q);
      const paper = all[548];
      cells.push({ px, paper, con: paper - mid(r, c)[9] });
    }
    // A square with only faint marks must not be boosted until they look like ink: compare it with the whole grid.
    const usual = cells.map(c => c.con).sort((p, q) => p - q)[73];
    for (const c of cells) c.con = Math.max(c.con, 0.45 * usual, 8);
    return cells;
  }
  function readCell(cell) {
    const view = (dx, dy) => {
      const x = new Float32Array(N * N);
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) x[r * N + c] = Math.max(-0.3, Math.min(1.2, (cell.paper - cell.px[(r + 2 + dy) * FRAME + c + 2 + dx]) / cell.con));
      return classify(x);
    };
    const p = view(0, 0);
    if (Math.max(...p) > 0.985) return p;
    // Not certain: look again from four slightly different positions and average.
    for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) { const q = view(dx, dy); for (let i = 0; i < 10; i++) p[i] += q[i]; }
    for (let i = 0; i < 10; i++) p[i] /= 5;
    return p;
  }

  /* ---------- 5. double-check with the solver ---------- */
  const best2 = p => { let a = 0, b = -1; for (let i = 1; i < 10; i++) { if (p[i] > p[a]) { b = a; a = i; } else if (b < 0 || p[i] > p[b]) b = i; } return [a, b]; };
  function clash(v) {
    for (let i = 0; i < 81; i++) if (v[i]) for (let j = i + 1; j < 81; j++) {
      if (v[i] === v[j] && (((i / 9) | 0) === ((j / 9) | 0) || i % 9 === j % 9 || (((i / 27) | 0) === ((j / 27) | 0) && (((i % 9) / 3) | 0) === (((j % 9) / 3) | 0)))) return true;
    }
    return false;
  }
  const good = v => !clash(v) && E.solve(v, 2).count === 1;
  // A real puzzle has exactly one solution. If this one doesn't, try the second guess in the squares that were hardest to read.
  function decide(probs) {
    const digits = [], unsure = new Set(), swaps = [];
    probs.forEach((p, i) => {
      const [a, b] = best2(p); digits.push(a);
      if (p[a] < 0.9) unsure.add(i);
      if (p[b] > 0.004) swaps.push({ i, d: b, cost: Math.log(p[a] / p[b]) });
    });
    let fixed = [];
    if (digits.filter(Boolean).length >= 17 && !good(digits)) {
      swaps.sort((p, q) => p.cost - q.cost); swaps.length = Math.min(swaps.length, 14);
      const tries = swaps.map(s => [s]);
      for (let a = 0; a < swaps.length; a++) for (let b = a + 1; b < swaps.length; b++) tries.push([swaps[a], swaps[b]]);
      const cost = t => t.reduce((s, q) => s + q.cost, 0);
      tries.sort((p, q) => cost(p) - cost(q));
      for (const t of tries) {
        if (cost(t) > 7) break;
        const v = digits.slice(); for (const s of t) v[s.i] = s.d;
        if (good(v)) { for (const s of t) { digits[s.i] = s.d; unsure.add(s.i); } fixed = t.map(s => s.i); break; }
      }
      // Still not right, and nothing to swap: point out every square that wasn't crystal clear.
      if (!fixed.length) for (const s of swaps) unsure.add(s.i);
    }
    return { digits, unsure: [...unsure].sort((a, b) => a - b), fixed };
  }
  function readGrid(g) { return decide(cutCells(g).map(readCell)); }

  /* ---------- where the picture comes from ---------- */
  const BTN = 'padding:14px;border-radius:12px;font-size:16px;font-weight:700;border:1px solid #2a434b;background:#152a32;color:#fff;';
  const GO = BTN + 'border:0;background:#4cc3d0;color:#04262c;';
  function screenDiv(html) {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:300;background:#0b171c;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;box-sizing:border-box;padding:calc(12px + env(safe-area-inset-top,0px)) 14px calc(14px + env(safe-area-inset-bottom,0px));font-family:-apple-system,sans-serif';
    d.innerHTML = html; document.body.appendChild(d); return d;
  }
  // The game's own camera. Going out to the iPhone's camera and back can leave a Home Screen app not responding to touches.
  // Gives a canvas, or null if the player cancels.
  const hasCamera = () => window.top === window && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  async function camera() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 2560 }, height: { ideal: 1920 } } });
    const stop = () => stream.getTracks().forEach(t => t.stop());
    const d = screenDiv('<div style="font-size:15px;text-align:center">Fit the whole grid in the picture, flat and in focus.</div>' +
      '<video playsinline muted autoplay style="flex:1;min-height:0;width:100%;object-fit:contain;border-radius:6px"></video>' +
      '<div style="display:flex;gap:10px;width:100%;max-width:440px"><button data-a="no" style="flex:1;' + BTN + '">Cancel</button><button data-a="snap" style="flex:2;' + GO + '">Take photo</button></div>');
    const v = d.querySelector('video');
    v.srcObject = stream; v.play().catch(() => {});
    return new Promise(resolve => {
      const end = r => { document.removeEventListener('visibilitychange', hid); stop(); v.srcObject = null; d.remove(); resolve(r); };
      const hid = () => { if (document.hidden) end(null); };   // never keep the camera on in the background
      document.addEventListener('visibilitychange', hid);
      d.addEventListener('click', e => {
        const a = e.target.dataset && e.target.dataset.a;
        if (a === 'no') end(null);
        if (a !== 'snap' || !v.videoWidth) return;
        const c = document.createElement('canvas'), k = Math.min(1, 2000 / Math.max(v.videoWidth, v.videoHeight));
        c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        end(c);
      });
    });
  }
  // Ask: camera or picture? pickFile must run inside the tap, or Safari won't open the picker.
  function choose(onCanvas, pickFile) {
    if (!hasCamera()) { pickFile(); return; }
    const d = screenDiv('<div data-t style="font-size:18px;font-weight:700;text-align:center;max-width:340px;line-height:1.35">Scan a puzzle</div>' +
      '<button data-a="cam" style="width:100%;max-width:340px;' + GO + '">Take a photo</button><button data-a="pic" style="width:100%;max-width:340px;' + BTN + '">Choose a picture</button><button data-a="no" style="width:100%;max-width:340px;' + BTN + '">Cancel</button>');
    d.addEventListener('click', async e => {
      const a = e.target.dataset && e.target.dataset.a;
      if (a === 'no') d.remove();
      if (a === 'pic') { d.remove(); pickFile(); }
      if (a === 'cam') {
        e.target.disabled = true;
        try { const c = await camera(); d.remove(); if (c) onCanvas(c); } catch (err) {
          e.target.disabled = false;
          d.querySelector('[data-t]').textContent = err && err.name === 'NotAllowedError' ? 'The camera isn\'t allowed for this game. Take the picture with your Camera app, then tap Choose a picture.' : 'The camera didn\'t start. Take the picture with your Camera app, then tap Choose a picture.';
        }
      }
    });
  }
  // After the photo picker closes, wait until the page is really back before drawing the next screen.
  async function settle() {
    for (let i = 0; i < 20 && (document.hidden || !document.hasFocus()); i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    window.scrollTo(0, 0);
  }

  /* ---------- the whole scan ---------- */
  // src is a picture file, or a canvas from the game's own camera.
  async function read(src) {
    let c = src;
    if (!(src instanceof HTMLCanvasElement)) { await settle(); c = toCanvas(await loadImage(src), 2000); }
    const picked = await adjustCorners(c, findCorners(c).corners);
    if (!picked) return null;
    let r; try { r = readGrid(warp(c, picked.corners)); } finally { picked.close(); }
    if (r.digits.filter(Boolean).length < 10) {
      const m = 'I found fewer than 10 digits. Line the dots up with the outside corners of the grid and try again.';
      throw Object.assign(new Error(m), { userMsg: m });
    }
    return r;
  }
  window.TPScan = { read, choose, _findCorners: findCorners, _warp: warp, _readGrid: readGrid, _toCanvas: toCanvas, _loadImage: loadImage, _cutCells: cutCells, _readCell: readCell };
})();
