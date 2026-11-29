const E = require('/home/user/tidepool/engine.js')();
const IDS = ['fullHouse','hiddenSingleBox','hiddenSingleLine','nakedSingle','pointing','claiming','nakedPair','hiddenPair','nakedTriple','hiddenTriple','ur1','ur2','ur3','ur4','ur5','ur6','ur7','bug','remotePair','xWing','xyWing','wWing','finnedFish','swordfish','xyzWing','jellyfish','simpleColoring','xChain','xyChain','nakedQuad','hiddenQuad'];
const ex = {}; IDS.forEach(i => ex[i] = []);
const enc = (v, c) => v.join('') + c.map(m => m.toString(32).padStart(2, '0')).join('');
const t0 = Date.now(); let n = 0;
const need = id => ex[id].length < 3;
while (Date.now() - t0 < +process.argv[2] && IDS.some(need)) {
  const lv = [3,5,6,7,8][n % 5]; n++;
  const g = E.generate(lv);
  const v = g.puzzle.split('').map(Number), c = E.cands(v); const got = new Set();
  for (let k = 0; k < 200; k++) {
    if (v.every(x => x)) break;
    const filled = v.filter(Boolean).length;
    for (const id of IDS) {
      if (!need(id) || got.has(id)) continue;
      if (/Single|fullHouse/.test(id) && filled < 30) continue;
      const s = E.findTech(id, v, c); if (!s) continue;
      // prefer it being the natural next step, unless rare
      const nat = E.findStep(v, c);
      if (nat && nat.id !== s.id && !/hiddenQuad|ur5|ur6|jellyfish|finnedFish|bug|ur3/.test(id)) continue;
      ex[id].push(enc(v, c)); got.add(id);
    }
    const s = E.findStep(v, c); if (!s) break; E.applyStep(s, v, c);
  }
}
console.log(n, IDS.filter(need).map(i => i + ':' + ex[i].length).join(' '));
require('fs').writeFileSync('/tmp/claude-0/ex/examples3.json', JSON.stringify(ex));
