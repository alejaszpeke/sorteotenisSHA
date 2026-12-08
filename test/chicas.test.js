/**
 * Tests del grupo "Chicas de tenis": altas con aprobación, celular nuevo, anotarse/bajarse, sorteos,
 * abuso (nombres repetidos, pedidos de más) y que el grupo de siempre (Hebraica) siga igual.
 */
const assert = require('assert');
const B = require('../apps-script/Code.gs'); const { seed } = require('../apps-script/Seed.gs');
const CFG = require('../web/config.json');
const AR = (iso, h, m = 0) => Date.parse(iso + 'T00:00:00Z') + (h + 3) * 3600e3 + m * 60e3;
const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
let now; B._setNow(() => new Date(now));
const GROUP = CFG.chicas.group;
const PIN = '2027';
const ok = (r, msg) => { assert(r && r.ok, (msg || '') + ' → ' + JSON.stringify(r && r.error)); return r; };
const no = (r, re, msg) => { assert(r && !r.ok, (msg || 'debería fallar') + ' → ' + JSON.stringify(r)); if (re) assert(re.test(r.error), 'error inesperado: ' + r.error); return r; };
let n = 0; const tok = () => 'tok' + (++n).toString().padStart(4, '0') + 'abcdefghijklmnop';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const mp = (m) => (m.type === 'D' ? m.a.concat(m.b) : [m.a, m.b]);

/** Proyecto nuevo de chicas: como Seed.gs generado por el build (sin jugadoras ni historial). */
function freshChicas() {
  const st = B._memStore(); B._setStore(st); B._setGroup(GROUP);
  // seed() del grupo aparte: no precarga a nadie (el build vacía SEED_PLAYERS/SEED_HISTORY)
  st.set('players', []);
  now = AR('2026-12-07', 13);   // lunes 7/12 13:00, ciclo del sábado 12/12
  return st;
}
const api = (req) => B.api(req);

// 1) Arranque: sin jugadoras, PIN 2027, nadie excluido de reservar, tema y textos del grupo
{
  const st = freshChicas();
  const b = ok(api({ action: 'bootstrap', tok: tok() }));
  assert.strictEqual(b.players.length, 0);
  assert.deepStrictEqual(b.group, { id: 'chicas', name: 'Chicas de tenis', fem: true, approval: true, theme: 'pink' });
  assert.strictEqual(b.me, null);
  assert(!api({ action: 'bootstrap', pin: '2026' }).isAdmin, 'el PIN 2026 de Hebraica no sirve acá');
  const a = ok(api({ action: 'bootstrap', pin: PIN }));
  assert(a.isAdmin && !a.cfg.defaultPin);
  assert.deepStrictEqual(B.getCfg().engine.noBooking, []);
  assert.deepStrictEqual(a.pending, { players: [], devices: [] });
  assert.strictEqual(st.get('init'), 1);
}
console.log('OK arranque del grupo');

// 2) Alta nueva: validaciones, pendiente, aprobación
{
  freshChicas();
  const t1 = tok();
  no(api({ action: 'join', name: 'Ana Pérez' }), /celular/, 'sin token');
  no(api({ action: 'join', name: 'Ana Pérez', tok: 'corto' }), /celular/);
  no(api({ action: 'join', name: 'An', tok: t1 }), /nombre/);
  no(api({ action: 'join', name: '<b>Ana</b>', tok: t1 }), /nombre/);
  no(api({ action: 'join', name: 'Invitada a conseguir'.replace('Invitada', 'Invitado'), tok: t1 }), /nombre/);
  no(api({ action: 'join', name: 'Ana Pérez', tok: t1, photo: 'data:text/html;base64,PHNjcmlwdD4=' }), /foto/);
  assert.strictEqual(B._S().get('players').length, 0, 'un error no deja el alta a medias');
  let b = ok(api({ action: 'join', name: '  Ana   Pérez ', tok: t1, photo: PNG }));
  assert.deepStrictEqual(b.me, { name: 'Ana Pérez', status: 'pending', isNew: true });
  assert.strictEqual(b.players.length, 0, 'una pendiente no aparece para las demás');
  assert(!b.photos['Ana Pérez'], 'ni su foto');
  // duplicados, sin importar mayúsculas, tildes ni espacios
  ['ana perez', 'ANA PÉREZ', 'Ána  Perez'].forEach((nm) => no(api({ action: 'join', name: nm, tok: tok() }), /Ya hay una jugadora/));
  no(api({ action: 'join', name: 'Otra Persona', tok: t1 }), /ya está registrado/, 'un celular, una usuaria');
  // pendiente: no puede anotarse ni cambiar foto
  no(api({ action: 'register', turno: 'SAB_AM', tok: t1 }), /aprobación/);
  no(api({ action: 'setPhoto', photo: PNG, tok: t1 }), /aprobación/);
  // solo la admin aprueba
  no(api({ action: 'approve', name: 'Ana Pérez', tok: t1 }), /admins/);
  const a = ok(api({ action: 'bootstrap', pin: PIN }));
  assert.deepStrictEqual(a.pending.players, ['Ana Pérez']);
  assert(a.photos['Ana Pérez'], 'la admin ve la foto para reconocerla');
  ok(api({ action: 'approve', name: 'Ana Pérez', pin: PIN }));
  no(api({ action: 'approve', name: 'Ana Pérez', pin: PIN }), /pendiente/);
  b = ok(api({ action: 'bootstrap', tok: t1 }));
  assert.deepStrictEqual(b.me, { name: 'Ana Pérez', status: 'ok', isNew: false });
  assert.deepStrictEqual(b.players.map((p) => p.name), ['Ana Pérez']);
  assert(!('phone' in b.players[0]));
}
console.log('OK alta con aprobación y nombres repetidos');

// 3) Anotarse y bajarse: cada una solo a sí misma
{
  freshChicas();
  const ta = tok(), tb = tok();
  ok(api({ action: 'join', name: 'Ana Pérez', tok: ta })); ok(api({ action: 'join', name: 'Bea Gómez', tok: tb }));
  ok(api({ action: 'approve', name: 'Ana Pérez', pin: PIN })); ok(api({ action: 'approve', name: 'Bea Gómez', pin: PIN }));
  let b = ok(api({ action: 'register', turno: 'SAB_AM', tok: ta, name: 'Bea Gómez' }));
  assert.deepStrictEqual(b.regs.SAB_AM, ['Ana Pérez'], 'el nombre lo pone el servidor según el celular');
  ok(api({ action: 'register', turno: 'SAB_AM', tok: ta }));
  assert.deepStrictEqual(api({ action: 'bootstrap' }).regs.SAB_AM, ['Ana Pérez'], 'doble toque no duplica');
  ok(api({ action: 'unregister', turno: 'SAB_AM', tok: tb }));
  assert.deepStrictEqual(api({ action: 'bootstrap' }).regs.SAB_AM, ['Ana Pérez'], 'Bea no puede bajar a Ana');
  no(api({ action: 'register', turno: 'SAB_AM', tok: tok() }), /registrate/, 'celular desconocido');
  no(api({ action: 'register', turno: 'DOM_PM', tok: ta }), /habilitado/);
  ok(api({ action: 'unregister', turno: 'SAB_AM', tok: ta }));
  assert.deepStrictEqual(api({ action: 'bootstrap' }).regs.SAB_AM, []);
  // newPlayer directo está cerrado para no-admins; la admin sí puede agregar (queda aprobada)
  no(api({ action: 'newPlayer', name: 'Colada Total', tok: tok() }), /Soy nueva/);
  ok(api({ action: 'newPlayer', name: 'Carla Ruiz', pin: PIN }));
  no(api({ action: 'newPlayer', name: 'carla ruiz', pin: PIN }), /Ya existe esa jugadora/);
  // la admin anota a otras (aprobadas o la invitada), nunca a una pendiente
  const tp = tok(); ok(api({ action: 'join', name: 'Pendiente Uno', tok: tp }));
  ok(api({ action: 'register', turno: 'SAB_PM', name: 'Carla Ruiz', pin: PIN }));
  ok(api({ action: 'register', turno: 'SAB_PM', name: 'Invitado a conseguir', pin: PIN }));
  no(api({ action: 'register', turno: 'SAB_PM', name: 'Pendiente Uno', pin: PIN }), /desconocida/);
  // cerrada la inscripción, una jugadora ya no se anota ni se baja
  ok(api({ action: 'register', turno: 'DOM_AM', tok: ta }));
  now = AR('2026-12-09', 22, 1);
  no(api({ action: 'unregister', turno: 'DOM_AM', tok: ta }), /cerrada/);
}
console.log('OK anotarse y bajarse');

// 4) Celular nuevo / datos borrados: "Ya estaba anotada" + aprobación, sin perder historial
{
  const st = freshChicas();
  const old = tok(), nuevo = tok(), intrusa = tok();
  ok(api({ action: 'join', name: 'Ana Pérez', tok: old })); ok(api({ action: 'approve', name: 'Ana Pérez', pin: PIN }));
  ok(api({ action: 'register', turno: 'SAB_AM', tok: old }));
  no(api({ action: 'claim', name: 'Nadie', tok: nuevo }), /No encontramos/);
  let b = ok(api({ action: 'claim', name: 'Ana Pérez', tok: nuevo }));
  assert.deepStrictEqual(b.me, { name: 'Ana Pérez', status: 'pending', isNew: false });
  no(api({ action: 'unregister', turno: 'SAB_AM', tok: nuevo }), /aprobación/, 'hasta que la aprueben no toca nada');
  ok(api({ action: 'claim', name: 'Ana Pérez', tok: intrusa }));
  const a = ok(api({ action: 'bootstrap', pin: PIN }));
  assert.strictEqual(a.pending.devices.length, 2);
  const [d1, d2] = a.pending.devices;
  ok(api({ action: 'approveDevice', tok: 'tokDeLaAdmin_xxxxxxxxxx', dtok: d1.tok, pin: PIN }));
  ok(api({ action: 'rejectDevice', tok: 'tokDeLaAdmin_xxxxxxxxxx', dtok: d2.tok, pin: PIN }));
  no(api({ action: 'rejectDevice', tok: 'tokDeLaAdmin_xxxxxxxxxx', dtok: d2.tok, pin: PIN }), /pendiente/);
  assert.strictEqual(api({ action: 'bootstrap', tok: nuevo }).me.status, 'ok');
  assert.strictEqual(api({ action: 'bootstrap', tok: intrusa }).me, null, 'el rechazado vuelve a la bienvenida');
  assert.strictEqual(api({ action: 'bootstrap', tok: old }).me.status, 'ok', 'el celular viejo sigue andando');
  ok(api({ action: 'unregister', turno: 'SAB_AM', tok: nuevo }));
  assert.deepStrictEqual(api({ action: 'bootstrap' }).regs.SAB_AM, [], 'desde el celular nuevo maneja su usuaria');
  no(api({ action: 'claim', name: 'Ana Pérez', tok: nuevo }), /ya está registrado/);
  // "Me equivoqué": cancela el pedido de celular, o borra el alta nueva entera
  const t3 = tok(); ok(api({ action: 'claim', name: 'Ana Pérez', tok: t3 }));
  b = ok(api({ action: 'forget', tok: t3 })); assert.strictEqual(b.me, null);
  const t4 = tok(); ok(api({ action: 'join', name: 'Typo Nombr', tok: t4 }));
  b = ok(api({ action: 'forget', tok: t4 })); assert.strictEqual(b.me, null);
  assert(!st.get('players').some((p) => p.name === 'Typo Nombr'), 'se borra el alta mal escrita');
  ok(api({ action: 'join', name: 'Typo Nombre', tok: t4 }), 'y puede volver a empezar');
  b = ok(api({ action: 'forget', tok: old })); assert.strictEqual(b.me.status, 'ok', 'forget no desloguea a una aprobada');
  // quitar a una jugadora borra también sus celulares
  ok(api({ action: 'removePlayer', name: 'Ana Pérez', pin: PIN }));
  assert.strictEqual(api({ action: 'bootstrap', tok: old }).me, null);
  assert(!Object.values(st.get('devices')).some((d) => d.n === 'Ana Pérez'));
  // rechazar un alta nueva la borra con foto y celular
  const t5 = tok(); ok(api({ action: 'join', name: 'No Conocida', tok: t5, photo: PNG }));
  ok(api({ action: 'reject', name: 'No Conocida', pin: PIN }));
  assert(!st.get('photo:No Conocida') && api({ action: 'bootstrap', tok: t5 }).me === null);
}
console.log('OK celular nuevo, me equivoqué, rechazos');

// 5) Abuso: muchas altas o pedidos con el link
{
  const st = freshChicas();
  for (let i = 0; i < 30; i++) ok(api({ action: 'join', name: 'Spam Persona ' + i, tok: tok() }));
  no(api({ action: 'join', name: 'Spam Persona 31', tok: tok() }), /muchas altas/);
  ok(api({ action: 'newPlayer', name: 'Real Jugadora', pin: PIN }));
  for (let i = 0; i < 30; i++) ok(api({ action: 'claim', name: 'Real Jugadora', tok: tok() }));
  no(api({ action: 'claim', name: 'Real Jugadora', tok: tok() }), /muchos pedidos/);
  st.keys('').forEach((k) => assert(B._utf8Len(JSON.stringify(st.get(k))) <= 9000, k + ' supera 9 KB'));
  // la admin limpia: rechaza todo
  const a = ok(api({ action: 'bootstrap', pin: PIN }));
  a.pending.players.forEach((nm) => ok(api({ action: 'reject', name: nm, pin: PIN })));
  a.pending.devices.forEach((d) => ok(api({ action: 'rejectDevice', tok: 'tokDeLaAdmin_xxxxxxxxxx', dtok: d.tok, pin: PIN })));
  const a2 = ok(api({ action: 'bootstrap', pin: PIN }));
  assert.deepStrictEqual(a2.pending, { players: [], devices: [] });
  assert.deepStrictEqual(a2.players.map((p) => p.name), ['Real Jugadora']);
}
console.log('OK abuso del link');

// 6) Temporada simulada: 14 jugadoras que entran de a poco, se anotan, se bajan, sorteos automáticos y manuales
{
  const st = freshChicas();
  let seedR = 7; const rnd = () => ((seedR = (seedR * 1103515245 + 12345) % 2147483648) / 2147483648);
  const names = ['Ana Pérez', 'Bea Gómez', 'Carla Ruiz', 'Dani López', 'Eli Martín', 'Flor Díaz', 'Gabi Sosa', 'Hebe Ríos', 'Inés Vega', 'Juli Paz', 'Karen Gil', 'Lu Torres', 'Mica Rey', 'Nati Luna'];
  const toks = {};
  let sat = '2026-12-12', maxBytes = 0, sinReserva = 0;
  for (let w = 0; w < 20; w++) {
    now = AR(addDays(sat, -5), 12, 5);
    // se suman 2 por semana hasta completar
    names.slice(0, Math.min(names.length, 4 + w * 2)).forEach((nm) => {
      if (toks[nm]) return;
      toks[nm] = tok(); ok(api({ action: 'join', name: nm, tok: toks[nm] })); ok(api({ action: 'approve', name: nm, pin: PIN }));
    });
    // alguna cambia de celular
    if (w === 5) { const nt = tok(); ok(api({ action: 'claim', name: 'Bea Gómez', tok: nt })); ok(api({ action: 'approveDevice', tok: 'tokDeLaAdmin_xxxxxxxxxx', dtok: api({ action: 'bootstrap', pin: PIN }).pending.devices[0].tok, pin: PIN })); toks['Bea Gómez'] = nt; }
    const act = Object.keys(toks);
    ['SAB_AM', 'SAB_PM', 'DOM_AM'].forEach((t) => act.forEach((nm) => { if (rnd() < 0.6) ok(api({ action: 'register', turno: t, tok: toks[nm] })); }));
    act.forEach((nm) => { if (rnd() < 0.15) ok(api({ action: 'unregister', turno: 'SAB_AM', tok: toks[nm] })); });
    now = AR(addDays(sat, -3), 22, 1);
    const b = ok(api({ action: 'bootstrap', tok: toks['Ana Pérez'] }));
    assert(b.drawn, 'semana ' + w + ': sorteo automático');
    if (w % 4 === 1 && b.results.length) {   // la admin reinicia un turno, suma a alguien y lo vuelve a sortear
      const tk = b.results[0].turno;
      ok(api({ action: 'resetTurno', turno: tk, pin: PIN }));
      act.slice(0, 6).forEach((nm) => ok(api({ action: 'register', turno: tk, name: nm, pin: PIN })));
      ok(api({ action: 'drawTurno', turno: tk, pin: PIN }));
    }
    const res = api({ action: 'bootstrap' });
    const byDate = {};
    res.results.forEach((r) => {
      const regs = res.regs[r.turno] || [];
      const inRes = r.matches.flatMap(mp).concat(r.descansa).filter((x) => x !== 'Invitado a conseguir');
      assert.strictEqual(new Set(inRes).size, inRes.length, 'nadie dos veces en un turno');
      inRes.forEach((x) => assert(regs.includes(x), x + ' no estaba anotada'));
      r.matches.forEach((m) => {
        if (m.reserva) { assert(m.reserva !== 'Invitado a conseguir'); (byDate[r.date] = byDate[r.date] || []).push(m.reserva); }
        else { const otros = res.results.filter((q) => q.date === r.date).flatMap((q) => q.matches.filter((mm) => mm !== m).map((mm) => mm.reserva)); assert(mp(m).every((x) => x === 'Invitado a conseguir' || otros.includes(x)), 'partido sin reserva y había quien: ' + JSON.stringify(m)); assert(r.notes.some((t) => /Nadie habilitado/.test(t)), 'falta el aviso para la admin'); sinReserva++; }
      });
    });
    Object.values(byDate).forEach((rs) => assert.strictEqual(new Set(rs).size, rs.length, 'dos reservas el mismo día'));
    maxBytes = Math.max(maxBytes, st.bytes());
    st.keys('').forEach((k) => assert(B._utf8Len(JSON.stringify(st.get(k))) <= 9000, k + ' supera 9 KB'));
    sat = addDays(sat, 7);
  }
  const cnt = ok(api({ action: 'bootstrap', pin: PIN })).counters.reservas;
  const vals = names.map((x) => cnt[x] || 0);
  console.log('  reservas por jugadora:', vals.join(' '), '| almacenamiento máx:', Math.round(maxBytes / 1024) + ' KB', '| partidos donde todas ya reservaban ese día:', sinReserva);
  assert(maxBytes < 500 * 1024);
}
console.log('OK temporada simulada (20 semanas)');

// 6b) La admin que también juega, desde su propio celular (con su token): se anota con el botón grande
//     y aprueba el celular nuevo de otra sin que su propio token pise el pedido
{
  freshChicas();
  const ta = tok(), tb = tok(), tb2 = tok();
  ok(api({ action: 'join', name: 'Ale Admin', tok: ta }));
  ok(api({ action: 'approve', name: 'Ale Admin', pin: PIN }));
  let r = ok(api({ action: 'register', turno: 'SAB_AM', tok: ta, pin: PIN }));   // sin name: usa la de este celular
  assert.deepStrictEqual(r.regs.SAB_AM, ['Ale Admin']);
  r = ok(api({ action: 'register', turno: 'SAB_AM', tok: ta, pin: PIN, name: 'Ale Admin' }));
  assert.deepStrictEqual(r.regs.SAB_AM, ['Ale Admin']);
  ok(api({ action: 'join', name: 'Bea', tok: tb })); ok(api({ action: 'approve', name: 'Bea', pin: PIN }));
  ok(api({ action: 'claim', name: 'Bea', tok: tb2 }));
  const pend = ok(api({ action: 'bootstrap', tok: ta, pin: PIN })).pending.devices;
  assert.strictEqual(pend.length, 1);
  ok(api({ action: 'approveDevice', tok: ta, dtok: pend[0].tok, pin: PIN }));
  assert.strictEqual(ok(api({ action: 'bootstrap', tok: tb2 })).me.status, 'ok');
  assert.strictEqual(ok(api({ action: 'bootstrap', tok: ta })).me.name, 'Ale Admin');
}
console.log('OK admin que también juega');

// 7) El grupo de siempre no cambia: sin aprobación, sin "join", PIN 2026, todos pueden elegir su nombre
{
  const st = B._memStore(); B._setStore(st); B._setGroup(null); seed(); st.set('cfg', { adminPins: ['1234'] }); st.set('init', 1);
  now = AR('2026-12-07', 13);
  const b = ok(api({ action: 'bootstrap', tok: tok() }));
  assert.strictEqual(b.group.approval, false); assert.strictEqual(b.group.fem, false); assert(!('me' in b)); assert(!('pending' in b));
  assert.strictEqual(b.players.length, 12);
  no(api({ action: 'join', name: 'Alguien Nuevo', tok: tok() }), /admins/);
  ok(api({ action: 'register', turno: 'SAB_AM', name: 'Ale Chueke' }));
  ok(api({ action: 'newPlayer', name: 'Jugador Nuevo' }));
  assert(ok(api({ action: 'bootstrap', pin: '1234' })).players.every((p) => !p.pending));
  assert.deepStrictEqual(B.getCfg().engine.noBooking || ['Ale Sz.'], ['Ale Sz.']);
  // y un proyecto nuevo de Hebraica sigue arrancando con 2026
  const st2 = B._memStore(); B._setStore(st2); api({ action: 'bootstrap' });
  assert.deepStrictEqual(st2.get('cfg').adminPins, ['2026']);
}
console.log('OK el grupo de siempre sigue igual');
B._setGroup(null);
console.log('OK chicas');
