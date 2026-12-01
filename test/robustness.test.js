/**
 * Tests de robustez: validaciones, límites de almacenamiento, PIN, privacidad y una temporada simulada completa.
 * Cada bloque usa un almacén nuevo con los mismos límites que Script Properties (9 KB por valor).
 */
const assert = require('assert');
const B = require('../apps-script/Code.gs'); const { seed } = require('../apps-script/Seed.gs'); const E = require('../apps-script/Engine.gs');
const AR = (iso, h, m = 0) => Date.parse(iso + 'T00:00:00Z') + (h + 3) * 3600e3 + m * 60e3;
let now; B._setNow(() => new Date(now));
const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
function fresh(pins) { const st = B._memStore(); B._setStore(st); seed(); if (pins) st.set('cfg', { adminPins: pins }); st.set('init', 1); return st; }
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

// 1) bytes UTF-8 y límite por valor
assert.strictEqual(B._utf8Len('abc'), 3); assert.strictEqual(B._utf8Len('Gastón'), 7); assert.strictEqual(B._utf8Len('€'), 3); assert.strictEqual(B._utf8Len('🎾'), 4);
{
  const st = fresh(); const s = 'ó'.repeat(4600);   // 4602 caracteres JSON pero ~9200 bytes
  assert.throws(() => st.set('x', s), /demasiado grande/, 'el límite es en bytes, no en caracteres');
  st.set('y', 'a'.repeat(8990));
}
console.log('OK bytes y límite por valor');

// 2) validaciones de imágenes y fechas
assert(B._validImage(PNG, 8000) && B._validImage(JPG, 8000));
['', 'hola', 'https://x.com/a.png', 'data:text/html;base64,PHNjcmlwdD4=', 'data:image/svg+xml;base64,PHN2Zz4=', PNG + '")', 'data:image/png;base64,' + 'A'.repeat(9000)]
  .forEach((s) => assert(!B._validImage(s, 8000), 'debería rechazar: ' + s.slice(0, 40)));
assert(B._validIso('2026-12-07') && !B._validIso('2026-02-30') && !B._validIso('7/12/2026') && !B._validIso('') && !B._validIso(undefined));
console.log('OK validaciones');

// 2b) pedidos JSON de la versión web (doPost / doGet ?q=)
assert.deepStrictEqual(B._parseReq({ postData: { contents: '{"action":"bootstrap"}' } }), { action: 'bootstrap' });
assert.deepStrictEqual(B._parseReq({ parameter: { q: '{"action":"bootstrap"}' } }), { action: 'bootstrap' });
assert.deepStrictEqual(B._parseReq({}), {}); assert.deepStrictEqual(B._parseReq(undefined), {});
assert.deepStrictEqual(B._parseReq({ postData: { contents: '[1,2]' } }), {}); assert.deepStrictEqual(B._parseReq({ postData: { contents: 'null' } }), {});
assert.throws(() => B._parseReq({ postData: { contents: 'no es json' } }));
assert.throws(() => B._parseReq({ postData: { contents: 'x'.repeat(70000) } }), /grande/);
console.log('OK pedidos web');

// 3) API: alta de jugador, fotos, privacidad, día extra
{
  fresh(['1234']); now = AR('2026-11-30', 13);
  let r = B.api({ action: 'newPlayer', name: 'Con Foto Mala', photo: 'https://x.com/a.png' });
  assert(!r.ok); assert(!B.api({ action: 'bootstrap' }).players.some((p) => p.name === 'Con Foto Mala'), 'no debe quedar creado a medias');
  assert(B.api({ action: 'newPlayer', name: 'Con  Foto   Buena', phone: '11 5555 0000', photo: JPG }).ok);
  r = B.api({ action: 'bootstrap' });
  assert(r.players.some((p) => p.name === 'Con Foto Buena'), 'normaliza espacios'); assert.strictEqual(r.photos['Con Foto Buena'], JPG);
  assert(!B.api({ action: 'newPlayer', name: 'con foto buena' }).ok, 'duplicado sin importar mayúsculas');
  assert(!B.api({ action: 'newPlayer', name: 'ab' }).ok); assert(!B.api({ action: 'newPlayer', name: E.INVITADO }).ok);
  assert(r.players.every((p) => !('phone' in p)), 'los teléfonos no se exponen sin PIN');
  assert(B.api({ action: 'bootstrap', pin: '1234' }).players.some((p) => p.phone === '11 5555 0000'), 'el admin sí los ve');
  assert(!B.api({ action: 'setPhoto', name: 'Ale Chueke', photo: 'url(x)' }).ok);
  assert(!B.api({ action: 'setPhoto', name: 'No Existe', photo: JPG }).ok);
  assert(B.api({ action: 'setPhoto', name: 'Ale Chueke', photo: JPG }).ok);
  // día extra (LUN): fecha real y dentro de la semana del ciclo (sábado 5/12)
  assert(!B.api({ action: 'setTurno', turno: 'LUN', enabled: true, date: 'cualquier cosa', pin: '1234' }).ok);
  assert(!B.api({ action: 'setTurno', turno: 'LUN', enabled: true, date: '2027-01-01', pin: '1234' }).ok);
  assert(!B.api({ action: 'setTurno', turno: 'LUN', enabled: true, date: '2026-12-08', pin: '1234' }).ok, 'martes siguiente: ya es otro ciclo');
  assert(B.api({ action: 'setTurno', turno: 'LUN', enabled: true, date: '2026-12-04', pin: '1234' }).turnos.LUN.date === '2026-12-04', 'viernes feriado');
  assert(B.api({ action: 'setTurno', turno: 'LUN', enabled: true, date: '2026-12-07', pin: '1234' }).turnos.LUN.date === '2026-12-07');
  assert(!B.api({ action: 'register', turno: 'NOPE', name: 'Ale Chueke' }).ok);
  assert(!B.api({ action: 'algoRaro', pin: '1234' }).ok);
  assert(!B.api(null).ok, 'request vacío no rompe');
}
console.log('OK API: altas, fotos, privacidad, día extra');

// 4) PIN: el inicial 2026 se puede reemplazar y deja de funcionar
{
  const st = B._memStore(); B._setStore(st); now = AR('2026-11-30', 13);
  let r = B.api({ action: 'bootstrap', pin: '2026' }); assert(r.isAdmin && r.cfg.defaultPin, 'arranca con 2026 y lo avisa');
  assert(r.storage && r.storage.bytes > 0 && r.storage.max === 500 * 1024);
  assert(!B.api({ action: 'changePin', newPin: '5678' }).ok, 'solo admin');
  assert(!B.api({ action: 'changePin', newPin: '12', pin: '2026' }).ok);
  assert(!B.api({ action: 'changePin', newPin: '2026', pin: '2026' }).ok);
  r = B.api({ action: 'changePin', newPin: '5678', pin: '2026' }); assert(r.ok && r.isAdmin && !r.cfg.defaultPin);
  assert(!B.api({ action: 'bootstrap', pin: '2026' }).isAdmin, '2026 quedó dado de baja');
  assert(B.api({ action: 'bootstrap', pin: '5678' }).isAdmin);
  assert(B.api({ action: 'addAdmin', newPin: '9999', pin: '5678' }).cfg.adminCount === 2);
  assert.strictEqual(B.setup().indexOf('ok'), 0, 'setup() idempotente'); assert(!B.api({ action: 'bootstrap', pin: '2026' }).isAdmin, 'setup no reinstala 2026');
}
console.log('OK PIN');

// 5) Temporada simulada: 40 fines de semana con inscripciones al azar, sorteo automático y fotos reales.
{
  const st = fresh(['1234']); const PH = require('../assets/photos_small.json');
  Object.keys(PH).forEach((n) => st.set('photo:' + n, PH[n]));
  st.set('logo', require('fs').readFileSync(__dirname + '/../assets/logo_b64.txt', 'utf8').trim());
  st.set('cfg', { adminPins: ['1234'], engine: { samples: 1500 } });   // menos muestras: el test corre rápido
  let seedR = 7; const rnd = () => ((seedR = (seedR * 1103515245 + 12345) % 2147483648) / 2147483648);
  const names = B.api({ action: 'bootstrap' }).players.map((p) => p.name);
  const pick = (k) => names.slice().sort(() => rnd() - 0.5).slice(0, k);
  let sat = '2026-12-05', maxBytes = 0, draws = 0;
  for (let w = 0; w < 40; w++, sat = addDays(sat, 7)) {
    now = AR(addDays(sat, -5), 12, 30);
    let r = B.api({ action: 'bootstrap' }); assert.strictEqual(r.status.saturday, sat); assert.strictEqual(r.status.state, 'open');
    const extra = w % 4 === 0;
    if (extra) assert(B.api({ action: 'setTurno', turno: 'DOM_PM', enabled: true, pin: '1234' }).ok);
    const turnos = ['SAB_AM', 'SAB_PM', 'DOM_AM'].concat(extra ? ['DOM_PM'] : []);
    const rosters = {};
    turnos.forEach((t) => { rosters[t] = pick(Math.floor(rnd() * 13)); rosters[t].forEach((n) => assert(B.api({ action: 'register', turno: t, name: n }).ok)); });
    now = AR(addDays(sat, -3), 22, 1);                            // miércoles 22:01: primer acceso sortea
    r = B.api({ action: 'bootstrap' }); assert(r.drawn, 'sorteo automático semana ' + w); draws++;
    assert(!B.api({ action: 'register', turno: 'SAB_AM', name: names[0] }).ok, 'cerrado para no-admin');
    const restWeekend = [];
    r.results.forEach((res) => {
      const roster = rosters[res.turno]; assert(roster && roster.length > 0);
      const seen = [];
      res.matches.forEach((m) => {
        const g = m.type === 'D' ? m.a.concat(m.b) : [m.a, m.b]; seen.push(...g);
        if (m.reserva !== null) { assert(g.includes(m.reserva)); assert.notStrictEqual(m.reserva, 'Ale Sz.'); assert.notStrictEqual(m.reserva, E.INVITADO); }
      });
      seen.push(...res.descansa, ...(res.sinPartido || []));
      assert.deepStrictEqual(seen.filter((n) => n !== E.INVITADO).sort(), roster.slice().sort(), 'cada inscripto aparece una sola vez (' + res.turno + ')');
      restWeekend.push(...res.descansa);
    });
    ['SAB', 'DOM'].forEach((d) => {
      const date = d === 'SAB' ? sat : addDays(sat, 1);
      const rs = r.results.filter((x) => x.date === date).flatMap((x) => x.matches.map((m) => m.reserva)).filter(Boolean);
      assert.strictEqual(new Set(rs).size, rs.length, 'nadie reserva 2 veces el mismo día');
    });
    const sz = st.bytes(); maxBytes = Math.max(maxBytes, sz);
    assert(sz < 500 * 1024, 'semana ' + w + ': ' + sz + ' bytes supera 500 KB');
    st.keys('').forEach((k) => assert(B._utf8Len(JSON.stringify(st.get(k))) <= 9000, k + ' supera 9 KB'));
  }
  const cycles = st.keys('cycle:').length;
  assert(cycles <= 14, 'se podan los ciclos viejos (hay ' + cycles + ')');
  assert(B._allHistory().length > 20 * 3, 'el historial se conserva');
  // reparto de reservas: con el tiempo nadie queda muy por encima del resto
  now = AR(addDays(sat, -5), 13);
  const cnt = B.api({ action: 'bootstrap', pin: '1234' }).counters.reservas;
  const vals = names.filter((n) => n !== 'Ale Sz.').map((n) => cnt[n] || 0);
  console.log('  reservas por jugador:', vals.join(' '), '| almacenamiento máx:', Math.round(maxBytes / 1024) + ' KB', '| ciclos guardados:', cycles);
  assert(Math.max(...vals) - Math.min(...vals) <= 6, 'reservas razonablemente parejas');
  assert.strictEqual(B.api({ action: 'bootstrap', pin: '1234' }).counters.reservas['Ale Sz.'] || 0, 0);
}
console.log('OK temporada simulada (40 fines de semana)');

// 6) Tiempo de un sorteo real (20.000 muestras) en el peor caso: 5 turnos de 13
{
  fresh(['1234']); now = AR('2026-11-30', 13);
  ['DOM_PM', 'LUN'].forEach((t) => B.api({ action: 'setTurno', turno: t, enabled: true, pin: '1234' }));
  const names = B.api({ action: 'bootstrap' }).players.map((p) => p.name).concat([]);
  B.api({ action: 'newPlayer', name: 'Jugador Trece' }); names.push('Jugador Trece');
  ['SAB_AM', 'SAB_PM', 'DOM_AM', 'DOM_PM', 'LUN'].forEach((t) => names.forEach((n) => B.api({ action: 'register', turno: t, name: n })));
  const t0 = Date.now(); const r = B.api({ action: 'drawNow', pin: '1234' }); const ms = Date.now() - t0;
  assert(r.ok && r.results.length === 5);
  console.log('  sorteo completo 5x13 con 20.000 muestras: ' + ms + ' ms en Node (Apps Script es ~5-10x más lento)');
  assert(ms < 15000);
}
console.log('OK robustez');
