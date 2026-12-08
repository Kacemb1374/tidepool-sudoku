function ENGINE() {
  'use strict';
  const UNITS = [], UNIT_OF = [], PEERS = [];
  for (let r = 0; r < 9; r++) { const u = []; for (let c = 0; c < 9; c++) u.push(r * 9 + c); UNITS.push(u); }
  for (let c = 0; c < 9; c++) { const u = []; for (let r = 0; r < 9; r++) u.push(r * 9 + c); UNITS.push(u); }
  for (let b = 0; b < 9; b++) {
    const u = [], r0 = Math.floor(b / 3) * 3, c0 = (b % 3) * 3;
    for (let k = 0; k < 9; k++) u.push((r0 + Math.floor(k / 3)) * 9 + c0 + (k % 3));
    UNITS.push(u);
  }
  const ROWOF = [], COLOF = [], BOXOF = [];
  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9), c = i % 9, b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    ROWOF.push(r); COLOF.push(c); BOXOF.push(b);
    UNIT_OF.push([r, 9 + c, 18 + b]);
  }
  for (let i = 0; i < 81; i++) {
    const s = new Set();
    for (const u of UNIT_OF[i]) for (const j of UNITS[u]) if (j !== i) s.add(j);
    PEERS.push([...s]);
  }
  const SEES = PEERS.map(p => { const a = new Uint8Array(81); p.forEach(j => (a[j] = 1)); return a; });
  const BIT = d => 1 << (d - 1);
  const POP = new Uint8Array(512);
  for (let m = 1; m < 512; m++) POP[m] = POP[m >> 1] + (m & 1);
  const DIGS = [];
  for (let m = 0; m < 512; m++) { const a = []; for (let d = 1; d <= 9; d++) if (m & BIT(d)) a.push(d); DIGS.push(a); }

  function rngFrom(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) { let h = 2166136261; for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619); } return h >>> 0; }
  function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  // Backtracking solver. Returns {count, solution}; stops at `limit` solutions.
  function solve(grid, limit, rng) {
    limit = limit || 2;
    const g = grid.slice();
    const rm = new Int32Array(9), cm = new Int32Array(9), bm = new Int32Array(9);
    for (let i = 0; i < 81; i++) {
      const d = g[i];
      if (d) {
        const b = BIT(d), r = ROWOF[i], c = COLOF[i], x = BOXOF[i];
        if ((rm[r] | cm[c] | bm[x]) & b) return { count: 0, solution: null };
        rm[r] |= b; cm[c] |= b; bm[x] |= b;
      }
    }
    let count = 0, first = null, nodes = 0;
    function rec() {
      if (++nodes > 2000000) return true;
      let best = -1, bestM = 0, bestP = 10;
      for (let i = 0; i < 81; i++) {
        if (g[i]) continue;
        const m = ~(rm[ROWOF[i]] | cm[COLOF[i]] | bm[BOXOF[i]]) & 511;
        const p = POP[m];
        if (p < bestP) { bestP = p; best = i; bestM = m; if (p <= 1) break; }
      }
      if (best < 0) { count++; if (!first) first = g.slice(); return count >= limit; }
      if (bestP === 0) return false;
      let ds = DIGS[bestM];
      if (rng) ds = shuffle(ds.slice(), rng);
      const r = ROWOF[best], c = COLOF[best], x = BOXOF[best];
      for (const d of ds) {
        const b = BIT(d);
        g[best] = d; rm[r] |= b; cm[c] |= b; bm[x] |= b;
        if (rec()) return true;
        rm[r] &= ~b; cm[c] &= ~b; bm[x] &= ~b;
      }
      g[best] = 0;
      return false;
    }
    rec();
    return { count, solution: first };
  }

  function cands(v) {
    const c = new Array(81).fill(0);
    for (let i = 0; i < 81; i++) {
      if (v[i]) continue;
      let m = 511;
      for (const j of PEERS[i]) if (v[j]) m &= ~BIT(v[j]);
      c[i] = m;
    }
    return c;
  }

  // ---------- naming helpers ----------
  const unitName = u => (u < 9 ? 'row ' + (u + 1) : u < 18 ? 'column ' + (u - 8) : 'block ' + (u - 17));
  const cellName = i => 'R' + (ROWOF[i] + 1) + 'C' + (COLOF[i] + 1);
  const listAnd = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const an = d => (d === 8 ? 'an ' : 'a ') + d;
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  function elimText(elim) {
    const byDigit = {};
    for (const [i, d] of elim) (byDigit[d] = byDigit[d] || []).push(cellName(i));
    return Object.keys(byDigit).map(d => 'remove ' + d + ' from ' + listAnd(byDigit[d])).join('; ');
  }
  function combos(arr, n, start, acc, out) {
    start = start || 0; acc = acc || []; out = out || [];
    if (acc.length === n) { out.push(acc.slice()); return out; }
    for (let k = start; k < arr.length; k++) { acc.push(arr[k]); combos(arr, n, k + 1, acc, out); acc.pop(); }
    return out;
  }
  function witnesses(v, unitCells, d) {
    const w = new Set();
    for (const i of unitCells) if (!v[i]) for (const j of PEERS[i]) if (v[j] === d && !unitCells.includes(j)) w.add(j);
    return [...w];
  }

  // ---------- techniques ----------
  function fullHouse(v) {
    for (let u = 0; u < 27; u++) {
      const empt = UNITS[u].filter(i => !v[i]);
      if (empt.length !== 1) continue;
      let m = 511; for (const j of UNITS[u]) if (v[j]) m &= ~BIT(v[j]);
      if (POP[m] !== 1) continue;
      const i = empt[0], d = DIGS[m][0];
      return {
        id: 'fullHouse', name: 'Full House', tier: 1, place: [i, d], unit: u, cells: [i], digits: [d],
        q: 'Only one cell is empty in ' + unitName(u) + '. Which digit is missing?',
        more: cap(unitName(u)) + ' already has eight digits. The empty cell takes the one that is left.',
        ans: 'Place ' + d + ' in ' + cellName(i) + '.'
      };
    }
    return null;
  }
  function hiddenSingle(v, c, from, to, id, name, tier) {
    for (let u = from; u < to; u++) {
      for (let d = 1; d <= 9; d++) {
        let placed = false; const pos = [];
        for (const j of UNITS[u]) { if (v[j] === d) { placed = true; break; } if (!v[j] && (c[j] & BIT(d))) pos.push(j); }
        if (placed || pos.length !== 1) continue;
        const i = pos[0];
        return {
          id, name, tier, place: [i, d], unit: u, cells: [i], digits: [d], witness: witnesses(v, UNITS[u], d),
          q: 'Where in ' + unitName(u) + ' can you put ' + an(d) + '?',
          more: 'Every other empty cell in ' + unitName(u) + ' is ruled out for ' + d + ', because ' + an(d) + ' already sees it from its row, column or block. Only one spot is left.',
          ans: d + ' must go in ' + cellName(i) + '.'
        };
      }
    }
    return null;
  }
  function nakedSingle(v, c) {
    for (let i = 0; i < 81; i++) {
      if (v[i] || POP[c[i]] !== 1) continue;
      const d = DIGS[c[i]][0];
      return {
        id: 'nakedSingle', name: 'Naked Single', tier: 3, place: [i, d], unit: null, cells: [i], digits: [d],
        witness: PEERS[i].filter(j => v[j]),
        q: 'Look at ' + cellName(i) + '. Which digits can still go there?',
        more: 'The row, column and block around ' + cellName(i) + ' already hold every digit but one (or the others have been ruled out).',
        ans: 'Only ' + d + ' fits, so place ' + d + ' in ' + cellName(i) + '.'
      };
    }
    return null;
  }
  function pointing(v, c) {
    for (let b = 18; b < 27; b++) {
      for (let d = 1; d <= 9; d++) {
        const pos = UNITS[b].filter(i => !v[i] && (c[i] & BIT(d)));
        if (pos.length < 2) continue;
        for (const kind of ['row', 'col']) {
          const key = kind === 'row' ? ROWOF : COLOF;
          if (!pos.every(i => key[i] === key[pos[0]])) continue;
          const line = kind === 'row' ? key[pos[0]] : 9 + key[pos[0]];
          const elim = UNITS[line].filter(i => !v[i] && BOXOF[i] !== b - 18 && (c[i] & BIT(d))).map(i => [i, d]);
          if (!elim.length) continue;
          return {
            id: 'pointing', name: 'Pointing', tier: 4, elim, unit: b, cells: pos, digits: [d], line,
            q: 'In ' + unitName(b) + ', every place for ' + d + ' lies in one ' + (kind === 'row' ? 'row' : 'column') + '. What does that rule out?',
            more: 'The ' + d + ' for ' + unitName(b) + ' must be in ' + unitName(line) + '. That means no other cell in ' + unitName(line) + ' can be ' + d + '.',
            ans: cap(elimText(elim)) + '.'
          };
        }
      }
    }
    return null;
  }
  function claiming(v, c) {
    for (let u = 0; u < 18; u++) {
      for (let d = 1; d <= 9; d++) {
        const pos = UNITS[u].filter(i => !v[i] && (c[i] & BIT(d)));
        if (pos.length < 2 || !pos.every(i => BOXOF[i] === BOXOF[pos[0]])) continue;
        const b = 18 + BOXOF[pos[0]];
        const elim = UNITS[b].filter(i => !v[i] && !UNITS[u].includes(i) && (c[i] & BIT(d))).map(i => [i, d]);
        if (!elim.length) continue;
        return {
          id: 'claiming', name: 'Box/Line Reduction', tier: 4, elim, unit: u, cells: pos, digits: [d], line: b,
          q: 'In ' + unitName(u) + ', every place for ' + d + ' is inside one block. What does that rule out?',
          more: 'The ' + d + ' for ' + unitName(u) + ' must be in ' + unitName(b) + '. So the rest of ' + unitName(b) + ' cannot hold ' + d + '.',
          ans: cap(elimText(elim)) + '.'
        };
      }
    }
    return null;
  }
  const SUBSET_NAMES = { 2: 'Pair', 3: 'Triple', 4: 'Quad' };
  const SUBSET_TIER = { 2: 5, 3: 6, 4: 8 };
  function nakedSubset(v, c, n) {
    for (let u = 0; u < 27; u++) {
      const empt = UNITS[u].filter(i => !v[i]);
      const small = empt.filter(i => POP[c[i]] >= 2 && POP[c[i]] <= n);
      if (small.length < n || empt.length <= n) continue;
      for (const combo of combos(small, n)) {
        let m = 0; for (const i of combo) m |= c[i];
        if (POP[m] !== n) continue;
        const elim = [];
        for (const i of empt) if (!combo.includes(i)) for (const d of DIGS[c[i] & m]) elim.push([i, d]);
        if (!elim.length) continue;
        const ds = DIGS[m];
        return {
          id: 'naked' + SUBSET_NAMES[n], name: 'Naked ' + SUBSET_NAMES[n], tier: SUBSET_TIER[n], elim, unit: u, cells: combo, digits: ds,
          q: 'Look for ' + n + ' cells in ' + unitName(u) + ' that share only ' + n + ' candidates between them.',
          more: listAnd(combo.map(cellName)) + ' can only hold ' + listAnd(ds) + '. Those ' + n + ' digits have to fill those ' + n + ' cells, so no other cell in ' + unitName(u) + ' can have them.',
          ans: cap(elimText(elim)) + '.'
        };
      }
    }
    return null;
  }
  function hiddenSubset(v, c, n) {
    for (let u = 0; u < 27; u++) {
      const empt = UNITS[u].filter(i => !v[i]);
      if (empt.length <= n) continue;
      const placed = new Set(UNITS[u].map(i => v[i]).filter(Boolean));
      const ds = [];
      for (let d = 1; d <= 9; d++) {
        if (placed.has(d)) continue;
        const cnt = empt.filter(i => c[i] & BIT(d)).length;
        if (cnt >= 2 && cnt <= n) ds.push(d);
      }
      if (ds.length < n) continue;
      for (const combo of combos(ds, n)) {
        let mask = 0; for (const d of combo) mask |= BIT(d);
        const cells = empt.filter(i => c[i] & mask);
        if (cells.length !== n) continue;
        const elim = [];
        for (const i of cells) for (const d of DIGS[c[i] & ~mask]) elim.push([i, d]);
        if (!elim.length) continue;
        return {
          id: 'hidden' + SUBSET_NAMES[n], name: 'Hidden ' + SUBSET_NAMES[n], tier: SUBSET_TIER[n], elim, unit: u, cells, digits: combo,
          q: 'In ' + unitName(u) + ', find ' + n + ' digits that can only go in the same ' + n + ' cells.',
          more: 'In ' + unitName(u) + ', ' + listAnd(combo) + ' fit only in ' + listAnd(cells.map(cellName)) + '. Those cells must hold exactly those digits, so their other candidates can go.',
          ans: cap(elimText(elim)) + '.'
        };
      }
    }
    return null;
  }
  function fish(v, c, n) {
    const NAME = { 2: 'X-Wing', 3: 'Swordfish', 4: 'Jellyfish' }, TIER = { 2: 7, 3: 8, 4: 8 };
    for (let d = 1; d <= 9; d++) {
      for (const base of [0, 9]) {
        const cover = base === 0 ? 9 : 0;
        const lines = [];
        for (let k = 0; k < 9; k++) {
          const pos = UNITS[base + k].filter(i => !v[i] && (c[i] & BIT(d)));
          if (pos.length >= 2 && pos.length <= n) lines.push({ k, pos });
        }
        if (lines.length < n) continue;
        for (const combo of combos(lines, n)) {
          const coverSet = new Set();
          for (const L of combo) for (const i of L.pos) coverSet.add(base === 0 ? COLOF[i] : ROWOF[i]);
          if (coverSet.size !== n) continue;
          const baseUnits = combo.map(L => base + L.k);
          const coverUnits = [...coverSet].sort((a, b) => a - b).map(k => cover + k);
          const elim = [];
          for (const cu of coverUnits) for (const i of UNITS[cu]) {
            if (v[i] || !(c[i] & BIT(d))) continue;
            if (baseUnits.includes(base === 0 ? ROWOF[i] : 9 + COLOF[i])) continue;
            elim.push([i, d]);
          }
          if (!elim.length) continue;
          const cells = combo.flatMap(L => L.pos);
          const bn = listAnd(baseUnits.map(unitName)), cn = listAnd(coverUnits.map(unitName));
          return {
            id: ({ 2: 'xWing', 3: 'swordfish', 4: 'jellyfish' })[n], name: NAME[n], tier: TIER[n], elim, unit: null, units: baseUnits, cells, digits: [d],
            q: 'Look at where ' + d + ' can go in ' + bn + '.',
            more: 'In ' + bn + ', ' + d + ' can only go in ' + cn + '. Each of those ' + n + ' lines needs its own ' + d + ', and they use up ' + cn + ' between them. So ' + d + ' can be removed from the rest of ' + cn + '.',
            ans: cap(elimText(elim)) + '.'
          };
        }
      }
    }
    return null;
  }
  function xyWing(v, c) {
    for (let p = 0; p < 81; p++) {
      if (v[p] || POP[c[p]] !== 2) continue;
      const [x, y] = DIGS[c[p]];
      const bi = PEERS[p].filter(j => !v[j] && POP[c[j]] === 2 && POP[c[j] & c[p]] === 1);
      for (const a of bi) {
        if (!(c[a] & BIT(x))) continue; // a = {x,z}
        const zm = c[a] & ~BIT(x); if (zm & c[p]) continue;
        const z = DIGS[zm][0];
        for (const b of bi) {
          if (b === a || c[b] !== (BIT(y) | zm)) continue;
          const elim = [];
          for (let i = 0; i < 81; i++) if (i !== p && i !== a && i !== b && !v[i] && (c[i] & zm) && SEES[a][i] && SEES[b][i]) elim.push([i, z]);
          if (!elim.length) continue;
          return {
            id: 'xyWing', name: 'XY-Wing', tier: 7, elim, unit: null, cells: [p, a, b], digits: [x, y, z],
            q: 'Look for three cells with two candidates each, bent around ' + cellName(p) + '.',
            more: cellName(p) + ' is ' + x + ' or ' + y + '. If it is ' + x + ', then ' + cellName(a) + ' is ' + z + '. If it is ' + y + ', then ' + cellName(b) + ' is ' + z + '. Either way one of them is ' + z + ', so a cell that sees both cannot be ' + z + '.',
            ans: cap(elimText(elim)) + '.'
          };
        }
      }
    }
    return null;
  }
  function xyzWing(v, c) {
    for (let p = 0; p < 81; p++) {
      if (v[p] || POP[c[p]] !== 3) continue;
      const bi = PEERS[p].filter(j => !v[j] && POP[c[j]] === 2 && (c[j] & ~c[p]) === 0);
      for (let s = 0; s < bi.length; s++) for (let t = s + 1; t < bi.length; t++) {
        const a = bi[s], b = bi[t];
        if ((c[a] | c[b]) !== c[p] || POP[c[a] & c[b]] !== 1) continue;
        const zm = c[a] & c[b], z = DIGS[zm][0];
        const elim = [];
        for (let i = 0; i < 81; i++) if (i !== p && i !== a && i !== b && !v[i] && (c[i] & zm) && SEES[p][i] && SEES[a][i] && SEES[b][i]) elim.push([i, z]);
        if (!elim.length) continue;
        return {
          id: 'xyzWing', name: 'XYZ-Wing', tier: 8, elim, unit: null, cells: [p, a, b], digits: DIGS[c[p]],
          q: 'Look at ' + cellName(p) + ' and two of its neighbours that share its candidates.',
          more: 'Between ' + cellName(p) + ', ' + cellName(a) + ' and ' + cellName(b) + ', one of them must be ' + z + '. A cell that sees all three cannot be ' + z + '.',
          ans: cap(elimText(elim)) + '.'
        };
      }
    }
    return null;
  }

  // ---------- uniqueness-based and chain techniques ----------
  const listCells = a => listAnd(a.map(cellName));
  function* rectangles(v, c) {
    for (let r1 = 0; r1 < 9; r1++) for (let r2 = r1 + 1; r2 < 9; r2++)
      for (let c1 = 0; c1 < 9; c1++) for (let c2 = c1 + 1; c2 < 9; c2++) {
        const cs = [r1 * 9 + c1, r1 * 9 + c2, r2 * 9 + c1, r2 * 9 + c2];
        if (cs.some(i => v[i])) continue;
        if (new Set(cs.map(i => BOXOF[i])).size !== 2) continue;
        const common = c[cs[0]] & c[cs[1]] & c[cs[2]] & c[cs[3]];
        if (POP[common] < 2) continue;
        const ds = DIGS[common];
        for (let x = 0; x < ds.length; x++) for (let y = x + 1; y < ds.length; y++) yield { cs, a: ds[x], b: ds[y], ab: BIT(ds[x]) | BIT(ds[y]) };
      }
  }
  function sharedUnits(i, j) { return UNIT_OF[i].filter(u => UNIT_OF[j].includes(u)); }
  function urIntro(R) {
    return listCells(R.cs) + ' form a rectangle across two blocks, and all four could be ' + R.a + ' or ' + R.b + '. If every corner ended up as only ' + R.a + ' or ' + R.b + ', the two digits could swap places and the puzzle would have two solutions. A proper sudoku has just one, so that "deadly pattern" can\'t happen.';
  }
  // Every Unique Rectangle on the board (types 1-7). Each step also carries `why`, the type-specific reasoning, for the step-by-step walk-through.
  function urSteps(v, c, all) {
    const out = [];
    const push = st => { out.push(st); return !all; };
    const seesAll = (i, list) => list.every(j => j !== i && SEES[j][i]);
    for (const R of rectangles(v, c)) {
      const { cs, a, b, ab } = R;
      const floor = cs.filter(i => c[i] === ab), roof = cs.filter(i => c[i] !== ab);
      const mk = (type, extra, why, elim, ans) => Object.assign({ unit: null, cells: cs, digits: [a, b], id: 'ur' + type, type,
        name: type === 7 ? 'Hidden Rectangle (UR type 7)' : 'Unique Rectangle (type ' + type + ')', tier: 6, elim, rect: R,
        q: 'Look for a rectangle of four cells in two blocks that all have the candidates ' + a + ' and ' + b + '.',
        more: urIntro(R) + ' ' + why, why, ans: ans || cap(elimText(elim)) + '.' }, extra);
      // type 1: three corners hold only the pair
      if (floor.length === 3) {
        const x = roof[0], elim = [[x, a], [x, b]];
        if (push(mk(1, { focus: x }, 'Three corners have nothing but ' + a + ' and ' + b + '. If the fourth corner, ' + cellName(x) + ', were ' + a + ' or ' + b + ', all four corners would be ' + a + '/' + b + ' and the deadly pattern would be complete. So ' + cellName(x) + ' must be one of its other candidates.', elim,
          'Remove ' + a + ' and ' + b + ' from ' + cellName(x) + '.'))) return out;
        continue;
      }
      // type 5 (and type 2 when the two roof corners share a house): every extra corner has the same single extra digit
      if (roof.length >= 2) {
        const ex = roof.map(i => c[i] & ~ab);
        if (ex.every(m => m === ex[0]) && POP[ex[0]] === 1) {
          const x = DIGS[ex[0]][0], elim = [];
          for (let i = 0; i < 81; i++) if (!v[i] && !cs.includes(i) && (c[i] & ex[0]) && seesAll(i, roof)) elim.push([i, x]);
          const t2 = roof.length === 2 && sharedUnits(roof[0], roof[1]).length;
          if (elim.length && push(mk(t2 ? 2 : 5, { witness: roof },
            listCells(roof) + ' each have one extra candidate, the same one: ' + x + '. ' + (floor.length ? listCells(floor) + (floor.length > 1 ? ' hold' : ' holds') + ' only ' + a + ' and ' + b + '. ' : '') +
            'If none of ' + listCells(roof) + ' were ' + x + ', all four corners would be ' + a + '/' + b + ', the deadly pattern. So at least one of them is ' + x + ', and any cell that sees ' + (roof.length === 2 ? 'both' : 'all of them') + ' can\'t be ' + x + '.', elim))) return out;
        }
      }
      if (floor.length === 2 && sharedUnits(floor[0], floor[1]).length) {
        const [p, q] = roof, ep = c[p] & ~ab, eq = c[q] & ~ab, units = sharedUnits(p, q);
        // type 4: one of the pair digits is locked into the roof within a shared house
        for (const u of units) for (const [d, e] of [[a, b], [b, a]]) {
          const pos = UNITS[u].filter(i => !v[i] && (c[i] & BIT(d)));
          if (pos.length !== 2 || !pos.includes(p) || !pos.includes(q)) continue;
          const elim = [p, q].filter(i => c[i] & BIT(e)).map(i => [i, e]);
          if (!elim.length) continue;
          if (push(mk(4, { unit: u, witness: [p, q] }, cellName(floor[0]) + ' and ' + cellName(floor[1]) + ' hold only ' + a + ' and ' + b + '. In ' + unitName(u) + ', ' + d + ' can only go in ' + cellName(p) + ' or ' + cellName(q) + ', so one of them is ' + d + '. If either of them were ' + e + ', the other would be ' + d + ', and all four corners would be ' + a + '/' + b + ': the deadly pattern. So neither can be ' + e + '.', elim))) return out;
        }
        // type 3: the roof's extra digits act like one cell in a naked subset
        const X = ep | eq;
        if (POP[X] >= 2 && POP[X] <= 4) for (const u of units) {
          const others = UNITS[u].filter(i => !v[i] && i !== p && i !== q);
          let found = false;
          for (let k = POP[X] - 1; k <= 3 && k >= 1 && !found; k++) {
            for (const combo of combos(others.filter(i => POP[c[i]] <= k + 1), k)) {
              let m = X; for (const i of combo) m |= c[i];
              if (POP[m] !== k + 1) continue;
              const elim = [];
              for (const i of others) if (!combo.includes(i)) for (const d of DIGS[c[i] & m]) elim.push([i, d]);
              if (!elim.length) continue;
              found = true;
              if (push(mk(3, { unit: u, cells: cs.concat(combo), witness: [p, q] }, cellName(floor[0]) + ' and ' + cellName(floor[1]) + ' hold only ' + a + ' and ' + b + '. To avoid the deadly pattern, at least one of ' + cellName(p) + ' and ' + cellName(q) + ' must take one of its extra digits (' + listAnd(DIGS[X]) + '). Treat those two corners as one imaginary cell holding ' + listAnd(DIGS[X]) + '. Together with ' + listCells(combo) + ', that makes a naked set on ' + listAnd(DIGS[m]) + ' in ' + unitName(u) + ', so no other cell there can hold those digits.', elim))) return out;
              break;
            }
          }
        }
      }
      // type 6: the two pair-only corners are diagonal, and one digit sits in the rectangle like an X-Wing
      if (floor.length === 2 && !sharedUnits(floor[0], floor[1]).length) {
        const [p, q] = roof;
        for (const [d, e] of [[a, b], [b, a]]) {
          const rows = [ROWOF[cs[0]], ROWOF[cs[3]]], cols = [COLOF[cs[0]], COLOF[cs[3]]];
          const onlyIn = u => UNITS[u].filter(i => !v[i] && (c[i] & BIT(d))).every(i => cs.includes(i));
          const byRows = rows.every(r => onlyIn(r)), byCols = cols.every(k => onlyIn(9 + k));
          if (!byRows && !byCols) continue;
          const elim = [[p, d], [q, d]];
          const lines = byRows ? 'rows ' + (rows[0] + 1) + ' and ' + (rows[1] + 1) : 'columns ' + (cols[0] + 1) + ' and ' + (cols[1] + 1);
          if (push(mk(6, { units: byRows ? rows : cols.map(k => 9 + k), witness: [p, q] }, cellName(floor[0]) + ' and ' + cellName(floor[1]) + ', on one diagonal, hold only ' + a + ' and ' + b + '. In ' + lines + ', ' + d + ' can only go in the rectangle\'s corners, so ' + d + ' sits on one diagonal or the other, like an X-Wing. If it were on the diagonal ' + cellName(p) + ' and ' + cellName(q) + ', the other diagonal would have to be ' + e + ' and ' + e + ', and the rectangle would be the deadly pattern. So ' + d + ' is on the ' + cellName(floor[0]) + '/' + cellName(floor[1]) + ' diagonal.', elim))) return out;
        }
      }
      // type 7, hidden rectangle: one pair-only corner, and strong links on one digit through the opposite corner
      for (const f of floor) {
        const x = cs.find(i => ROWOF[i] !== ROWOF[f] && COLOF[i] !== COLOF[f]);
        const y1 = cs.find(i => i !== x && ROWOF[i] === ROWOF[x]), y2 = cs.find(i => i !== x && COLOF[i] === COLOF[x]);
        for (const [d, e] of [[a, b], [b, a]]) {
          if (!(c[x] & BIT(e))) continue;
          const rowOk = UNITS[ROWOF[x]].filter(i => !v[i] && (c[i] & BIT(d))).length === 2;
          const colOk = UNITS[9 + COLOF[x]].filter(i => !v[i] && (c[i] & BIT(d))).length === 2;
          if (!rowOk || !colOk) continue;
          const elim = [[x, e]];
          if (push(mk(7, { units: [ROWOF[x], 9 + COLOF[x]], focus: x, witness: [y1, y2] }, cellName(f) + ' holds only ' + a + ' and ' + b + '. Look at the opposite corner, ' + cellName(x) + '. In its row, ' + d + ' can only go in ' + cellName(x) + ' or ' + cellName(y1) + '. In its column, ' + d + ' can only go in ' + cellName(x) + ' or ' + cellName(y2) + '. Suppose ' + cellName(x) + ' were ' + e + '. Then ' + cellName(y1) + ' and ' + cellName(y2) + ' would both be ' + d + ', which forces ' + cellName(f) + ' to be ' + e + '. That is the deadly pattern. So ' + cellName(x) + ' can\'t be ' + e + '.', elim))) return out;
        }
      }
    }
    return out;
  }
  function uniqueRect(v, c) { return urSteps(v, c, false)[0] || null; }
  function bugPlusOne(v, c) {
    let t = -1;
    for (let i = 0; i < 81; i++) {
      if (v[i]) continue;
      const n = POP[c[i]];
      if (n === 2) continue;
      if (n === 3 && t < 0) { t = i; continue; }
      return null;
    }
    if (t < 0) return null;
    for (const d of DIGS[c[t]]) {
      if (!UNIT_OF[t].every(u => UNITS[u].filter(i => !v[i] && (c[i] & BIT(d))).length === 3)) continue;
      return { id: 'bug', name: 'BUG+1', tier: 6, place: [t, d], unit: null, cells: [t], digits: [d],
        q: 'Almost every empty cell has exactly two candidates. Find the one that has three.',
        more: 'Every unsolved cell has two candidates except ' + cellName(t) + '. If it had only two as well, the puzzle would have more than one solution (a "bivalue universal grave"). So ' + cellName(t) + ' must be the candidate that would break that pattern: the one that appears three times in its row, column and block.',
        ans: d + ' appears three times in the row, column and block of ' + cellName(t) + ', so place ' + d + ' there.' };
    }
    return null;
  }
  function remotePair(v, c) {
    const groups = {};
    for (let i = 0; i < 81; i++) if (!v[i] && POP[c[i]] === 2) (groups[c[i]] = groups[c[i]] || []).push(i);
    for (const key in groups) {
      const g = groups[key], mask = +key;
      if (g.length < 4) continue;
      const color = {};
      for (const start of g) {
        if (color[start] != null) continue;
        const comp = [start]; color[start] = 0; let ok = true;
        for (let k = 0; k < comp.length; k++) for (const j of g) if (SEES[comp[k]][j]) {
          if (color[j] == null) { color[j] = 1 - color[comp[k]]; comp.push(j); } else if (color[j] === color[comp[k]]) ok = false;
        }
        if (!ok || comp.length < 4) continue;
        const elim = []; let pairSeen = null;
        for (let i = 0; i < 81; i++) {
          if (v[i] || comp.includes(i) || !(c[i] & mask)) continue;
          const s0 = comp.find(j => color[j] === 0 && SEES[i][j]), s1 = comp.find(j => color[j] === 1 && SEES[i][j]);
          if (s0 == null || s1 == null) continue;
          for (const d of DIGS[c[i] & mask]) elim.push([i, d]);
          if (!pairSeen) pairSeen = [s0, s1];
        }
        if (!elim.length) continue;
        const [a, b] = DIGS[mask];
        return { id: 'remotePair', name: 'Remote Pair', tier: 7, elim, unit: null, cells: comp, digits: [a, b],
          q: 'Find a chain of cells that all hold only ' + a + ' and ' + b + ', each one seeing the next.',
          more: listCells(comp) + ' all hold just ' + a + ' and ' + b + ' and link up in a chain, so their values alternate: ' + a + ', ' + b + ', ' + a + ', ' + b + '… ' + cellName(pairSeen[0]) + ' and ' + cellName(pairSeen[1]) + ' sit an odd number of links apart, so one is ' + a + ' and the other is ' + b + '. A cell that sees both can be neither.',
          ans: cap(elimText(elim)) + '.' };
      }
    }
    return null;
  }

  // ---------- finned / sashimi fish ----------
  function finnedFish(v, c, n, out) {
    const NAME = { 2: 'X-Wing', 3: 'Swordfish', 4: 'Jellyfish' }, IDS = { 2: 'XWing', 3: 'Swordfish', 4: 'Jellyfish' };
    for (let d = 1; d <= 9; d++) for (const base of [0, 9]) {
      const isRow = base === 0, crossOf = i => (isRow ? COLOF[i] : ROWOF[i]), lineOf = i => (isRow ? ROWOF[i] : COLOF[i]);
      const lines = [];
      for (let k = 0; k < 9; k++) {
        const pos = UNITS[base + k].filter(i => !v[i] && (c[i] & BIT(d)));
        if (pos.length >= 1 && pos.length <= n + 2) lines.push({ k, pos });
      }
      if (lines.length < n) continue;
      for (const combo of combos(lines, n)) {
        const all = combo.flatMap(L => L.pos), U = [...new Set(all.map(crossOf))];
        if (U.length <= n || U.length > n + 3) continue;
        for (const cover of combos(U, n)) {
          const fins = all.filter(i => !cover.includes(crossOf(i)));
          if (!fins.length || !fins.every(i => BOXOF[i] === BOXOF[fins[0]])) continue;
          const fb = BOXOF[fins[0]], baseKs = combo.map(L => L.k);
          if (combo.some(L => !L.pos.some(i => cover.includes(crossOf(i))))) continue;
          const elim = [];
          for (const i of UNITS[18 + fb]) if (!v[i] && (c[i] & BIT(d)) && cover.includes(crossOf(i)) && !baseKs.includes(lineOf(i))) elim.push([i, d]);
          if (!elim.length) continue;
          const sashimi = combo.some(L => L.pos.filter(i => cover.includes(crossOf(i))).length <= 1);
          const kind = sashimi ? 'Sashimi' : 'Finned';
          const baseUnits = baseKs.map(k => base + k), coverUnits = cover.slice().sort((a, b) => a - b).map(k => (isRow ? 9 : 0) + k);
          const bn = listAnd(baseUnits.map(unitName)), cn = listAnd(coverUnits.map(unitName));
          const st = { id: kind.toLowerCase() + IDS[n], name: kind + ' ' + NAME[n], tier: n === 2 ? 7 : 8, elim, unit: null, units: baseUnits, cells: all.filter(i => !fins.includes(i)), witness: fins, digits: [d],
            fish: { n, fishName: NAME[n], isRow, baseUnits, coverUnits, fins, finBox: 18 + fb, sashimi, d },
            q: 'Look at where ' + d + ' can go in ' + bn + '. It is almost ' + (n === 2 ? 'an' : 'a') + ' ' + NAME[n] + ', with an extra cell or two in one block.',
            more: 'In ' + bn + ', ' + d + ' fits only in ' + cn + ', except for the "fin" at ' + listCells(fins) + '. Either the ' + NAME[n] + ' holds, and ' + d + ' is removed from the rest of ' + cn + ', or a fin cell is ' + d + '. Cells that are in ' + cn + ' and also in ' + unitName(18 + fb) + ' with the fin lose ' + d + ' either way.' + (sashimi ? ' It is called sashimi because one base line has only one cell left without the fin.' : ''),
            ans: cap(elimText(elim)) + '.' };
          if (out) { out.push(st); continue; }
          return st;
        }
      }
    }
    return null;
  }
  function finnedAll(v, c) {
    const out = [], seen = new Set();
    for (const n of [2, 3, 4]) finnedFish(v, c, n, out);
    return out.filter(s => { const k = s.elim.map(e => e.join(':')).sort().join(','); if (seen.has(k)) return false; seen.add(k); return true; });
  }
  // ---------- W-Wing ----------
  function wWing(v, c) {
    const bi = []; for (let i = 0; i < 81; i++) if (!v[i] && POP[c[i]] === 2) bi.push(i);
    for (let s1 = 0; s1 < bi.length; s1++) for (let s2 = s1 + 1; s2 < bi.length; s2++) {
      const A = bi[s1], B = bi[s2];
      if (c[A] !== c[B] || SEES[A][B]) continue;
      const [x, y] = DIGS[c[A]];
      for (const [lx, ly] of [[x, y], [y, x]]) for (let u = 0; u < 27; u++) {
        const pos = UNITS[u].filter(i => !v[i] && (c[i] & BIT(lx)));
        if (pos.length !== 2 || pos.includes(A) || pos.includes(B)) continue;
        const [p, q] = pos;
        let link = null;
        if (SEES[A][p] && SEES[B][q]) link = [p, q]; else if (SEES[A][q] && SEES[B][p]) link = [q, p];
        if (!link) continue;
        const elim = [];
        for (let i = 0; i < 81; i++) if (!v[i] && i !== A && i !== B && (c[i] & BIT(ly)) && SEES[A][i] && SEES[B][i]) elim.push([i, ly]);
        if (!elim.length) continue;
        return { id: 'wWing', name: 'W-Wing', tier: 7, elim, unit: u, cells: [A, B], witness: link, digits: [x, y],
          q: 'Find two cells that both hold only ' + x + ' and ' + y + ', far apart, joined by a strong link on ' + lx + '.',
          more: cellName(A) + ' and ' + cellName(B) + ' both hold only ' + x + '/' + y + '. In ' + unitName(u) + ', ' + lx + ' must be in ' + cellName(link[0]) + ' or ' + cellName(link[1]) + '. If ' + cellName(A) + ' were ' + lx + ', ' + cellName(link[0]) + ' could not be, so ' + cellName(link[1]) + ' would be ' + lx + ', and then ' + cellName(B) + ' could not be ' + lx + '. So at least one of the two cells is ' + ly + ', and any cell that sees both cannot be ' + ly + '.',
          ans: cap(elimText(elim)) + '.' };
      }
    }
    return null;
  }
  // ---------- single-digit coloring and chains ----------
  function strongLinks(v, c, d) {
    const adj = {};
    for (let u = 0; u < 27; u++) {
      const pos = UNITS[u].filter(i => !v[i] && (c[i] & BIT(d)));
      if (pos.length !== 2) continue;
      const [a, b] = pos; (adj[a] = adj[a] || new Set()).add(b); (adj[b] = adj[b] || new Set()).add(a);
    }
    return adj;
  }
  function simpleColoring(v, c) {
    for (let d = 1; d <= 9; d++) {
      const adj = strongLinks(v, c, d), seen = {};
      for (const st in adj) {
        if (seen[st] != null) continue;
        const comp = [+st], col = {}; col[st] = 0; seen[st] = 1;
        for (let k = 0; k < comp.length; k++) for (const j of adj[comp[k]]) if (col[j] == null) { col[j] = 1 - col[comp[k]]; seen[j] = 1; comp.push(j); }
        if (comp.length < 4) continue;
        const A = comp.filter(i => col[i] === 0), B = comp.filter(i => col[i] === 1);
        // wrap: two cells of one colour see each other
        for (const [S, T, name] of [[A, B, 'A'], [B, A, 'B']]) {
          let clash = null;
          for (let x = 0; x < S.length && !clash; x++) for (let y = x + 1; y < S.length; y++) if (SEES[S[x]][S[y]]) { clash = [S[x], S[y]]; break; }
          if (!clash) continue;
          const elim = S.map(i => [i, d]);
          return { id: 'simpleColoring', name: 'Simple Coloring (wrap)', tier: 8, elim, unit: null, cells: T, witness: S, digits: [d],
            q: 'Follow the strong links for ' + d + ' (houses where ' + d + ' fits in only two places) and color the cells in two alternating colors.',
            more: 'Along the chain of strong links for ' + d + ', the cells alternate between two colors, and one color is all ' + d + '. ' + cellName(clash[0]) + ' and ' + cellName(clash[1]) + ' have the same color but see each other, so they can\'t both be ' + d + '. That color is false: ' + listCells(S) + ' lose ' + d + ', and the other color is true.',
            ans: cap(elimText(elim)) + '.' };
        }
        // trap: an outside cell sees both colours
        const elim = [];
        for (let i = 0; i < 81; i++) if (!v[i] && col[i] == null && (c[i] & BIT(d)) && A.some(j => SEES[i][j]) && B.some(j => SEES[i][j])) elim.push([i, d]);
        if (elim.length) return { id: 'simpleColoring', name: 'Simple Coloring (trap)', tier: 8, elim, unit: null, cells: A, witness: B, digits: [d],
          q: 'Follow the strong links for ' + d + ' (houses where ' + d + ' fits in only two places) and color the cells in two alternating colors.',
          more: 'Along the chain of strong links for ' + d + ', the cells alternate between two colors: ' + listCells(A) + ' and ' + listCells(B) + '. One color must be all ' + d + '. A cell that sees a cell of each color is trapped: whichever color is true, it sees ' + an(d) + '.',
          ans: cap(elimText(elim)) + '.' };
      }
    }
    return null;
  }
  function pathTo(par, key) { const out = []; while (key) { out.unshift(+key.split(':')[0]); key = par[key]; } return out; }
  function xChain(v, c) {
    for (let d = 1; d <= 9; d++) {
      const adj = strongLinks(v, c, d), cand = []; for (let i = 0; i < 81; i++) if (!v[i] && (c[i] & BIT(d))) cand.push(i);
      for (const s0 in adj) {
        const s = +s0, par = {}, start = s + ':0', q = [start]; par[start] = null;
        for (let h = 0; h < q.length; h++) {
          const [ci, ph] = q[h].split(':').map(Number), path = pathTo(par, q[h]);
          if (path.length > 10) continue;
          if (ph === 1 && path.length >= 4) {
            const elim = [];
            for (const i of cand) if (!path.includes(i) && SEES[s][i] && SEES[ci][i]) elim.push([i, d]);
            if (elim.length) return { id: 'xChain', name: 'X-Chain', tier: 8, elim, unit: null, cells: path, digits: [d],
              q: 'Look for a chain of cells for ' + d + ' that starts and ends with a strong link.',
              more: 'Starting at ' + cellName(s) + ': ' + path.map(cellName).join(' → ') + '. The links alternate "if this is not ' + d + ', the next one is" (strong) and "if this is ' + d + ', the next is not" (weak). Following it, if ' + cellName(s) + ' is not ' + d + ', then ' + cellName(ci) + ' is. So one of the two ends is ' + d + ', and a cell that sees both ends can\'t be.',
              ans: cap(elimText(elim)) + '.' };
          }
          const next = ph === 0 ? [...(adj[ci] || [])] : cand.filter(j => SEES[ci][j]);
          for (const j of next) { const k = j + ':' + (1 - ph); if (par[k] !== undefined || path.includes(j)) continue; par[k] = q[h]; q.push(k); }
        }
      }
    }
    return null;
  }
  function xyChain(v, c) {
    const bi = []; for (let i = 0; i < 81; i++) if (!v[i] && POP[c[i]] === 2) bi.push(i);
    for (const s of bi) for (const z of DIGS[c[s]]) {
      // state: cell + the digit that cell is forced to if the start is not z
      const other = DIGS[c[s] & ~BIT(z)][0], start = s + ':' + other, par = {}, q = [start]; par[start] = null;
      for (let h = 0; h < q.length; h++) {
        const [ci, val] = q[h].split(':').map(Number), path = pathTo(par, q[h]);
        if (path.length > 9) continue;
        if (val === z && path.length >= 4) {
          const elim = [];
          for (let i = 0; i < 81; i++) if (!v[i] && !path.includes(i) && (c[i] & BIT(z)) && SEES[s][i] && SEES[ci][i]) elim.push([i, z]);
          if (elim.length) return { id: 'xyChain', name: 'XY-Chain', tier: 8, elim, unit: null, cells: path, digits: [z],
            q: 'Find a chain of cells with two candidates each, every cell seeing the next, that starts and ends with ' + z + '.',
            more: 'Chain: ' + path.map(i => cellName(i) + ' (' + DIGS[c[i]].join('/') + ')').join(' → ') + '. If ' + cellName(s) + ' is not ' + z + ', each cell forces the next, and ' + cellName(ci) + ' ends up as ' + z + '. So one end of the chain is always ' + z + ', and any cell that sees both ends can\'t be.',
            ans: cap(elimText(elim)) + '.' };
        }
        for (const j of bi) {
          if (!SEES[ci][j] || !(c[j] & BIT(val)) || path.includes(j)) continue;
          const nv = DIGS[c[j] & ~BIT(val)][0], k = j + ':' + nv;
          if (par[k] !== undefined) continue;
          par[k] = q[h]; q.push(k);
        }
      }
    }
    return null;
  }

  // ---------- WXYZ-Wing: four cells with four digits, only one of which isn't confined to cells that see each other ----------
  function wxyzWing(v, c) {
    let best = null;
    for (let p = 0; p < 81; p++) {
      if (v[p] || POP[c[p]] < 2) continue;
      const pool = PEERS[p].filter(j => j > -1 && !v[j] && POP[c[j]] >= 2 && POP[c[j] | c[p]] <= 4);
      for (let a = 0; a < pool.length; a++) for (let b = a + 1; b < pool.length; b++) for (let e = b + 1; e < pool.length; e++) {
        const set = [p, pool[a], pool[b], pool[e]];
        const m = c[p] | c[pool[a]] | c[pool[b]] | c[pool[e]];
        if (POP[m] !== 4) continue;
        const loose = DIGS[m].filter(d => { const cs = set.filter(i => c[i] & BIT(d)); return !cs.every(i => cs.every(j => i === j || SEES[i][j])); });
        if (loose.length !== 1) continue;
        const z = loose[0], zc = set.filter(i => c[i] & BIT(z)), elim = [];
        for (let i = 0; i < 81; i++) if (!v[i] && (c[i] & BIT(z)) && !set.includes(i) && zc.every(j => SEES[i][j])) elim.push([i, z]);
        if (!elim.length) continue;
        const k = set.slice().sort((x, y) => x - y).join(',');
        if (!best || elim.length > best.elim.length) best = { set, m, z, zc, elim, k };
      }
      if (best) break;
    }
    if (!best) return null;
    const { set, m, z, zc, elim } = best, others = DIGS[m].filter(d => d !== z);
    return { id: 'wxyzWing', name: 'WXYZ-Wing', tier: 8, elim, unit: null, cells: set, digits: DIGS[m],
      wxyz: { set, z, zc, others, digCells: others.map(d => [d, set.filter(i => c[i] & BIT(d))]) },
      q: 'Look for four cells, all near one another, that hold only four different digits between them.',
      more: listAnd(set.map(i => cellName(i) + ' (' + DIGS[c[i]].join('/') + ')')) + ' hold only ' + listAnd(DIGS[m].map(String)) + '. For ' + listAnd(others.map(String)) + ', every cell holding that digit sees the others, so each of those digits can fill at most one of the four cells. Three digits can\'t fill four cells, so one of the cells must be ' + z + '. A cell that sees every ' + z + ' in the group (' + listAnd(zc.map(cellName)) + ') can\'t be ' + z + '.',
      ans: cap(elimText(elim)) + '.' };
  }
  // ---------- X-Cycles: a closed loop for one digit, strong and weak links alternating ----------
  function linkUnit(a, b, strongOnly, v, c, d) {
    for (const u of UNIT_OF[a]) if (UNIT_OF[b].includes(u)) {
      if (!strongOnly) return u;
      if (UNITS[u].filter(i => !v[i] && (c[i] & BIT(d))).length === 2) return u;
    }
    return null;
  }
  function xCycle(v, c) {
    for (let maxLen = 4; maxLen <= 8; maxLen++) for (let d = 1; d <= 9; d++) {
      const adj = strongLinks(v, c, d), cand = [];
      for (let i = 0; i < 81; i++) if (!v[i] && (c[i] & BIT(d))) cand.push(i);
      const starts = Object.keys(adj).map(Number);
      let found = null;
      const dfs = (path, types, nextS) => {
        if (found) return;
        const cur = path[path.length - 1], s = path[0];
        const next = nextS ? [...adj[cur]] : cand.filter(j => SEES[cur][j] && (adj[j] || j === s));
        for (const j of next) {
          if (found) return;
          if (j === s) {
            const n = path.length;
            if (n !== maxLen) continue;
            const links = types.concat([nextS ? 'S' : 'W']), loop = path.slice();
            if (!nextS && n >= 4) {
              // continuous loop: every weak link becomes strong, so cells seeing both ends of any link lose d
              const elim = [], pairs = loop.map((a, k) => [a, loop[(k + 1) % n]]);
              for (const i of cand) if (!loop.includes(i) && pairs.some(([a, b]) => SEES[i][a] && SEES[i][b])) elim.push([i, d]);
              if (elim.length) found = { kind: 'loop', loop, links, elim };
            } else if (nextS && n >= 3 && n % 2 === 1) {
              found = { kind: 'place', loop, links };
            }
            continue;
          }
          if (path.includes(j) || path.length >= maxLen) continue;
          path.push(j); types.push(nextS ? 'S' : 'W');
          dfs(path, types, !nextS);
          path.pop(); types.pop();
        }
      };
      for (const s of starts) { dfs([s], [], true); if (found) break; }
      if (!found) continue;
      const { loop, links } = found, n = loop.length;
      const lk = loop.map((a, k) => { const b = loop[(k + 1) % n], S = links[k] === 'S'; return { a, b, strong: S, unit: linkUnit(a, b, S, v, c, d) }; });
      const say = l => cellName(l.a) + (l.strong ? ' = ' : ' - ') + cellName(l.b) + (l.strong ? ' (the only two places for ' + d + ' in ' + unitName(l.unit) + ')' : ' (both in ' + unitName(l.unit) + ')');
      const route = loop.concat([loop[0]]).map(cellName).join(' → ');
      const base = { id: 'xCycle', tier: 8, unit: null, cells: loop, digits: [d], cycle: { d, loop, links: lk, kind: found.kind },
        q: 'Follow the links for ' + d + ' (strong: only two places in a house; weak: two cells that see each other) and look for a loop that comes back to where it started.' };
      if (found.kind === 'loop') {
        return Object.assign(base, { name: 'X-Cycle (continuous loop)', elim: found.elim,
          more: 'Loop for ' + d + ': ' + route + '. Links: ' + lk.map(say).join('; ') + '. Strong and weak links alternate all the way round, so the loop\'s cells are ' + d + ' and not-' + d + ' in turn: either every other cell is ' + d + ', or the rest are. Either way each link has exactly one ' + d + ' at its ends. So a cell outside the loop that sees both ends of any link can\'t be ' + d + '.',
          ans: cap(elimText(found.elim)) + '.' });
      }
      const s = loop[0];
      return Object.assign(base, { name: 'X-Cycle (two strong links meet)', place: [s, d], elim: null, cells: loop.slice(1), witness: [s],
        more: 'Loop for ' + d + ': ' + route + '. Links: ' + lk.map(say).join('; ') + '. The loop has an odd number of links, and the two links that meet at ' + cellName(s) + ' are both strong. Suppose ' + cellName(s) + ' were not ' + d + '. Going round, the cells would have to be ' + d + ', not ' + d + ', ' + d + ', … and the last strong link would force ' + cellName(s) + ' to be ' + d + ' after all. That\'s impossible, so ' + cellName(s) + ' is ' + d + '.',
        ans: 'Place ' + d + ' in ' + cellName(s) + '.' });
    }
    return null;
  }
  // ---------- ALS-XZ: two almost locked sets joined by a restricted common digit ----------
  function alsList(v, c) {
    const out = [], seen = new Set();
    for (let u = 0; u < 27; u++) {
      const em = UNITS[u].filter(i => !v[i]);
      for (let n = 1; n <= Math.min(4, em.length - 1); n++) for (const cs of combos(em, n)) {
        let m = 0; for (const i of cs) m |= c[i];
        if (POP[m] !== n + 1) continue;
        const k = cs.join(','); if (seen.has(k)) continue; seen.add(k);
        out.push({ cells: cs, mask: m, unit: u });
      }
    }
    return out;
  }
  function alsXz(v, c) {
    const L = alsList(v, c);
    let best = null;
    for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
      const A = L[a], B = L[b];
      if (A.cells.some(i => B.cells.includes(i))) continue;
      const common = A.mask & B.mask;
      if (POP[common] < 2) continue;
      for (const x of DIGS[common]) {
        const xa = A.cells.filter(i => c[i] & BIT(x)), xb = B.cells.filter(i => c[i] & BIT(x));
        if (!xa.every(i => xb.every(j => SEES[i][j]))) continue;
        for (const z of DIGS[common & ~BIT(x)]) {
          const zc = A.cells.concat(B.cells).filter(i => c[i] & BIT(z)), elim = [];
          for (let i = 0; i < 81; i++) if (!v[i] && (c[i] & BIT(z)) && !A.cells.includes(i) && !B.cells.includes(i) && zc.every(j => SEES[i][j])) elim.push([i, z]);
          if (!elim.length) continue;
          const size = A.cells.length + B.cells.length;
          if (!best || size < best.size) best = { A, B, x, z, xa, xb, zc, elim, size };
        }
      }
    }
    if (!best) return null;
    const { A, B, x, z, xa, xb, zc, elim } = best;
    const desc = S => listAnd(S.cells.map(cellName)) + ' in ' + unitName(S.unit) + ' (' + S.cells.length + (S.cells.length > 1 ? ' cells' : ' cell') + ', ' + (S.cells.length + 1) + ' digits: ' + DIGS[S.mask].join(', ') + ')';
    return { id: 'alsXz', name: 'ALS-XZ', tier: 8, elim, unit: null, cells: A.cells, witness: B.cells, digits: [x, z],
      als: { A, B, x, z, xa, xb, zc },
      q: 'Look for two groups of cells where each group has one more digit than cells, and that share two digits.',
      more: 'Group A is ' + desc(A) + '. Group B is ' + desc(B) + '. Each is an "almost locked set": take one digit away and the rest are locked in. Both groups can hold ' + x + ', and every ' + x + ' in A sees every ' + x + ' in B, so ' + x + ' can be in at most one of the groups. The group without ' + x + ' becomes locked, so it must use all its other digits, including ' + z + '. So ' + z + ' is in A or in B. A cell that sees every ' + z + ' in both groups (' + listAnd(zc.map(cellName)) + ') can\'t be ' + z + '.',
      ans: cap(elimText(elim)) + '.' };
  }
  // ---------- Forcing chains: try both digits of a two-digit cell and follow the singles ----------
  function propagate(v0, c0, i0, d0, limit) {
    const v = v0.slice(), c = c0.slice(), elimBy = {}, pl = [];
    const place = (i, d, why, deps) => {
      const k = pl.length; pl.push({ i, d, why, deps });
      v[i] = d;
      for (const dd of DIGS[c[i]]) if (dd !== d && elimBy[i * 10 + dd] == null) elimBy[i * 10 + dd] = k;
      c[i] = 0;
      for (const j of PEERS[i]) if (c[j] & BIT(d)) { c[j] &= ~BIT(d); elimBy[j * 10 + d] = k; }
    };
    place(i0, d0, { t: 'start' }, []);
    while (pl.length <= limit) {
      for (let i = 0; i < 81; i++) if (!v[i] && !c[i]) return { pl, contra: { t: 'cell', i, deps: DIGS[c0[i]].map(dd => elimBy[i * 10 + dd]).filter(k => k != null) } };
      for (let u = 0; u < 27; u++) for (let d = 1; d <= 9; d++) {
        if (UNITS[u].some(i => v[i] === d)) continue;
        if (UNITS[u].some(i => c[i] & BIT(d))) continue;
        return { pl, contra: { t: 'unit', u, d, deps: UNITS[u].filter(i => c0[i] & BIT(d)).map(i => elimBy[i * 10 + d]).filter(k => k != null) } };
      }
      let moved = false;
      for (let i = 0; i < 81 && !moved; i++) if (!v[i] && POP[c[i]] === 1) {
        const d = DIGS[c[i]][0];
        place(i, d, { t: 'naked' }, DIGS[c0[i]].filter(dd => dd !== d).map(dd => elimBy[i * 10 + dd]).filter(k => k != null));
        moved = true;
      }
      for (let u = 0; u < 27 && !moved; u++) for (let d = 1; d <= 9 && !moved; d++) {
        if (UNITS[u].some(i => v[i] === d)) continue;
        const pos = UNITS[u].filter(i => c[i] & BIT(d));
        if (pos.length !== 1) continue;
        place(pos[0], d, { t: 'hidden', u }, UNITS[u].filter(i => i !== pos[0] && (c0[i] & BIT(d))).map(i => elimBy[i * 10 + d]).filter(k => k != null));
        moved = true;
      }
      if (!moved) break;
    }
    return { pl, contra: null };
  }
  function traceChain(pl, deps) {
    const need = new Set(), stack = deps.slice();
    while (stack.length) { const k = stack.pop(); if (need.has(k)) continue; need.add(k); stack.push(...pl[k].deps); }
    return [...need].sort((a, b) => a - b).map(k => Object.assign({ k }, pl[k]));
  }
  function chainSay(st) {
    if (st.why.t === 'start') return 'suppose ' + cellName(st.i) + ' is ' + st.d;
    if (st.why.t === 'naked') return 'then ' + cellName(st.i) + ' can only be ' + st.d;
    return 'then ' + st.d + ' can only go in ' + cellName(st.i) + ' in ' + unitName(st.why.u);
  }
  function forcingChain(v, c) {
    let best = null;
    for (let s = 0; s < 81; s++) {
      if (v[s] || POP[c[s]] !== 2) continue;
      const [a, b] = DIGS[c[s]], ra = propagate(v, c, s, a, 40), rb = propagate(v, c, s, b, 40);
      // a contradiction: that digit is impossible
      for (const [d, r, o] of [[a, ra, b], [b, rb, a]]) if (r.contra) {
        const chain = traceChain(r.pl, [0].concat(r.contra.deps));
        const score = chain.length;
        if (!best || score < best.score) best = { score, kind: 'contra', s, d, o, chain, contra: r.contra };
      }
      if (ra.contra || rb.contra) continue;
      // agreement: both digits lead to the same placement
      const pa = {}; ra.pl.forEach((p, k) => { if (k) pa[p.i] = [p.d, k]; });
      rb.pl.forEach((p, k) => {
        if (!k || !pa[p.i] || pa[p.i][0] !== p.d) return;
        const ca = traceChain(ra.pl, [pa[p.i][1]]), cb = traceChain(rb.pl, [k]), score = ca.length + cb.length;
        if (!best || score < best.score) best = { score, kind: 'agree', s, a, b, t: p.i, d: p.d, ca, cb };
      });
    }
    if (!best || best.score > 12) return null;
    const S = best, sn = cellName(S.s);
    const list = ch => ch.map(chainSay).join(', ');
    if (S.kind === 'contra') {
      const ct = S.contra, end = ct.t === 'cell' ? cellName(ct.i) + ' would have no digit left' : unitName(ct.u) + ' would have nowhere left for ' + ct.d;
      return { id: 'forcingChain', name: 'Forcing Chain (contradiction)', tier: 9, unit: ct.t === 'unit' ? ct.u : null, elim: [[S.s, S.d]],
        cells: S.chain.map(p => p.i), witness: ct.t === 'cell' ? [ct.i] : [], digits: [S.d],
        fc: S,
        q: 'Pick a cell with only two candidates and follow what each one would force.',
        more: sn + ' is ' + S.d + ' or ' + S.o + '. Try ' + S.d + ': ' + list(S.chain) + '. Then ' + end + '. That can\'t happen, so ' + sn + ' is not ' + S.d + '.',
        ans: 'Remove ' + S.d + ' from ' + sn + ' (so it is ' + S.o + ').' };
    }
    const tn = cellName(S.t);
    return { id: 'forcingChain', name: 'Forcing Chain (both ways agree)', tier: 9, unit: null, place: [S.t, S.d],
      cells: [S.s], witness: [S.t], digits: [S.a, S.b], fc: S,
      q: 'Pick a cell with only two candidates and follow what each one would force.',
      more: sn + ' is ' + S.a + ' or ' + S.b + '. If it is ' + S.a + ': ' + list(S.ca) + '. If it is ' + S.b + ': ' + list(S.cb) + '. Both ways ' + tn + ' ends up as ' + S.d + ', and one of the two must be true, so ' + tn + ' is ' + S.d + '.',
      ans: 'Place ' + S.d + ' in ' + tn + '.' };
  }

  const TECHS = [
    (v, c) => fullHouse(v),
    (v, c) => hiddenSingle(v, c, 18, 27, 'hiddenSingleBox', 'Hidden Single (block)', 1),
    (v, c) => hiddenSingle(v, c, 0, 18, 'hiddenSingleLine', 'Hidden Single (row or column)', 2),
    nakedSingle,
    pointing,
    claiming,
    (v, c) => nakedSubset(v, c, 2),
    (v, c) => hiddenSubset(v, c, 2),
    (v, c) => nakedSubset(v, c, 3),
    (v, c) => hiddenSubset(v, c, 3),
    uniqueRect,
    bugPlusOne,
    (v, c) => fish(v, c, 2),
    remotePair,
    xyWing,
    wWing,
    (v, c) => finnedFish(v, c, 2),
    (v, c) => fish(v, c, 3),
    xyzWing,
    (v, c) => nakedSubset(v, c, 4),
    (v, c) => hiddenSubset(v, c, 4),
    simpleColoring,
    (v, c) => fish(v, c, 4),
    (v, c) => finnedFish(v, c, 3),
    (v, c) => finnedFish(v, c, 4),
    xChain,
    xyChain,
    wxyzWing,
    xCycle,
    alsXz,
    forcingChain
  ];
  function findStep(v, c) {
    for (const t of TECHS) { const s = t(v, c); if (s) return s; }
    return null;
  }
  // the first step of one technique (by its Learn id), even when an easier technique also applies
  const learnId = id => (/^(finned|sashimi)/.test(id) ? 'finnedFish' : id);
  function findTech(id, v, c) {
    if (/^ur\d$/.test(id)) return urSteps(v, c, true).find(s => s.id === id) || null;
    if (id === 'lockedCandidates') return pointing(v, c) || claiming(v, c);
    for (const t of TECHS) { const s = t(v, c); if (s && learnId(s.id) === id) return s; }
    return null;
  }
  function applyStep(s, v, c) {
    if (s.place) {
      const [i, d] = s.place; v[i] = d; c[i] = 0;
      for (const j of PEERS[i]) c[j] &= ~BIT(d);
    }
    if (s.elim) for (const [i, d] of s.elim) c[i] &= ~BIT(d);
  }
  function grade(p) {
    const v = p.slice(), c = cands(v);
    let tier = 0, steps = 0;
    const hist = new Array(10).fill(0);
    for (;;) {
      if (v.every(x => x)) return { tier: Math.max(tier, 1), solved: true, steps, hist };
      const s = findStep(v, c);
      if (!s) return { tier: 9, solved: false, steps, hist };
      if (s.tier > tier) tier = s.tier;
      hist[s.tier]++;
      applyStep(s, v, c); steps++;
    }
  }

  const LEVELS = [
    { name: 'Starter', min: 1, max: 1, stop: [40, 44], budget: 3000, blurb: 'Plenty of clues. Find the one spot in a block where a digit fits.' },
    { name: 'Easy', min: 2, max: 2, stop: [32, 36], budget: 3000, blurb: 'Look along rows and columns as well as blocks.' },
    { name: 'Simple', min: 3, max: 3, stop: null, budget: 4000, blurb: 'Some cells can only take one digit. Spot them.' },
    { name: 'Moderate', min: 4, max: 4, stop: null, need: [[4, 3]], budget: 6000, blurb: 'Pencil marks help. Several pointing and box/line moves.' },
    { name: 'Tricky', min: 5, max: 5, stop: null, need: [[5, 3]], budget: 8000, blurb: 'Several naked and hidden pairs to find.' },
    { name: 'Hard', min: 6, max: 7, stop: null, need: [[6, 4], [5, 6]], cap: [[7, 2]], budget: 12000, blurb: 'Repeated triples, unique rectangles and BUG+1, sometimes an X-Wing or XY-Wing.' },
    { name: 'Expert', min: 7, max: 7, stop: null, need: [[7, 4], [5, 8]], budget: 15000, blurb: 'Several X-Wings, XY-Wings, W-Wings, remote pairs and finned X-Wings.' },
    { name: 'Fiendish', min: 8, max: 8, stop: null, need: [[8, 4], [5, 10]], budget: 20000, blurb: 'Several Swordfish, coloring, X-Chain and XY-Chain moves.' },
    { name: 'Diabolical', min: 9, max: 9, stop: null, budget: 20000, blurb: 'Beyond the techniques in the hint book. Expect to experiment.' }
  ];

  function dig(sol, rng, maxTier, stopAt) {
    const p = sol.slice();
    const order = shuffle([...Array(41).keys()], rng);
    let givens = 81;
    for (const i of order) {
      const j = 80 - i, k = i === j ? 1 : 2;
      if (givens - k < stopAt) continue;
      const a = p[i], b = p[j];
      p[i] = 0; p[j] = 0;
      if (solve(p, 2).count !== 1 || (maxTier < 9 && grade(p).tier > maxTier)) { p[i] = a; p[j] = b; continue; }
      givens -= k;
    }
    return p;
  }

  function generate(level, seed) {
    const L = LEVELS[level];
    const rng = rngFrom(seed == null ? (Math.random() * 4294967296) >>> 0 : seed);
    const t0 = Date.now();
    let best = null;
    for (let attempt = 0; attempt < 5000; attempt++) {
      const sol = solve(new Array(81).fill(0), 1, rng).solution;
      const stopAt = L.stop ? L.stop[0] + Math.floor(rng() * (L.stop[1] - L.stop[0] + 1)) : 0;
      const p = dig(sol, rng, L.max, stopAt);
      const g = grade(p);
      // A level needs its technique more than once: count steps at or above each tier.
      const need = L.need || [];
      const at = t => g.hist.slice(t).reduce((a, b) => a + b, 0);
      const met = need.reduce((a, [t, n]) => a + Math.min(at(t), n), 0);
      const full = need.reduce((a, [, n]) => a + n, 0);
      const cand = { p, sol, tier: g.tier, score: (g.tier >= L.min ? 100 : g.tier * 10) + met };
      const capped = (L.cap || []).every(([t, n]) => at(t) <= n);
      if (g.tier >= L.min && g.tier <= L.max && met >= full && capped) { best = cand; break; }
      if (g.tier <= L.max && capped && (!best || cand.score > best.score)) best = cand;
      if (!best && g.tier <= L.max) best = cand;
      if (Date.now() - t0 > L.budget && best) break;
    }
    return { puzzle: best.p.join(''), solution: best.sol.join(''), tier: best.tier, level, givens: best.p.filter(Boolean).length };
  }

  return { UNITS, UNIT_OF, PEERS, ROWOF, COLOF, BOXOF, BIT, POP, DIGS, LEVELS, solve, cands, findStep, findTech, urSteps, finnedAll, applyStep, grade, generate, hashStr, cellName, unitName };
}
if (typeof module !== 'undefined') module.exports = ENGINE;
