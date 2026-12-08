/**
 * Motor del sorteo — Grupo Tenis SHA.
 * JavaScript puro (corre en Apps Script y en Node). Sin dependencias.
 *
 * Reglas implementadas (las mismas que se usan a mano):
 *  - n jugadores: d = floor(n/4) dobles; resto 1 = 1 descansa; 2 = singles; 3 = singles + 1 descansa.
 *    Menos de 4 => se completa con "Invitado a conseguir" hasta 4 (si son 2 => singles; 0-1 => sin partido).
 *  - Regla 1: parejas con memoria. Se generan muchos sorteos al azar y se elige el que menos repite
 *    parejas de las últimas 4 semanas (ventana en días configurable).
 *  - Regla 2: descanso por contador. Descansa uno de los que MENOS descansaron. Mismo criterio para singles.
 *    Nadie descansa 2 veces el mismo fin de semana (si es posible).
 *  - Regla 3: reserva por turno. Un responsable por partido: el que menos reservó (sorteo solo entre empatados).
 *    Excluidos: organizadores (noBooking), "Invitado a conseguir", y quien ya reservó ese mismo día
 *    (la app de Hebraica no deja dos turnos el mismo día).
 */
var INVITADO = 'Invitado a conseguir';

var DEFAULT_CFG = {
  pairWindowDays: 28,
  descansoSince: '2026-08-13',
  singlesSince: '2026-10-10',
  reservaSince: '2026-11-07',
  samples: 20000,
  enoughOptimal: 300,
  noBooking: ['Ale Sz.']
};

var TURNOS = {
  SAB_AM: { label: 'Sábado Mañana', day: 'SAB', order: 1, theme: 'clay' },
  SAB_PM: { label: 'Sábado Tarde',  day: 'SAB', order: 2, theme: 'blue' },
  DOM_AM: { label: 'Domingo Mañana', day: 'DOM', order: 3, theme: 'grass' },
  DOM_PM: { label: 'Domingo Tarde',  day: 'DOM', order: 4, theme: 'grass' },
  LUN:    { label: 'Lunes',          day: 'LUN', order: 5, theme: 'clay' }
};

function _rand(rng) { return (rng || Math.random)(); }
function _shuffle(a, rng) {
  var b = a.slice();
  for (var i = b.length - 1; i > 0; i--) {
    var j = Math.floor(_rand(rng) * (i + 1));
    var t = b[i]; b[i] = b[j]; b[j] = t;
  }
  return b;
}
function _pairKey(a, b) { return [a, b].sort().join('||'); }
function _days(iso) { return Math.floor(Date.parse(iso + 'T00:00:00Z') / 86400000); }

/** Cuenta de lo que ya ocurrió, a partir del historial. */
function computeCounters(history, cfg) {
  var c = { descansos: {}, singles: {}, reservas: {} };
  (history || []).forEach(function (s) {
    if (s.date >= cfg.descansoSince) (s.descansa || []).forEach(function (n) { c.descansos[n] = (c.descansos[n] || 0) + 1; });
    (s.matches || []).forEach(function (m) {
      if (m.type === 'S' && s.date >= cfg.singlesSince) {
        [m.a, m.b].forEach(function (n) { c.singles[n] = (c.singles[n] || 0) + 1; });
      }
      if (m.reserva && s.date >= cfg.reservaSince) c.reservas[m.reserva] = (c.reservas[m.reserva] || 0) + 1;
    });
  });
  return c;
}

/** Parejas de dobles (pares clave => veces) dentro de la ventana previa a date. */
function pairsInWindow(history, date, cfg) {
  var limit = _days(date) - cfg.pairWindowDays, out = {};
  (history || []).forEach(function (s) {
    if (_days(s.date) < limit || s.date > date) return;
    (s.matches || []).forEach(function (m) {
      if (m.type !== 'D') return;
      [m.a, m.b].forEach(function (t) { var k = _pairKey(t[0], t[1]); out[k] = (out[k] || 0) + 1; });
    });
  });
  return out;
}

/** Los k jugadores con menor contador; empate al azar. */
function lowestK(players, cnt, k, rng) {
  var chosen = [];
  var levels = {};
  players.forEach(function (p) { levels[cnt[p] || 0] = 1; });
  var ls = Object.keys(levels).map(Number).sort(function (a, b) { return a - b; });
  for (var i = 0; i < ls.length && chosen.length < k; i++) {
    var g = _shuffle(players.filter(function (p) { return (cnt[p] || 0) === ls[i]; }), rng);
    chosen = chosen.concat(g.slice(0, k - chosen.length));
  }
  return chosen;
}

/** Cuántos partidos salen de n jugadores. */
function planFor(n) {
  if (n >= 4) {
    var d = Math.floor(n / 4), r = n - 4 * d;
    return { dobles: d, singles: (r === 2 || r === 3) ? 1 : 0, descansan: (r === 1 || r === 3) ? 1 : 0 };
  }
  if (n === 3) return { dobles: 1, singles: 0, descansan: 0, fill: 1 };
  if (n === 2) return { dobles: 0, singles: 1, descansan: 0 };
  return { dobles: 0, singles: 0, descansan: 0 };
}

/**
 * Sortea un turno.
 * ctx: { history, date:'YYYY-MM-DD', turno, roster:[nombres], cfg, rng, weekendDescansaron:[nombres], reservaronHoy:[nombres] }
 * Devuelve { turno, date, matches:[{type:'D',a:[x,y],b:[z,w],reserva}|{type:'S',a,b,reserva}], descansa:[...], notes:[...] }
 */
function drawSession(ctx) {
  var cfg = {}, k;
  for (k in DEFAULT_CFG) cfg[k] = DEFAULT_CFG[k];
  for (k in (ctx.cfg || {})) cfg[k] = ctx.cfg[k];
  var rng = ctx.rng, notes = [];
  var roster = [], seen = {};
  (ctx.roster || []).forEach(function (n) { if (!seen[n]) { seen[n] = 1; roster.push(n); } });
  var plan = planFor(roster.length);
  if (plan.fill) { roster.push(INVITADO); notes.push('Menos de 4 confirmados: se completa con "' + INVITADO + '".'); }
  if (roster.length < 2) {
    return { turno: ctx.turno, date: ctx.date, matches: [], descansa: [], sinPartido: roster, notes: ['Sin jugadores suficientes para armar partido.'] };
  }
  var cnt = computeCounters(ctx.history, cfg);
  var win = pairsInWindow(ctx.history, ctx.date, cfg);
  var already = {};
  (ctx.weekendDescansaron || []).forEach(function (n) { already[n] = 1; });

  var best = null, bests = [];
  var N = cfg.samples;
  for (var s = 0; s < N; s++) {
    var rest = roster.slice(), sit = [], sing = null;
    if (plan.descansan) {
      var pool = rest.filter(function (p) { return p !== INVITADO && !already[p]; });
      if (!pool.length) pool = rest.filter(function (p) { return p !== INVITADO; });
      sit = lowestK(pool, cnt.descansos, 1, rng);
      rest = rest.filter(function (p) { return sit.indexOf(p) < 0; });
    }
    if (plan.singles) {
      var sp = rest.filter(function (p) { return p !== INVITADO; });
      sing = lowestK(sp, cnt.singles, 2, rng);
      rest = rest.filter(function (p) { return sing.indexOf(p) < 0; });
    }
    if (roster.length === 2) { sing = roster.slice(); rest = []; }
    var sh = _shuffle(rest, rng), teams = [];
    for (var i = 0; i + 1 < sh.length; i += 2) teams.push([sh[i], sh[i + 1]]);
    var score = 0;
    teams.forEach(function (t) { score += win[_pairKey(t[0], t[1])] || 0; });
    if (best === null || score < best) { best = score; bests = [{ sit: sit, sing: sing, teams: teams }]; }
    else if (score === best) bests.push({ sit: sit, sing: sing, teams: teams });
    // Corte temprano: ya hay suficientes sorteos sin ninguna pareja repetida (el óptimo posible).
    // Las muestras son independientes, así que elegir entre estas es igual de aleatorio que entre todas.
    if (best === 0 && bests.length >= cfg.enoughOptimal) break;
  }
  var pick = bests[Math.floor(_rand(rng) * bests.length)];
  if (best > 0) notes.push('Se repite ' + best + ' pareja(s) de las últimas semanas (era inevitable con estos jugadores).');

  // Reservas
  var reservaron = {};
  (ctx.reservaronHoy || []).forEach(function (n) { reservaron[n] = 1; });
  var nb = {};
  cfg.noBooking.forEach(function (n) { nb[n] = 1; });
  var running = {};
  for (k in cnt.reservas) running[k] = cnt.reservas[k];
  function reserve(group, label) {
    var el = group.filter(function (p) { return p !== INVITADO && !nb[p] && !reservaron[p]; });
    if (!el.length) { notes.push('Nadie habilitado para reservar ' + label + ': que decida un admin.'); return null; }
    var r = lowestK(el, running, 1, rng)[0];
    running[r] = (running[r] || 0) + 1; reservaron[r] = 1;
    return r;
  }
  var matches = [];
  for (var m = 0; m + 1 < pick.teams.length; m += 2) {
    var a = pick.teams[m], b = pick.teams[m + 1];
    matches.push({ type: 'D', a: a, b: b, reserva: reserve(a.concat(b), 'el partido ' + (matches.length + 1)) });
  }
  if (pick.sing) matches.push({ type: 'S', a: pick.sing[0], b: pick.sing[1], reserva: reserve(pick.sing, 'el singles') });
  return { turno: ctx.turno, date: ctx.date, matches: matches, descansa: pick.sit, notes: notes };
}

/** Sortea varios turnos de un fin de semana en orden y encadena contadores. */
function drawWeekend(ctx) {
  // ctx: { history, sessions:[{turno,date,roster}], cfg, rng }
  var hist = (ctx.history || []).slice(), out = [], descansaron = [];
  var sessions = ctx.sessions.slice().sort(function (x, y) {
    return (x.date + TURNOS[x.turno].order).localeCompare(y.date + TURNOS[y.turno].order);
  });
  sessions.forEach(function (ses) {
    var reservaronHoy = [];
    hist.forEach(function (h) { if (h.date === ses.date) (h.matches || []).forEach(function (m) { if (m.reserva) reservaronHoy.push(m.reserva); }); });
    var r = drawSession({ history: hist, date: ses.date, turno: ses.turno, roster: ses.roster, cfg: ctx.cfg, rng: ctx.rng,
                          weekendDescansaron: descansaron, reservaronHoy: reservaronHoy });
    out.push(r);
    r.descansa.forEach(function (n) { descansaron.push(n); });
    hist.push({ date: r.date, turno: r.turno, matches: r.matches, descansa: r.descansa });
  });
  return out;
}

if (typeof module !== 'undefined') module.exports = { drawSession: drawSession, drawWeekend: drawWeekend, computeCounters: computeCounters, pairsInWindow: pairsInWindow, planFor: planFor, lowestK: lowestK, _pairKey: _pairKey, INVITADO: INVITADO, TURNOS: TURNOS, DEFAULT_CFG: DEFAULT_CFG };
