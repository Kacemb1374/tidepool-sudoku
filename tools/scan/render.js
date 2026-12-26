const {chromium}=require('playwright'),fs=require('fs');const P=JSON.parse(fs.readFileSync('puz.json'));
const HOLD=['figtree','merriweather','barlow','pt-serif','lora','heebo','domine','overpass'];
const face=(f,w)=>`@font-face{font-family:T;src:url(data:font/ttf;base64,${fs.readFileSync(`ttf/${f}-${w}.ttf`).toString('base64')})}`;
const kinds={
 nyt:(i)=>({f:'libre-franklin',w:[500,600,700][i%3],bg:'#fff',given:'#e6e6e6',ink:'#121212',line:'#a0a0a0',thick:'#121212',size:.62,app:1}),
 print:(i)=>({f:'libre-franklin',w:[500,600,700][i%3],bg:'#f4f1ea',given:i%2?'#dcdad4':'#f4f1ea',ink:'#1c1c1c',line:'#555',thick:'#111',size:.62,text:1}),
 book:(i)=>({f:HOLD[i%8],w:[400,700][i%2],bg:'#f6f2e6',given:'#f6f2e6',ink:'#222',line:'#444',thick:'#111',size:.6+.12*(i%3-1),text:1}),
 dark:(i)=>({f:HOLD[i%8],w:700,bg:'#0f1c22',given:'#0f1c22',ink:'#eef6f8',line:'#2a434b',thick:'#8fb7c0',size:.58,app:1}),
 marks:(i)=>({f:HOLD[(i+3)%8],w:700,bg:'#fff',given:'#fff',ink:'#111',line:'#999',thick:'#111',size:.62,app:1,marks:1}),
};
(async()=>{const b=await chromium.launch(),pg=await b.newPage({viewport:{width:780,height:1100}});const meta=[];let q=0;
for(const k in kinds)for(let i=0;i<20;i++){const o=kinds[k](i),pz=P[q++],cs=60;
 const lorem='The quick brown fox jumps over the lazy dog while 24 readers solve page 37. ';
 const cells=[...pz].map((d,j)=>{const r=j/9|0,c=j%9;let inner=+d?d:'';if(!+d&&o.marks)inner='<div class=m>'+[1,2,3,4,5,6,7,8,9].map(n=>`<i>${(j*7+n*5+i)%3==0?n:''}</i>`).join('')+'</div>';
  return `<div class=c style="${+d?'background:'+o.given+';':''}border-right:${c==8?0:c%3==2?'3px solid '+o.thick:'1px solid '+o.line};border-bottom:${r==8?0:r%3==2?'3px solid '+o.thick:'1px solid '+o.line}">${inner}</div>`}).join('');
 await pg.setContent(`<style>${face(o.f,o.w)}*{box-sizing:border-box}body{margin:0;background:${o.bg};color:${o.ink};font-family:T;width:780px;height:1100px;padding:40px 118px}
 .g{display:grid;grid-template-columns:repeat(9,${cs}px);grid-auto-rows:${cs}px;width:${cs*9+6}px;border:3px solid ${o.thick}}.c{display:grid;place-items:center;font-size:${cs*o.size}px;line-height:1;position:relative}
 .m{position:absolute;inset:2px;display:grid;grid-template-columns:repeat(3,1fr);font-size:14px;color:#666}.m i{font-style:normal;display:grid;place-items:center}
 .k{display:flex;gap:8px;margin-top:40px}.k b{flex:1;border:1px solid ${o.line};border-radius:8px;padding:14px 0;text-align:center;font-size:24px}p{font-size:15px;line-height:1.5}</style>
 <h2>${o.app?'Sudoku &nbsp; Hard &nbsp; 0:42':'SUDOKU No. 1,'+(200+i)}</h2>${o.text?'<p>'+lorem.repeat(3)+'</p>':'<p>&nbsp;</p>'}<div class=g id=g>${cells}</div>${o.app?'<div class=k>'+[1,2,3,4,5,6,7,8,9].map(n=>`<b>${n}</b>`).join('')+'</div>':'<p>'+lorem.repeat(8)+'</p>'}`);
 await pg.evaluate(()=>document.fonts.ready);const r=await pg.evaluate(()=>{const r=document.getElementById('g').getBoundingClientRect();return[r.left,r.top,r.right,r.bottom]});
 const n=k+i;await pg.screenshot({path:`pages/${n}.png`});meta.push({n,k,i,pz,r,photo:k=='print'||k=='book'});}
fs.writeFileSync('meta.json',JSON.stringify(meta));await b.close()})();
