/**
 * Backend — Grupo Tenis SHA (Google Apps Script).
 * SIN PERMISOS: guarda todo en las propiedades internas del script (PropertiesService),
 * no usa planillas, disparadores ni mail. El sorteo se hace solo, al primer ingreso después del cierre.
 */
var AR_OFFSET_H = 3; // Argentina = UTC-3 todo el año
var DEFAULT_APP_CFG = {
  openDow: 1, openHour: 12,          // abre lunes 12:00
  closeDow: 3, closeHour: 22, closeMin: 0, // cierra y sortea miércoles 22:00 (el admin lo cambia con setSchedule)
  adminPins: [],
  engine: {}                          // overrides del motor (ver Engine.gs DEFAULT_CFG)
};

// Motor (Engine.gs): en Apps Script comparte el ámbito global; en Node se importa.
var TURNOS, drawWeekend, drawSession, computeCounters, DEFAULT_CFG, INVITADO, pairsInWindow, lowestK, _pairKey;
if (typeof module !== 'undefined') { var E_ = require('./Engine.gs'); TURNOS = E_.TURNOS; drawWeekend = E_.drawWeekend; drawSession = E_.drawSession; computeCounters = E_.computeCounters; DEFAULT_CFG = E_.DEFAULT_CFG; INVITADO = E_.INVITADO; pairsInWindow = E_.pairsInWindow; lowestK = E_.lowestK; _pairKey = E_._pairKey; }

/* ---------- almacenamiento ---------- */
var MAX_VALUE_BYTES = 9000;  // Script Properties: ~9 KB por valor (en bytes UTF-8, no caracteres)
var MAX_TOTAL_BYTES = 500 * 1024;
var KEEP_CYCLE_DAYS = 84;    // los ciclos viejos (cycle:*) se borran a las 12 semanas; el historial (hist:*) se conserva
/** Largo en bytes UTF-8 (las tildes ocupan 2 bytes: "Gastón" = 7). */
function _utf8Len(s) {
  var n = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) n += 1; else if (c < 0x800) n += 2;
    else if (c >= 0xD800 && c <= 0xDBFF) { n += 4; i++; } else n += 3;
  }
  return n;
}
/** Envuelve un almacén clave→string con la misma semántica (y límites) que Script Properties. */
function _wrapStore(data, put, remove) {
  return {
    keys: function (prefix) { return Object.keys(data).filter(function (k) { return k.indexOf(prefix || '') === 0; }); },
    get: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? JSON.parse(data[k]) : null; },
    set: function (k, v) {
      var s = JSON.stringify(v);
      if (_utf8Len(s) > MAX_VALUE_BYTES) throw new Error('Dato demasiado grande: ' + k);
      put(k, s); data[k] = s;
    },
    del: function (k) { remove(k); delete data[k]; },
    bytes: function () { var n = 0; Object.keys(data).forEach(function (k) { n += _utf8Len(k) + _utf8Len(data[k]); }); return n; }
  };
}
var Store = null;           // los tests lo reemplazan por _memStore()
var _reqStore = null;       // en Apps Script: se lee Script Properties UNA vez por pedido (antes se releía en cada acceso)
function _gasStore() {
  var props = PropertiesService.getScriptProperties();
  return _wrapStore(props.getProperties(), function (k, s) { props.setProperty(k, s); }, function (k) { props.deleteProperty(k); });
}
/** Almacén en memoria para tests y servidor local, con los mismos límites que producción. */
function _memStore() { return _wrapStore({}, function () {}, function () {}); }
function _S() { return Store || _reqStore || _gasStore(); }
function _now() { return (typeof NOW_OVERRIDE !== 'undefined' && NOW_OVERRIDE) ? NOW_OVERRIDE() : new Date(); }

/* ---------- fechas (hora Argentina) ---------- */
function _pad(n) { return (n < 10 ? '0' : '') + n; }
function _isoOf(ms) { var t = new Date(ms); return t.getUTCFullYear() + '-' + _pad(t.getUTCMonth() + 1) + '-' + _pad(t.getUTCDate()); }
/** instante (ms UTC) de "YYYY-MM-DD hh:00" hora Argentina */
function _arToMs(iso, hour, min) { var p = iso.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2], hour + AR_OFFSET_H, min || 0, 0); }
function _addDays(iso, n) { var p = iso.split('-'); return _isoOf(Date.UTC(+p[0], +p[1] - 1, +p[2]) + n * 86400000); }
function _arDate(ms) { return _isoOf(ms - AR_OFFSET_H * 3600000); }
function _dow(iso) { var p = iso.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay(); }

function getCfg() {
  var c = _S().get('cfg') || {}, out = {}, k;
  for (k in DEFAULT_APP_CFG) out[k] = DEFAULT_APP_CFG[k];
  for (k in c) out[k] = c[k];
  return out;
}

/** Ciclo vigente: sábado S tal que abre (lunes -5d 12:00) <= ahora < (S+2d 12:00). */
function cycleTimes(S, cfg) {
  // S es sábado. Abre el día openDow (lunes = 5 días antes) y cierra el día closeDow (miércoles = 3 días antes).
  var back = function (dow) { var n = (6 - dow + 7) % 7; return n === 0 ? 7 : n; };
  return { openAt: _arToMs(_addDays(S, -back(cfg.openDow)), cfg.openHour),
           closeAt: _arToMs(_addDays(S, -back(cfg.closeDow)), cfg.closeHour, cfg.closeMin),
           endAt: _arToMs(_addDays(S, 2), cfg.openHour) };
}
function currentSaturday(nowMs, cfg) {
  var today = _arDate(nowMs);
  for (var off = -9; off <= 14; off++) {
    var d = _addDays(today, off);
    if (_dow(d) !== 6) continue;
    var t = cycleTimes(d, cfg);
    if (nowMs >= t.openAt && nowMs < t.endAt) return d;
  }
  return null;
}

/* ---------- datos ---------- */
function _loadCycle(S) {
  var c = _S().get('cycle:' + S);
  if (c) return c;
  return { saturday: S, turnos: { SAB_AM: { enabled: true }, SAB_PM: { enabled: true }, DOM_AM: { enabled: true }, DOM_PM: { enabled: false }, LUN: { enabled: false, date: _addDays(S, 2) } }, regs: {}, drawn: false, results: [] };
}
function _saveCycle(c) { _S().set('cycle:' + c.saturday, c); }
function _turnoDate(c, key) {
  var d = TURNOS[key].day;
  if (key === 'LUN') return (c.turnos.LUN && c.turnos.LUN.date) || _addDays(c.saturday, 2);
  return d === 'SAB' ? c.saturday : _addDays(c.saturday, 1);
}
function _allHistory() {
  var S = _S(), out = [];
  S.keys('hist:').forEach(function (k) { out = out.concat(S.get(k) || []); });
  out.sort(function (a, b) { return (a.date + (TURNOS[a.turno] ? TURNOS[a.turno].order : 0)).localeCompare(b.date + (TURNOS[b.turno] ? TURNOS[b.turno].order : 0)); });
  return out;
}
function _saveHistory(all) {
  var S = _S(), by = {};
  all.forEach(function (r) { var k = 'hist:' + r.date; (by[k] = by[k] || []).push(r); });
  S.keys('hist:').forEach(function (k) { if (!by[k]) S.del(k); });
  Object.keys(by).forEach(function (k) { S.set(k, by[k]); });
}
function _players() { return _S().get('players') || []; }

/* ---------- validaciones ---------- */
var IMG_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/]+={0,2}$/;
/** Foto/logo: solo data-URL de imagen en base64 (nada de URLs externas ni texto arbitrario) y dentro del tamaño. */
function _validImage(s, max) { s = String(s || ''); return s.length > 0 && s.length <= max && IMG_RE.test(s); }
/** Fecha ISO real (YYYY-MM-DD). */
function _validIso(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  var p = s.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  return d.getUTCFullYear() === +p[0] && d.getUTCMonth() === +p[1] - 1 && d.getUTCDate() === +p[2];
}
/** Borra ciclos (cycle:*) de más de KEEP_CYCLE_DAYS para no llenar los 500 KB. El historial queda intacto. */
function _pruneCycles(S) {
  var limit = _addDays(S, -KEEP_CYCLE_DAYS), st = _S(), n = 0;
  st.keys('cycle:').forEach(function (k) { if (k.slice(6) < limit) { st.del(k); n++; } });
  return n;
}

/* ---------- sorteo ---------- */
function _resultOf(r) {
  return { turno: r.turno, label: TURNOS[r.turno].label, theme: TURNOS[r.turno].theme, date: r.date, matches: r.matches, descansa: r.descansa, sinPartido: r.sinPartido || [], notes: r.notes };
}
function _sortResults(rs) {
  return rs.sort(function (a, b) { return (a.date + TURNOS[a.turno].order).localeCompare(b.date + TURNOS[b.turno].order); });
}
/**
 * Admin: sortea (o re-sortea) UN turno, sin tocar los demás. Respeta las mismas reglas que el sorteo completo:
 * cuenta lo ya sorteado ese fin de semana (descansos, reservas del mismo día, parejas).
 */
function drawTurno(c, key, rng) {
  var t0 = Date.now(), cfg = getCfg(), roster = (c.regs[key] || []).slice();
  var others = (c.results || []).filter(function (r) { return r.turno !== key; });
  var date = _turnoDate(c, key), desc = [], resHoy = [];
  others.forEach(function (r) {
    desc = desc.concat(r.descansa || []);
    if (r.date === date) r.matches.forEach(function (m) { if (m.reserva) resHoy.push(m.reserva); });
  });
  var hist = _allHistory().filter(function (h) { return h.cycle !== c.saturday; })
    .concat(others.map(function (r) { return { date: r.date, turno: r.turno, matches: r.matches, descansa: r.descansa }; }));
  var r = drawSession({ history: hist, date: date, turno: key, roster: roster, cfg: cfg.engine, rng: rng, weekendDescansaron: desc, reservaronHoy: resHoy });
  c.results = _sortResults(others.concat([_resultOf(r)]));
  c.drawn = true; c.drawnAt = _now().getTime(); c.drawMs = Date.now() - t0; delete c.noAuto;
  _persistCycle(c);
  return c;
}
function drawCycle(S, rng) {
  var t0 = Date.now(), cfg = getCfg(), c = _loadCycle(S), hist = _allHistory().filter(function (h) { return h.cycle !== S; });
  var sessions = [];
  Object.keys(TURNOS).forEach(function (key) {
    var t = c.turnos[key] || {};
    var roster = c.regs[key] || [];
    if (t.enabled && roster.length > 0) sessions.push({ turno: key, date: _turnoDate(c, key), roster: roster.slice() });
  });
  var res = drawWeekend({ history: hist, sessions: sessions, cfg: cfg.engine, rng: rng });
  c.results = res.map(_resultOf);
  c.drawn = true; c.drawnAt = _now().getTime(); c.drawMs = Date.now() - t0; delete c.noAuto;
  _persistCycle(c);
  return c;
}
/** Guarda el ciclo y reconstruye el historial de ese fin de semana a partir de los resultados. */
function _persistCycle(c) {
  var hist = _allHistory().filter(function (h) { return h.cycle !== c.saturday; });
  _saveHistory(hist.concat(c.results.map(function (r) { return { date: r.date, turno: r.turno, matches: r.matches, descansa: r.descansa, cycle: c.saturday }; })));
  _saveCycle(c);
}
function _engCfg(cfg) { var e = {}, k; for (k in DEFAULT_CFG) e[k] = DEFAULT_CFG[k]; for (k in cfg.engine) e[k] = cfg.engine[k]; return e; }
/** Elige quién reserva en un partido: menos reservas, sin los excluidos ni quien ya reservó ese día. */
function _pickReserva(c, res, cfg, matchRef, group) {
  var ec = _engCfg(cfg), hist = _allHistory().filter(function (h) { return h.cycle !== c.saturday; });
  var cnt = computeCounters(hist, ec).reservas, running = {}, k, nb = {}, taken = {};
  for (k in cnt) running[k] = cnt[k];
  ec.noBooking.forEach(function (n) { nb[n] = 1; });
  c.results.forEach(function (r) { r.matches.forEach(function (m) {
    if (m === matchRef) return;
    if (m.reserva) { running[m.reserva] = (running[m.reserva] || 0) + 1; if (r.date === res.date) taken[m.reserva] = 1; }
  }); });
  var el = group.filter(function (p) { return p !== INVITADO && !nb[p] && !taken[p]; });
  if (!el.length) return null;
  return lowestK(el, running, 1)[0];
}
function _matchPlayers(m) { return m.type === 'D' ? m.a.concat(m.b) : [m.a, m.b]; }
/** Re-sortea un partido puntual: nuevas parejas (dobles) y nuevo responsable de reserva. */
function redrawMatch(c, turno, idx) {
  var cfg = getCfg(), res = c.results.filter(function (r) { return r.turno === turno; })[0];
  if (!res || !res.matches[idx]) throw new Error('Partido inexistente');
  var m = res.matches[idx], ec = _engCfg(cfg), hist = _allHistory().filter(function (h) { return h.cycle !== c.saturday; });
  if (m.type === 'D') {
    var p = m.a.concat(m.b), opts = [[[p[0], p[1]], [p[2], p[3]]], [[p[0], p[2]], [p[1], p[3]]], [[p[0], p[3]], [p[1], p[2]]]];
    var cur = [m.a.slice().sort().join('|'), m.b.slice().sort().join('|')].sort().join('#');
    var win = pairsInWindow(hist, res.date, ec), best = null, cands = [];
    opts.forEach(function (o) {
      if (o.map(function (t) { return t.slice().sort().join('|'); }).sort().join('#') === cur) return;
      var sc = (win[_pairKey(o[0][0], o[0][1])] || 0) + (win[_pairKey(o[1][0], o[1][1])] || 0);
      if (best === null || sc < best) { best = sc; cands = [o]; } else if (sc === best) cands.push(o);
    });
    var pick = cands[Math.floor(Math.random() * cands.length)];
    m.a = pick[0]; m.b = pick[1];
  }
  m.reserva = _pickReserva(c, res, cfg, m, _matchPlayers(m));
  c.results = c.results.slice();
  _persistCycle(c);
}
/** Admin: reemplaza a un jugador de un partido por otro (o por "Invitado a conseguir"). Si el nuevo ya estaba en el turno, se intercambian. */
function editMatch(c, turno, idx, from, to) {
  var cfg = getCfg(), res = c.results.filter(function (r) { return r.turno === turno; })[0];
  if (!res || !res.matches[idx]) throw new Error('Partido inexistente');
  var m = res.matches[idx];
  if (_matchPlayers(m).indexOf(from) < 0) throw new Error('Ese jugador no está en el partido');
  if (from === to) return;
  var put = function (mm, a, b) {
    ['a', 'b'].forEach(function (side) {
      if (mm.type === 'D') mm[side] = mm[side].map(function (n) { return n === a ? b : n; });
      else if (mm[side] === a) mm[side] = b;
    });
    if (mm.reserva === a) mm.reserva = b;
  };
  var where = null;
  if (to !== INVITADO) {
    res.matches.forEach(function (mm, i) { if (i !== idx && _matchPlayers(mm).indexOf(to) >= 0) where = { m: mm }; });
    if (_matchPlayers(m).indexOf(to) >= 0) throw new Error('Ya está en este partido');
    if ((res.descansa || []).indexOf(to) >= 0) where = { desc: true };
  }
  var tmp = '\u0000tmp';
  if (where && where.m) { put(where.m, to, tmp); put(m, from, to); put(where.m, tmp, from); }
  else if (where && where.desc) { res.descansa = res.descansa.map(function (n) { return n === to ? from : n; }); put(m, from, to); }
  else put(m, from, to);
  [m].concat(where && where.m ? [where.m] : []).forEach(function (mm) {
    var pl = _matchPlayers(mm), ec = _engCfg(cfg);
    if (!mm.reserva || pl.indexOf(mm.reserva) < 0 || mm.reserva === INVITADO || ec.noBooking.indexOf(mm.reserva) >= 0) mm.reserva = _pickReserva(c, res, cfg, mm, pl);
  });
  _persistCycle(c);
}

/** Sortea si ya pasó el cierre y todavía no se sorteó. Se llama en cada acceso a la app. */
function tick() {
  var cfg = getCfg(), now = _now().getTime(), S = currentSaturday(now, cfg);
  if (!S) return 'sin ciclo';
  var c = _loadCycle(S), t = cycleTimes(S, cfg);
  if (!c.drawn && !c.noAuto && now >= t.closeAt) { drawCycle(S); _pruneCycles(S); return 'sorteado ' + S; }
  return 'nada para hacer';
}
/** Primera vez: carga jugadores e historial y deja el PIN inicial (2026). */
function _ensureInit() {
  var S = _S();
  if (S.get('init')) return;
  if (typeof seed === 'function') seed();
  var cfg = S.get('cfg') || {};
  if (!cfg.adminPins || !cfg.adminPins.length) { cfg.adminPins = ['2026']; S.set('cfg', cfg); }
  S.set('init', 1);
}
/** Para correr UNA vez desde el editor de Apps Script al crear un proyecto nuevo (p. ej. DEV). Idempotente. */
function setup() { _ensureInit(); return 'ok: ' + _players().length + ' jugadores, ' + _allHistory().length + ' turnos en historial'; }

/* ---------- API ---------- */
function _isAdmin(pin) { var p = getCfg().adminPins; return !!pin && p.indexOf(String(pin)) >= 0; }
function _status(c, cfg, nowMs) {
  var t = cycleTimes(c.saturday, cfg);
  return { saturday: c.saturday, openAt: t.openAt, closeAt: t.closeAt, now: nowMs,
           schedule: { closeDow: cfg.closeDow, closeHour: cfg.closeHour, closeMin: cfg.closeMin || 0 }, paused: !!c.noAuto, state: c.drawn ? 'drawn' : (nowMs >= t.closeAt ? 'closed' : 'open') };
}

function bootstrap(req) {
  var cfg = getCfg(), nowMs = _now().getTime(), S = currentSaturday(nowMs, cfg);
  var c = _loadCycle(S), S_ = _S();
  var photos = {};
  S_.keys('photo:').forEach(function (k) { photos[k.slice(6)] = S_.get(k); });
  var admin = _isAdmin(req && req.pin);
  // Los teléfonos solo los ve un admin: el link es público.
  var players = _players().map(function (p) { return admin ? p : { name: p.name }; });
  var out = { ok: true, status: _status(c, cfg, nowMs), turnos: c.turnos, regs: c.regs, results: c.results || [], drawn: c.drawn,
              players: players, photos: photos, logo: S_.get('logo') || null, turnoDefs: TURNOS, isAdmin: admin };
  if (out.isAdmin) {
    out.counters = computeCounters(_allHistory(), _engCfg(cfg));
    out.cfg = { adminCount: cfg.adminPins.length, defaultPin: cfg.adminPins.indexOf('2026') >= 0 };
    if (c.drawMs != null) out.drawMs = c.drawMs;
    if (S_.bytes) out.storage = { bytes: S_.bytes(), max: MAX_TOTAL_BYTES };
  }
  return out;
}

function _canEdit(c, cfg, nowMs, admin) {
  if (admin) return true;
  var t = cycleTimes(c.saturday, cfg);
  return !c.drawn && nowMs < t.closeAt;
}

function api(req) {
  var lock = (typeof LockService !== 'undefined') ? LockService.getScriptLock() : null;
  try {
    if (lock) lock.waitLock(30000);
    if (!Store && typeof PropertiesService !== 'undefined') _reqStore = _gasStore();
    _ensureInit();
    tick();
    return _api(req || {});
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  } finally { _reqStore = null; if (lock) try { lock.releaseLock(); } catch (e2) {} }
}

function _api(req) {
  var a = req.action, cfg = getCfg(), nowMs = _now().getTime(), admin = _isAdmin(req.pin);
  if (a === 'bootstrap') return bootstrap(req);
  var S = currentSaturday(nowMs, cfg), c = _loadCycle(S), store = _S();
  var players = _players(), names = players.map(function (p) { return p.name; });

  switch (a) {
    case 'register': case 'unregister': {
      var who = String(req.name || '').trim(), key = req.turno;
      if (!TURNOS[key]) return { ok: false, error: 'Turno inválido' };
      if (!c.turnos[key] || !c.turnos[key].enabled) return { ok: false, error: 'Ese turno no está habilitado esta semana' };
      if (!_canEdit(c, cfg, nowMs, admin)) return { ok: false, error: 'La inscripción está cerrada' };
      if (!who) return { ok: false, error: 'Falta el nombre' };
      if (who !== INVITADO && names.indexOf(who) < 0 && !admin) return { ok: false, error: 'Jugador desconocido' };
      var list = c.regs[key] || [];
      if (a === 'register') { if (list.indexOf(who) < 0) list.push(who); }
      else { list = list.filter(function (n) { return n !== who; }); }
      c.regs[key] = list; _saveCycle(c);
      return bootstrap(req);
    }
    case 'newPlayer': {
      var nm = String(req.name || '').trim().replace(/\s+/g, ' ');
      if (nm.length < 3 || nm.length > 40) return { ok: false, error: 'Nombre inválido' };
      if (nm === INVITADO) return { ok: false, error: 'Nombre reservado' };
      if (names.some(function (n) { return n.toLowerCase() === nm.toLowerCase(); })) return { ok: false, error: 'Ya existe ese jugador' };
      // Validar la foto ANTES de crear el jugador (si no, queda creado a medias con un error).
      if (req.photo && !_validImage(req.photo, 8000)) return { ok: false, error: 'Foto inválida o muy pesada' };
      players.push({ name: nm, phone: String(req.phone || '').slice(0, 30) }); store.set('players', players);
      if (req.photo) store.set('photo:' + nm, req.photo);
      return bootstrap(req);
    }
    case 'setPhoto': {
      var pn = String(req.name || '');
      if (names.indexOf(pn) < 0) return { ok: false, error: 'Jugador desconocido' };
      if (!_validImage(req.photo, 8000)) return { ok: false, error: 'Foto inválida o muy pesada' };
      store.set('photo:' + pn, req.photo);
      return bootstrap(req);
    }
  }
  // --- solo admin ---
  if (!admin) return { ok: false, error: 'Acción solo para admins' };
  switch (a) {
    case 'setTurno': {
      if (!TURNOS[req.turno]) return { ok: false, error: 'Turno inválido' };
      c.turnos[req.turno] = c.turnos[req.turno] || {};
      c.turnos[req.turno].enabled = !!req.enabled;
      if (req.turno === 'LUN' && req.date) {
        // Día extra: fecha real, dentro de la semana del ciclo (lunes previo .. lunes siguiente).
        if (!_validIso(req.date) || req.date < _addDays(S, -5) || req.date > _addDays(S, 2)) return { ok: false, error: 'Fecha inválida para el día extra' };
        c.turnos.LUN.date = req.date;
      }
      _saveCycle(c); return bootstrap(req);
    }
    case 'removePlayer': {
      store.set('players', players.filter(function (p) { return p.name !== req.name; })); store.del('photo:' + req.name);
      return bootstrap(req);
    }
    case 'drawNow': {
      if (c.drawn) return { ok: false, error: 'Ya está sorteado. Usá "Re-sortear".' };
      drawCycle(S); return bootstrap(req);
    }
    case 'redraw': { drawCycle(S); return bootstrap(req); }
    case 'resetWeek': {
      c.regs = {}; c.results = []; c.drawn = false; delete c.drawnAt; c.noAuto = true;
      _persistCycle(c); return bootstrap(req);
    }
    case 'resetTurno': {
      var tk = String(req.turno || '');
      if (!TURNOS[tk]) return { ok: false, error: 'Turno desconocido' };
      c.regs[tk] = [];
      c.results = (c.results || []).filter(function (r) { return r.turno !== tk; });
      c.drawn = c.results.length > 0;
      if (!c.drawn) delete c.drawnAt;
      // Si ya pasó el cierre y quedó sin sorteo, que no se vuelva a sortear todo solo: el admin sortea el turno a mano.
      if (!c.drawn && nowMs >= cycleTimes(S, cfg).closeAt) c.noAuto = true;
      _persistCycle(c); return bootstrap(req);
    }
    case 'drawTurno': {
      var dk = String(req.turno || '');
      if (!TURNOS[dk]) return { ok: false, error: 'Turno desconocido' };
      if (!c.turnos[dk] || !c.turnos[dk].enabled) return { ok: false, error: 'Ese turno no está habilitado' };
      if (!(c.regs[dk] || []).length) return { ok: false, error: 'No hay nadie anotado en ese turno' };
      drawTurno(c, dk); return bootstrap(req);
    }
    case 'setSchedule': {
      // Día y hora del cierre + sorteo automático (lunes a viernes). Rige desde el ciclo actual.
      var dw = +req.closeDow, hh = +req.closeHour, mi = +(req.closeMin || 0);
      if (!(dw >= 1 && dw <= 5) || !(hh >= 0 && hh <= 23) || !(mi >= 0 && mi <= 59) || [dw, hh, mi].some(function (x) { return x !== Math.floor(x); }))
        return { ok: false, error: 'Día u hora inválidos' };
      var ns = {}, k2; for (k2 in cfg) ns[k2] = cfg[k2]; ns.closeDow = dw; ns.closeHour = hh; ns.closeMin = mi;
      var tt = cycleTimes(S, ns);
      if (tt.closeAt <= tt.openAt) return { ok: false, error: 'El sorteo tiene que ser después de que abre la inscripción (lunes ' + _pad(cfg.openHour) + ':00)' };
      var c3 = store.get('cfg') || {}; c3.closeDow = dw; c3.closeHour = hh; c3.closeMin = mi;
      store.set('cfg', c3);
      // Si la semana estaba en pausa (reinicio manual) y el nuevo horario todavía no pasó, vuelve el sorteo automático.
      if (!c.drawn && c.noAuto && nowMs < tt.closeAt) { delete c.noAuto; _saveCycle(c); }
      return bootstrap(req);
    }
    case 'resetMatch': {
      var rr = (c.results || []).filter(function (r) { return r.turno === req.turno; })[0];
      if (!rr || !rr.matches[+req.index]) return { ok: false, error: 'Partido inexistente' };
      rr.matches.splice(+req.index, 1);
      _persistCycle(c); return bootstrap(req);
    }
    case 'redrawMatch': {
      if (!c.drawn) return { ok: false, error: 'Todavía no hay sorteo' };
      redrawMatch(c, req.turno, +req.index); return bootstrap(req);
    }
    case 'editMatch': {
      if (!c.drawn) return { ok: false, error: 'Todavía no hay sorteo' };
      var to = String(req.to || '');
      if (to !== INVITADO && names.indexOf(to) < 0) return { ok: false, error: 'Jugador desconocido' };
      editMatch(c, req.turno, +req.index, String(req.from || ''), to); return bootstrap(req);
    }
    case 'setLogo': {
      if (!_validImage(req.logo, 8800)) return { ok: false, error: 'Logo inválido o muy pesado' };
      store.set('logo', req.logo); return bootstrap(req);
    }
    case 'addAdmin': {
      var pin = String(req.newPin || '');
      if (!/^\d{4,8}$/.test(pin)) return { ok: false, error: 'El PIN debe tener 4 a 8 números' };
      var cc = store.get('cfg') || {}; cc.adminPins = (cc.adminPins || []).filter(function (p) { return p !== pin; }).concat([pin]);
      store.set('cfg', cc); return bootstrap(req);
    }
    case 'changePin': {
      // Reemplaza el PIN con el que entró este admin por uno nuevo (así se puede dar de baja el 2026 inicial).
      var np = String(req.newPin || ''), old = String(req.pin);
      if (!/^\d{4,8}$/.test(np)) return { ok: false, error: 'El PIN debe tener 4 a 8 números' };
      if (np === '2026') return { ok: false, error: 'Elegí un PIN distinto del inicial' };
      var c2 = store.get('cfg') || {};
      c2.adminPins = (c2.adminPins || []).filter(function (p) { return p !== old && p !== np; }).concat([np]);
      store.set('cfg', c2); req.pin = np; return bootstrap(req);
    }
  }
  return { ok: false, error: 'Acción desconocida' };
}

/* ---------- web app ---------- */
/** Respuesta JSON para el cliente web (GitHub Pages). Sin scopes: ContentService no pide permisos. */
function _json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
/** Lee el pedido del cuerpo de un POST (text/plain, sin preflight CORS) o del parámetro ?q= de un GET. */
function _parseReq(e) {
  var raw = (e && e.postData && e.postData.contents) || (e && e.parameter && e.parameter.q) || '';
  if (!raw) return {};
  if (raw.length > 60000) throw new Error('Pedido demasiado grande');
  var r = JSON.parse(raw);
  return (r && typeof r === 'object' && !Array.isArray(r)) ? r : {};
}
/** API JSON: POST <url>/exec con cuerpo {"action":...}. */
function doPost(e) {
  try { return _json(api(_parseReq(e))); } catch (err) { return _json({ ok: false, error: 'Pedido inválido' }); }
}
function doGet(e) {
  // ?q={"action":"bootstrap"} → JSON (sirve para probar el backend desde el navegador)
  if (e && e.parameter && e.parameter.q) { try { return _json(api(_parseReq(e))); } catch (err) { return _json({ ok: false, error: 'Pedido inválido' }); } }
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Grupo Tenis SHA')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

if (typeof module !== 'undefined') module.exports = { api: api, tick: tick, drawTurno: drawTurno, bootstrap: bootstrap, currentSaturday: currentSaturday, cycleTimes: cycleTimes, drawCycle: drawCycle, getCfg: getCfg, setup: setup, _parseReq: _parseReq,
  _S: _S, _saveHistory: _saveHistory, _memStore: _memStore, _utf8Len: _utf8Len, _validImage: _validImage, _validIso: _validIso, _pruneCycles: _pruneCycles, _setStore: function (s) { Store = s; }, _setNow: function (f) { global.NOW_OVERRIDE = f; }, _allHistory: _allHistory, _loadCycle: _loadCycle };
