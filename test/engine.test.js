const E=require('../apps-script/Engine.gs'); const assert=require('assert');
const H=require('../assets/seed_history.json');
const AS='Ale Sz.';
// 1) contadores = los que usamos a mano antes del 28/11
const before=H.filter(s=>s.date<='2026-11-23');
const c=E.computeCounters(before,E.DEFAULT_CFG);
assert.deepStrictEqual(c.descansos,{'Diego Gradel':2,'Ale Sz.':1,'Gastón Perel':1,'Ariel Caire':1,'Daniel Gurfinkiel':1,'Fabian Aronowicz':1});
assert.deepStrictEqual(c.singles,{'Ariel Caire':2,'Ale Chueke':1,'Ale Sz.':2,'Diego Gradel':1,'Fabian Aronowicz':2,'Gastón Perel':1,'Alejandro Yusefoff':1,'Martín Sarwer':1,'Daniel Gurfinkiel':1});
const exp={'Diego Gradel':2,'Gastón Perel':2,'Daniel Gurfinkiel':2,'Ale Chueke':2,'Ariel Caire':2,'Fabian Aronowicz':2,'Alejandro Yusefoff':1,'Martín Sarwer':1,'Javier Lerman':1,'Daniel Hocsman':1};
assert.deepStrictEqual(c.reservas,exp);
console.log('OK contadores');
// 2) invariantes sobre el fin de semana 28-29/11, 300 corridas
const sat=[AS,'Gastón Perel','Alejandro Yusefoff','Fabian Aronowicz','Ariel Caire','Diego Gradel','Ari Perlov',E.INVITADO];
const dom=[AS,'Gastón Perel','Alejandro Yusefoff','Fabian Aronowicz','Ariel Caire','Martín Sarwer'];
function players(r){const p=[];r.matches.forEach(m=>{if(m.type==='D')p.push(...m.a,...m.b);else p.push(m.a,m.b)});return p.concat(r.descansa).concat(r.sinPartido||[])}
let repSat={},repDom={};
for(let i=0;i<300;i++){
  const out=E.drawWeekend({history:before,cfg:{samples:2000},sessions:[{turno:'SAB_AM',date:'2026-11-28',roster:sat},{turno:'DOM_AM',date:'2026-11-29',roster:dom}]});
  const [a,b]=out;
  assert.strictEqual(a.matches.length,2); assert(a.matches.every(m=>m.type==='D')); assert.deepStrictEqual(a.descansa,[]);
  assert.deepStrictEqual(players(a).sort(),sat.slice().sort());
  assert.strictEqual(b.matches.length,2); assert.strictEqual(b.matches.filter(m=>m.type==='S').length,1);
  assert.deepStrictEqual(players(b).sort(),dom.slice().sort());
  [a,b].forEach(r=>r.matches.forEach(m=>{
    const g=m.type==='D'?[...m.a,...m.b]:[m.a,m.b];
    assert(g.includes(m.reserva)); assert.notStrictEqual(m.reserva,AS); assert.notStrictEqual(m.reserva,E.INVITADO);
  }));
  // reserva: mínimo del contador dentro de cada partido
  a.matches.forEach(m=>{const g=[...m.a,...m.b].filter(p=>p!==AS&&p!==E.INVITADO);const min=Math.min(...g.map(p=>c.reservas[p]||0));assert.strictEqual(c.reservas[m.reserva]||0,min)});
  const sm=b.matches.find(m=>m.type==='S'); // singles: los de menos singles (Gastón/Yusefoff/Martín tienen 1)
  assert(![AS,'Fabian Aronowicz','Ariel Caire'].includes(sm.a)&&![AS,'Fabian Aronowicz','Ariel Caire'].includes(sm.b));
  a.notes.concat(b.notes).forEach(n=>{ if(/Se repite/.test(n)) repDom[n]=(repDom[n]||0)+1; });
}
console.log('OK invariantes 300 corridas; notas:',repDom);
// 3) tamaños 0..13
for(let n=0;n<=13;n++){
  const r=Array.from({length:n},(_,i)=>'P'+i);
  const o=E.drawSession({history:[],date:'2026-12-05',turno:'SAB_AM',roster:r,cfg:{samples:300}});
  const pl=players(o).filter(x=>x!==E.INVITADO);
  assert.deepStrictEqual(pl.sort(),r.slice().sort(),'n='+n);
  const ds=o.matches.filter(m=>m.type==='D').length, ss=o.matches.filter(m=>m.type==='S').length;
  console.log('n='+n,'dobles',ds,'singles',ss,'descansa',o.descansa.length);
}
// 4) nadie descansa dos veces el mismo finde (5 jugadores 3 turnos)
for(let i=0;i<200;i++){
  const r5=['A','B','C','D','E'];
  const o=E.drawWeekend({history:[],cfg:{samples:200},sessions:[{turno:'SAB_AM',date:'2026-12-05',roster:r5},{turno:'SAB_PM',date:'2026-12-05',roster:r5},{turno:'DOM_AM',date:'2026-12-06',roster:r5}]});
  const s=o.flatMap(x=>x.descansa); assert.strictEqual(new Set(s).size,s.length);
  // un turno por día para reservas
  const day5=o.filter(x=>x.date==='2026-12-05').flatMap(x=>x.matches.map(m=>m.reserva)); assert.strictEqual(new Set(day5).size,day5.length);
}
console.log('OK finde y reservas por día');
