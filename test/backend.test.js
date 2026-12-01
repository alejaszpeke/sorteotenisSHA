const assert=require('assert');
const B=require('../Code.gs'); const {seed}=require('../Seed.gs'); const E=require('../Engine.gs');
function memStore(){const m=new Map();return{keys:p=>[...m.keys()].filter(k=>k.startsWith(p||'')),get:k=>m.has(k)?JSON.parse(m.get(k)):null,set:(k,v)=>m.set(k,JSON.stringify(v)),del:k=>m.delete(k)}}
const st=memStore(); B._setStore(st); seed(); st.set('cfg',{adminPins:['1234']});
const AR=(iso,h,m=0)=>Date.parse(iso+'T00:00:00Z')+(h+3)*3600e3+m*60e3;   // hora Argentina
let now; B._setNow(()=>new Date(now));
const cfg=B.getCfg();
assert.strictEqual(B.currentSaturday(AR('2026-11-30',11,59),cfg),'2026-11-28');
assert.strictEqual(B.currentSaturday(AR('2026-11-30',12,0),cfg),'2026-12-05');
assert.strictEqual(B.currentSaturday(AR('2026-12-06',23,0),cfg),'2026-12-05');
assert.strictEqual(B.currentSaturday(AR('2026-12-07',12,1),cfg),'2026-12-12');
console.log('OK ciclos');
const SAT=['Ale Sz.','Gastón Perel','Alejandro Yusefoff','Fabian Aronowicz','Ariel Caire','Diego Gradel'];
const DOM=['Ale Sz.','Gastón Perel','Alejandro Yusefoff','Fabian Aronowicz','Ariel Caire','Martín Sarwer','Daniel Gurfinkiel'];
now=AR('2026-11-30',13);
let r=B.api({action:'bootstrap'}); assert.strictEqual(r.status.state,'open'); assert.strictEqual(r.status.saturday,'2026-12-05');
SAT.forEach(n=>assert(B.api({action:'register',turno:'SAB_AM',name:n}).ok));
DOM.forEach(n=>assert(B.api({action:'register',turno:'DOM_AM',name:n}).ok));
assert(!B.api({action:'register',turno:'DOM_PM',name:'Ale Sz.'}).ok,'DOM_PM deshabilitado');
assert(!B.api({action:'register',turno:'SAB_AM',name:'Desconocido X'}).ok);
assert(!B.api({action:'setTurno',turno:'DOM_PM',enabled:true}).ok,'solo admin');
assert(!B.api({action:'setTurno',turno:'DOM_PM',enabled:true,pin:'0000'}).ok,'pin malo');
assert(B.api({action:'unregister',turno:'DOM_AM',name:'Daniel Gurfinkiel'}).ok);
assert(B.api({action:'register',turno:'DOM_AM',name:'Daniel Gurfinkiel'}).ok);
// nuevo jugador
assert(B.api({action:'newPlayer',name:'Nuevo Jugador',phone:'11 5555'}).ok);
assert(B.api({action:'register',turno:'SAB_AM',name:'Nuevo Jugador'}).ok);
assert(B.api({action:'unregister',turno:'SAB_AM',name:'Nuevo Jugador'}).ok);
// antes del cierre: tick no sortea
now=AR('2026-12-02',21,59); assert.strictEqual(B.tick(),'nada para hacer');
assert(B.api({action:'register',turno:'SAB_PM',name:'Ale Chueke'}).ok);
// cierre 22:00
now=AR('2026-12-02',22,0); const histBefore=B._allHistory().length;
assert(B.api({action:'bootstrap'}).drawn,'sorteo automático al primer acceso tras el cierre');
assert(!B.api({action:'register',turno:'SAB_PM',name:'Ariel Caire'}).ok,'cerrado');
assert(B.api({action:'register',turno:'SAB_PM',name:'Ariel Caire',pin:'1234'}).ok,'admin puede');
now=AR('2026-12-02',22,5);
assert(B.api({action:'redraw',pin:'1234'}).ok);
r=B.api({action:'bootstrap'}); assert.strictEqual(r.drawn,true); assert.strictEqual(r.status.state,'drawn');
const sab=r.results.find(x=>x.turno==='SAB_AM'), dom=r.results.find(x=>x.turno==='DOM_AM'), pm=r.results.find(x=>x.turno==='SAB_PM');
assert.strictEqual(sab.matches.length,2); assert.strictEqual(sab.descansa.length,0); // 6 jugadores: dobles + singles
assert.strictEqual(sab.matches.filter(m=>m.type==='S').length,1);
assert.strictEqual(dom.descansa.length,1); assert.strictEqual(dom.matches.length,2);
assert.strictEqual(pm.matches.length,1); assert.strictEqual(pm.matches[0].type,'S','2 jugadores -> singles');
console.log(JSON.stringify(r.results.map(x=>({t:x.turno,d:x.descansa,m:x.matches.map(m=>m.type==='D'?[m.a.join('+'),m.b.join('+'),m.reserva]:[m.a,m.b,m.reserva])})),null,0));
assert.strictEqual(B._allHistory().length,histBefore+r.results.length);
assert.strictEqual(B.tick(),'nada para hacer','no vuelve a sortear');
// admin: counters y re-sorteo sin duplicar historial
r=B.api({action:'bootstrap',pin:'1234'}); assert(r.isAdmin&&r.counters);
assert(B.api({action:'drawNow',pin:'1234'}).ok===false);
const n0=B._allHistory().length; assert(B.api({action:'redraw',pin:'1234'}).ok); assert.strictEqual(B._allHistory().length,n0);
// habilitar domingo tarde y lunes
assert(B.api({action:'setTurno',turno:'DOM_PM',enabled:true,pin:'1234'}).ok);
assert(B.api({action:'setTurno',turno:'LUN',enabled:true,date:'2026-12-07',pin:'1234'}).ok);
['Ale Sz.','Diego Gradel','Gastón Perel',E.INVITADO].forEach(n=>assert(B.api({action:'register',turno:'DOM_PM',name:n,pin:'1234'}).ok));
assert(B.api({action:'redraw',pin:'1234'}).ok); r=B.api({action:'bootstrap'});
const dpm=r.results.find(x=>x.turno==='DOM_PM'); assert.strictEqual(dpm.matches.length,1); assert(dpm.matches[0].reserva && dpm.matches[0].reserva!==E.INVITADO && dpm.matches[0].reserva!=='Ale Sz.');
assert.strictEqual(r.results.length,4);
// Mismo día no se repite la reserva
const dom1=r.results.filter(x=>x.date==='2026-12-06').flatMap(x=>x.matches.map(m=>m.reserva)); assert.strictEqual(new Set(dom1).size,dom1.length);
// Siguiente ciclo: el lunes 7/12 12:01 abre el ciclo del 12/12 vacío
now=AR('2026-12-07',12,1); r=B.api({action:'bootstrap'}); assert.strictEqual(r.status.saturday,'2026-12-12'); assert.strictEqual(r.drawn,false); assert.deepStrictEqual(r.regs,{});
// --- admin: re-sortear partido y editar ---
{
  now=AR('2026-12-02',23,0); let r0=B.api({action:'bootstrap',pin:'1234'}); let res=r0.results.find(x=>x.turno==='DOM_AM'), m0=res.matches[0];
  const set=m=>[...m.a,...m.b].sort().join('|'), pairs=m=>[m.a.slice().sort().join('+'),m.b.slice().sort().join('+')].sort().join('#');
  const before=pairs(m0), hl=B._allHistory().length;
  assert(!B.api({action:'redrawMatch',turno:'DOM_AM',index:0}).ok,'solo admin');
  let r1=B.api({action:'redrawMatch',turno:'DOM_AM',index:0,pin:'1234'}); assert(r1.ok,JSON.stringify(r1));
  let m1=r1.results.find(x=>x.turno==='DOM_AM').matches[0];
  assert.strictEqual(set(m1),set(m0)); assert.notStrictEqual(pairs(m1),before,'cambian las parejas');
  assert([...m1.a,...m1.b].includes(m1.reserva)); assert.strictEqual(B._allHistory().length,hl);
  assert.deepStrictEqual(r1.results.find(x=>x.turno==='SAB_AM').matches,r0.results.find(x=>x.turno==='SAB_AM').matches,'otros turnos intactos');
  // reemplazo por invitado
  const victim=m1.a[0], r2=B.api({action:'editMatch',turno:'DOM_AM',index:0,from:victim,to:'Invitado a conseguir',pin:'1234'}); assert(r2.ok,JSON.stringify(r2));
  let m2=r2.results.find(x=>x.turno==='DOM_AM').matches[0]; assert([...m2.a,...m2.b].includes('Invitado a conseguir')); assert(m2.reserva!=='Invitado a conseguir');
  // intercambio con quien descansa
  const desc=r2.results.find(x=>x.turno==='DOM_AM').descansa[0];
  if(desc){ const f=m2.b[0], r3=B.api({action:'editMatch',turno:'DOM_AM',index:0,from:f,to:desc,pin:'1234'}); assert(r3.ok);
    const x=r3.results.find(y=>y.turno==='DOM_AM'); assert(x.descansa.includes(f)&&!x.descansa.includes(desc)); }
  assert(!B.api({action:'editMatch',turno:'DOM_AM',index:0,from:'Nadie',to:'Ale Chueke',pin:'1234'}).ok);
  assert(B.api({action:'setLogo',logo:'data:image/png;base64,AAAA',pin:'1234'}).logo);
  // reinicios
  assert(!B.api({action:'resetWeek'}).ok,'solo admin');
  const nm0=B.api({action:'bootstrap',pin:'1234'}).results.find(x=>x.turno==='DOM_AM').matches.length;
  let q1=B.api({action:'resetMatch',turno:'DOM_AM',index:0,pin:'1234'}); assert(q1.ok);
  assert.strictEqual(q1.results.find(x=>x.turno==='DOM_AM').matches.length,nm0-1);
  let q2=B.api({action:'resetTurno',turno:'DOM_AM',pin:'1234'}); assert(q2.ok);
  assert(!q2.results.find(x=>x.turno==='DOM_AM')); assert.deepStrictEqual(q2.regs.DOM_AM,[]); assert(q2.drawn,'quedan otros turnos');
  let q3=B.api({action:'resetWeek',pin:'1234'}); assert(q3.ok);
  assert(!q3.drawn&&q3.results.length===0&&Object.keys(q3.regs).length===0);
  assert.strictEqual(B._allHistory().filter(h=>h.cycle===q3.status.saturday).length,0);
  assert.strictEqual(B.api({action:'bootstrap'}).drawn,false,'no se re-sortea solo tras reiniciar');
}
console.log('OK backend');
