// usage: node bench.js which(new|old|kb) shard nshards
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path');
const [,,which,sh,ns]=process.argv;const T=JSON.parse(fs.readFileSync(process.argv[5]||'tests.json')).filter((t,i)=>i%ns==sh);
const mime={'.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg'};
const srv=http.createServer((q,r)=>{const p=q.url.split('?')[0];if(p=='/'){r.setHeader('content-type','text/html');return r.end('<body></body>')}
 try{r.setHeader('content-type',mime[path.extname(p)]||'application/octet-stream');r.end(fs.readFileSync('/tmp/w'+p))}catch(e){r.statusCode=404;r.end()}}).listen(0);
(async()=>{const b=await chromium.launch(),pg=await b.newPage();pg.on('pageerror',e=>console.error('ERR',e.message));await pg.goto('http://localhost:'+srv.address().port+'/');
await pg.addScriptTag({content:fs.readFileSync('/home/user/tidepool-sudoku/src/engine.js','utf8').replace(/if \(typeof module.*$/m,'')+'\nconst E=ENGINE();'});
if(which=='new')await pg.addScriptTag({content:fs.readFileSync('/home/user/tidepool-sudoku/src/scan-local.js','utf8').replace('/*__NET__*/null',fs.readFileSync('net.json','utf8'))});
if(which=='old')await pg.addScriptTag({content:fs.readFileSync('old.js','utf8')});
if(which=='kb')await pg.addScriptTag({content:fs.readFileSync('kbscan.js','utf8')});
const out=[];for(const t of T){const r=await pg.evaluate(async([t,which])=>{
 const f=await(await fetch('/'+t.f)).blob();const img=await new Promise(k=>{const i=new Image();i.onload=()=>k(i);i.src=URL.createObjectURL(f)});const t0=performance.now();
 const rd=async(auto)=>{ if(which=='kb')return{digits:KBSCAN(img).flat(),unsure:[]};
  const X=which=='new'?TPScan:OLD,c=X._toCanvas(img,which=='new'?2000:1400),k=c.width/img.width;
  let q=t.q.map(p=>p.map(v=>v*k)),err=0; if(auto){const g=which=='new'?X._findCorners(c).corners:X._guessCorners(c);const cell=Math.hypot(q[1][0]-q[0][0],q[1][1]-q[0][1])/9;err=Math.max(...g.map((p,i)=>Math.hypot(p[0]-q[i][0],p[1]-q[i][1])))/cell;q=g}
  const w=X._warp(c,q);const r=which=='new'?X._readGrid(w):await X._readCells(X._findDigits(w));r.err=err;return r};
 let a=null,m;try{a=await rd(true)}catch(e){a={digits:Array(81).fill(0),unsure:[],err:99,ex:String(e)}} const ms=performance.now()-t0; m=which=='kb'?a:await rd(false);return{a,m,ms}},[t,which]);
 out.push({n:t.n,set:t.set,pz:t.pz,...r})}
fs.writeFileSync(`res_${process.argv[6]||''}${which}_${sh}.json`,JSON.stringify(out));await b.close();srv.close()})();
