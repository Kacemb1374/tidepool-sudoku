const E = require('/home/user/tidepool/engine.js')();
const cnt = {}, bad = {}; const t0 = Date.now(); let n = 0;
while (Date.now() - t0 < +process.argv[2]) {
  const g = E.generate([5,6,7,8][n % 4]); n++;
  const v = g.puzzle.split('').map(Number), sol = g.solution.split('').map(Number), c = E.cands(v);
  for (let k = 0; k < 200; k++) {
    if (v.every(x => x)) break;
    for (const s of E.urSteps(v, c, true)) {
      cnt[s.id] = (cnt[s.id] || 0) + 1;
      if (s.elim.some(([i, d]) => sol[i] === d)) { bad[s.id] = (bad[s.id] || 0) + 1; }
    }
    const s = E.findStep(v, c); if (!s) break;
    if (s.elim && s.elim.some(([i, d]) => sol[i] === d)) bad['main:' + s.id] = 1;
    E.applyStep(s, v, c);
  }
}
console.log(n, cnt, 'bad', bad);
