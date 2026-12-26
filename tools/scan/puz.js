const E=require('/home/user/tidepool-sudoku/src/engine.js')();const out=[];
for(let i=0;i<120;i++){const s=E.solve(new Array(81).fill(0),1,(()=>{let a=i*7919+13;return()=>{a=(a*1103515245+12345)&0x7fffffff;return a/0x7fffffff}})()).solution;let p=s.slice(),o=[...Array(81).keys()];let a=i*31+7;const r=()=>{a=(a*1103515245+12345)&0x7fffffff;return a/0x7fffffff};o.sort(()=>r()-.5);
for(const k of o){if(p.filter(Boolean).length<=25)break;const v=p[k];p[k]=0;if(E.solve(p,2).count!==1)p[k]=v}out.push(p.join(''))}
require('fs').writeFileSync('puz.json',JSON.stringify(out));console.log(out.length,out[0]);
