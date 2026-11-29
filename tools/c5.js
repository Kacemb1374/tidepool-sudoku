const E = require('/home/user/tidepool/engine.js')();
const enc = (v, c) => v.join('') + c.map(m => m.toString(32).padStart(2, '0')).join('');
const out = []; const t0 = Date.now(); let n = 0;
while (Date.now() - t0 < 240000 && out.length < 3) {
  const g = E.generate([6,7,8][n % 3]); n++;
  const v = g.puzzle.split('').map(Number), c = E.cands(v);
  for (let k = 0; k < 200; k++) {
    if (v.every(x => x)) break;
    if (E.urSteps(v, c, true).some(s => s.id === 'ur5')) { out.push(enc(v, c)); break; }
    const s = E.findStep(v, c); if (!s) break; E.applyStep(s, v, c);
  }
}
console.log(n, out.length); require('fs').writeFileSync('ur5.json', JSON.stringify(out));
