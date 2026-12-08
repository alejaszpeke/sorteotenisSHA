/**
 * Tests de DEVELOPMENT.V2: sorteo más rápido (corte temprano), horario configurable y sortear un turno.
 */
const assert = require('assert');
const B = require('../apps-script/Code.gs'); const { seed } = require('../apps-script/Seed.gs'); const E = require('../apps-script/Engine.gs');
const AR = (iso, h, m = 0) => Date.parse(iso + 'T00:00:00Z') + (h + 3) * 3600e3 + m * 60e3;
let now; B._setNow(() => new Date(now));
function fresh() { const st = B._memStore(); B._setStore(st); seed(); st.set('cfg', { adminPins: ['1234'] }); st.set('init', 1); return st; }
const PIN = '1234';
const ok = (r, msg) => { assert(r && r.ok, (msg || '') + ' ' + JSON.stringify(r && r.error)); return r; };
const matchPlayers = (m) => (m.type === 'D' ? m.a.concat(m.b) : [m.a, m.b]);

// 1) Motor: corte temprano. Sin historial cualquier sorteo es óptimo → corta enseguida; con repeticiones forzadas sigue buscando.
{
  let calls = 0; const rng = () => { calls++; return Math.random(); };
  const roster = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const r = E.drawSession({ history: [], date: '2026-12-05', turno: 'SAB_AM', roster, rng });
  assert.strictEqual(r.matches.length, 2);
  assert(calls < 20000, 'debería cortar antes de las 20.000 muestras (' + calls + ' llamadas)');
  // Historial donde TODAS las parejas posibles de 4 jugadores ya jugaron: no hay óptimo 0, recorre todo.
  const h = [{ date: '2026-11-28', turno: 'SAB_AM', matches: [{ type: 'D', a: ['A', 'B'], b: ['C', 'D'] }] },
             { date: '2026-11-29', turno: 'DOM_AM', matches: [{ type: 'D', a: ['A', 'C'], b: ['B', 'D'] }] },
             { date: '2026-11-21', turno: 'SAB_AM', matches: [{ type: 'D', a: ['A', 'D'], b: ['B', 'C'] }] }];
  calls = 0;
  const r2 = E.drawSession({ history: h, date: '2026-12-05', turno: 'SAB_AM', roster: ['A', 'B', 'C', 'D'], rng });
  assert(calls >= 20000, 'sin óptimo 0 recorre todas las muestras');
  assert(r2.notes.some((n) => /Se repite/.test(n)));
  // El corte temprano no cambia la regla: si existe un sorteo sin repetir, siempre lo encuentra.
  for (let i = 0; i < 30; i++) {
    const hh = [{ date: '2026-11-28', turno: 'SAB_AM', matches: [{ type: 'D', a: ['A', 'B'], b: ['C', 'D'] }, { type: 'D', a: ['E', 'F'], b: ['G', 'H'] }] }];
    const x = E.drawSession({ history: hh, date: '2026-12-05', turno: 'SAB_AM', roster });
    assert(!x.notes.some((n) => /Se repite/.test(n)));
    x.matches.forEach((m) => [m.a, m.b].forEach((t) => assert(!['A||B', 'C||D', 'E||F', 'G||H'].includes(E._pairKey(t[0], t[1])))));
  }
}
console.log('OK motor: corte temprano');

// 2) Horario del sorteo configurable
{
  fresh(); now = AR('2026-11-30', 13);   // lunes 30/11 13:00, ciclo del sábado 5/12
  let b = ok(B.api({ action: 'bootstrap' }));
  assert.deepStrictEqual(b.status.schedule, { closeDow: 3, closeHour: 22, closeMin: 0 });
  assert.strictEqual(b.status.closeAt, AR('2026-12-02', 22));
  // solo admin
  assert(!B.api({ action: 'setSchedule', closeDow: 4, closeHour: 20 }).ok);
  // inválidos
  [[0, 20, 0], [6, 20, 0], [4, 24, 0], [4, -1, 0], [4, 20, 60], [4, 20.5, 0], ['x', 20, 0], [1, 11, 0], [1, 12, 0]].forEach(([d, h, m]) =>
    assert(!B.api({ action: 'setSchedule', closeDow: d, closeHour: h, closeMin: m, pin: PIN }).ok, 'debería rechazar ' + [d, h, m]));
  // jueves 20:30
  b = ok(B.api({ action: 'setSchedule', closeDow: 4, closeHour: 20, closeMin: 30, pin: PIN }));
  assert.deepStrictEqual(b.status.schedule, { closeDow: 4, closeHour: 20, closeMin: 30 });
  assert.strictEqual(b.status.closeAt, AR('2026-12-03', 20, 30));
  ['Ale Chueke', 'Ari Perlov', 'Diego Gradel', 'Ariel Caire'].forEach((n) => ok(B.api({ action: 'register', turno: 'SAB_AM', name: n })));
  now = AR('2026-12-02', 22, 5);        // miércoles 22:05: con el horario nuevo sigue abierto
  b = ok(B.api({ action: 'bootstrap' })); assert.strictEqual(b.status.state, 'open'); assert(!b.drawn);
  ok(B.api({ action: 'register', turno: 'SAB_AM', name: 'Gastón Perel' }), 'todavía se puede anotar');
  now = AR('2026-12-03', 20, 29);
  assert(!B.api({ action: 'bootstrap' }).drawn);
  now = AR('2026-12-03', 20, 31);       // jueves 20:31: primer acceso sortea
  b = ok(B.api({ action: 'bootstrap', pin: PIN }));
  assert(b.drawn && b.status.state === 'drawn' && b.results.length === 1);
  assert(typeof b.drawMs === 'number', 'el admin ve cuánto tardó el sorteo');
  // lunes 12:00 a mediodía se abre el ciclo siguiente igual que antes (no depende del horario de cierre)
  now = AR('2026-12-07', 12, 1);
  b = ok(B.api({ action: 'bootstrap' })); assert.strictEqual(b.status.saturday, '2026-12-12'); assert.strictEqual(b.status.closeAt, AR('2026-12-10', 20, 30));
  // lunes 18:00 es válido (después de que abre)
  ok(B.api({ action: 'setSchedule', closeDow: 1, closeHour: 18, pin: PIN }));
}
console.log('OK horario configurable');

// 3) Reiniciar un turno y volver a sortear SOLO ese turno
{
  const st = fresh(); now = AR('2026-11-30', 13);
  const all = B.api({ action: 'bootstrap' }).players.map((p) => p.name);
  const sab = all.slice(0, 9), dom = all.slice(3, 12);
  sab.forEach((n) => ok(B.api({ action: 'register', turno: 'SAB_AM', name: n })));
  all.slice(0, 5).forEach((n) => ok(B.api({ action: 'register', turno: 'SAB_PM', name: n })));
  dom.forEach((n) => ok(B.api({ action: 'register', turno: 'DOM_AM', name: n })));
  now = AR('2026-12-02', 22, 1);
  let b = ok(B.api({ action: 'bootstrap', pin: PIN }));
  assert(b.drawn && b.results.length === 3);
  const before = JSON.stringify(b.results.filter((r) => r.turno !== 'DOM_AM'));

  // solo admin, turno válido, con inscriptos
  assert(!B.api({ action: 'drawTurno', turno: 'DOM_AM' }).ok);
  assert(!B.api({ action: 'drawTurno', turno: 'XX', pin: PIN }).ok);
  assert(/habilitado/.test(B.api({ action: 'drawTurno', turno: 'DOM_PM', pin: PIN }).error));

  // reinicia DOM_AM: se borra resultado e inscriptos; el resto queda igual
  b = ok(B.api({ action: 'resetTurno', turno: 'DOM_AM', pin: PIN }));
  assert(!b.results.some((r) => r.turno === 'DOM_AM') && b.drawn);
  assert(/nadie anotado/.test(B.api({ action: 'drawTurno', turno: 'DOM_AM', pin: PIN }).error));
  // el admin vuelve a anotar (con el que faltaba) y sortea solo ese turno
  dom.concat(['Invitado a conseguir']).forEach((n) => ok(B.api({ action: 'register', turno: 'DOM_AM', name: n, pin: PIN })));
  b = ok(B.api({ action: 'drawTurno', turno: 'DOM_AM', pin: PIN }));
  assert.strictEqual(b.results.length, 3);
  assert.deepStrictEqual(b.results.map((r) => r.turno), ['SAB_AM', 'SAB_PM', 'DOM_AM'], 'resultados en orden');
  assert.strictEqual(JSON.stringify(b.results.filter((r) => r.turno !== 'DOM_AM')), before, 'los otros turnos no cambian');
  const dr = b.results.find((r) => r.turno === 'DOM_AM');
  const inDom = dr.matches.flatMap(matchPlayers).concat(dr.descansa);
  assert.strictEqual(new Set(inDom).size, 10); dom.forEach((n) => assert(inDom.includes(n)));
  // 10 jugadores = 2 dobles + 1 singles, nadie descansa
  assert.strictEqual(dr.matches.length, 3); assert.strictEqual(dr.descansa.length, 0);
  // reglas: nadie reserva dos veces el mismo día, ni Ale Sz. ni el invitado
  b.results.forEach((r) => r.matches.forEach((m) => assert(!['Ale Sz.', 'Invitado a conseguir'].includes(m.reserva))));
  ['2026-12-05', '2026-12-06'].forEach((d) => {
    const rs = b.results.filter((r) => r.date === d).flatMap((r) => r.matches.map((m) => m.reserva)).filter(Boolean);
    assert.strictEqual(new Set(rs).size, rs.length, 'reserva repetida el ' + d);
  });
  // el historial refleja el nuevo sorteo
  const h = B._allHistory().filter((x) => x.cycle === '2026-12-05');
  assert.strictEqual(h.length, 3); assert.deepStrictEqual(h.find((x) => x.turno === 'DOM_AM').matches, dr.matches);
  // re-sortear el mismo turno otra vez también funciona y sigue sin tocar los demás
  b = ok(B.api({ action: 'drawTurno', turno: 'DOM_AM', pin: PIN }));
  assert.strictEqual(JSON.stringify(b.results.filter((r) => r.turno !== 'DOM_AM')), before);
  assert(st.bytes() < 500 * 1024);
}
console.log('OK sortear un turno');

// 4) Descanso: quien ya descansó el sábado no vuelve a descansar en el turno re-sorteado (si se puede)
{
  for (let i = 0; i < 15; i++) {
    fresh(); now = AR('2026-11-30', 13);
    const all = B.api({ action: 'bootstrap' }).players.map((p) => p.name);
    all.slice(0, 5).forEach((n) => ok(B.api({ action: 'register', turno: 'SAB_AM', name: n })));
    now = AR('2026-12-02', 22, 1);
    let b = ok(B.api({ action: 'bootstrap', pin: PIN }));
    const rested = b.results[0].descansa[0]; assert(rested);
    // domingo: los mismos 5 → tiene que descansar otro
    all.slice(0, 5).forEach((n) => ok(B.api({ action: 'register', turno: 'DOM_AM', name: n, pin: PIN })));
    b = ok(B.api({ action: 'drawTurno', turno: 'DOM_AM', pin: PIN }));
    const d2 = b.results.find((r) => r.turno === 'DOM_AM').descansa[0];
    assert(d2 && d2 !== rested, 'descansa dos veces el mismo finde: ' + rested);
  }
}
console.log('OK descanso encadenado al sortear un turno');

// 5) Reiniciar el único turno sorteado después del cierre: no se vuelve a sortear solo todo
{
  fresh(); now = AR('2026-11-30', 13);
  const all = B.api({ action: 'bootstrap' }).players.map((p) => p.name);
  all.slice(0, 4).forEach((n) => ok(B.api({ action: 'register', turno: 'SAB_AM', name: n })));
  now = AR('2026-12-02', 22, 1);
  let b = ok(B.api({ action: 'bootstrap', pin: PIN })); assert(b.drawn);
  b = ok(B.api({ action: 'resetTurno', turno: 'SAB_AM', pin: PIN }));
  assert(!b.drawn && b.results.length === 0);
  all.slice(0, 6).forEach((n) => ok(B.api({ action: 'register', turno: 'SAB_AM', name: n, pin: PIN })));
  b = ok(B.api({ action: 'bootstrap' }));
  assert(!b.drawn, 'tick no debe sortear solo después de un reinicio manual');
  b = ok(B.api({ action: 'drawTurno', turno: 'SAB_AM', pin: PIN }));
  assert(b.drawn && b.results.length === 1 && b.results[0].matches.length === 2, 'seis = 1 dobles + 1 singles');
  // antes del cierre, el reinicio no frena el sorteo automático
  fresh(); now = AR('2026-11-30', 13);
  all.slice(0, 4).forEach((n) => ok(B.api({ action: 'register', turno: 'SAB_AM', name: n })));
  ok(B.api({ action: 'resetTurno', turno: 'SAB_PM', pin: PIN }));
  now = AR('2026-12-02', 22, 1);
  assert(ok(B.api({ action: 'bootstrap' })).drawn);
  // semana en pausa + horario movido a más tarde → vuelve el sorteo automático a la hora nueva
  ok(B.api({ action: 'resetWeek', pin: PIN }));
  all.slice(0, 4).forEach((n) => ok(B.api({ action: 'register', turno: 'SAB_AM', name: n, pin: PIN })));
  let b2 = ok(B.api({ action: 'bootstrap' })); assert(!b2.drawn && b2.status.paused);
  b2 = ok(B.api({ action: 'setSchedule', closeDow: 4, closeHour: 21, pin: PIN })); assert(!b2.status.paused && b2.status.state === 'open');
  now = AR('2026-12-03', 21, 1); assert(ok(B.api({ action: 'bootstrap' })).drawn);
}
console.log('OK reinicio de turno + sorteo manual');
console.log('OK v2');
