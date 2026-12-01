const http=require('http'),fs=require('fs');
const B=require('../Code.gs'); const {seed}=require('../Seed.gs');
const m=new Map();const store={keys:p=>[...m.keys()].filter(k=>k.startsWith(p||'')),get:k=>m.has(k)?JSON.parse(m.get(k)):null,set:(k,v)=>m.set(k,JSON.stringify(v)),del:k=>m.delete(k)};B._setStore(store);
seed();
const AR=(iso,h,mi=0)=>Date.parse(iso+'T00:00:00Z')+(h+3)*3600e3+mi*60e3;
let now=AR('2026-11-30',13); B._setNow(()=>new Date(now));
store.set('cfg',{adminPins:['1234']});
const PH=require('./photos.json');Object.keys(PH).forEach(n=>store.set('photo:'+n,PH[n]));store.set('logo',fs.readFileSync('/home/claude/work/logo_b64.txt','utf8'));store.set('init',1);
http.createServer((q,s)=>{
  if(q.url==='/'){s.setHeader('content-type','text/html');return s.end(fs.readFileSync(__dirname+'/../Index.html'));}
  let b='';q.on('data',d=>b+=d);q.on('end',()=>{
    let out;
    if(q.url==='/api')out=B.api(JSON.parse(b));
    else if(q.url==='/now'){now=AR(...JSON.parse(b));out={ok:true};}
    else if(q.url==='/tick')out={r:B.tick()};
    s.setHeader('content-type','application/json');s.end(JSON.stringify(out));});
}).listen(8765,()=>console.log('up'));
