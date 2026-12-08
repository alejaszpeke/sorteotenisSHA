/**
 * Servidor local para probar el cliente real contra el backend real (en memoria), sin Google.
 *
 *   node test/e2e_server.js [--dev] [--group chicas] [--port 8765]
 *   --group chicas: grupo aparte (out/chicas/Index.html, sin jugadoras, aprobación de altas, PIN 2027)
 *
 *   GET  /            la app (apps-script/Index.html, o out/dev/Index.html con --dev) con window.__MOCK_API → /api
 *   GET  /flyers      galería de flyers renderizados con src/Flyer.js a partir del historial semilla
 *   POST /api         api(req) del backend
 *   POST /now         ["YYYY-MM-DD", hora, minuto]  → mueve el reloj (hora Argentina)
 *   POST /tick        fuerza tick()
 *   POST /reset       vuelve al estado inicial
 * PIN de admin de prueba: 1234.
 */
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const B = require('../apps-script/Code.gs'); const { seed } = require('../apps-script/Seed.gs');
const args = process.argv.slice(2), DEV = args.includes('--dev');
const PORT = +(args[args.indexOf('--port') + 1] || 0) || 8765;
const AR = (iso, h, mi = 0) => Date.parse(iso + 'T00:00:00Z') + (h + 3) * 3600e3 + mi * 60e3;
// El reloj avanza en tiempo real desde la hora fijada con POST /now (así se puede probar el sorteo a la hora exacta).
let off = 0; B._setNow(() => new Date(Date.now() + off));

const GI = args.indexOf('--group'), GROUP = GI >= 0 ? args[GI + 1] : null;
if (GROUP) B._setGroup(require('../web/config.json')[GROUP].group);
function reset() {
  const store = B._memStore(); B._setStore(store);
  if (GROUP) { store.set('players', []); store.set('cfg', { adminPins: [B._group().adminPin] }); store.set('logo', fs.readFileSync(path.join(ROOT, 'assets/logo_b64.txt'), 'utf8').trim()); store.set('init', 1); off = AR('2026-12-07', 13) - Date.now(); return; }
  seed();
  store.set('cfg', { adminPins: ['1234'] });
  const PH = require('../assets/photos_small.json'); Object.keys(PH).forEach((n) => store.set('photo:' + n, PH[n]));
  store.set('logo', fs.readFileSync(path.join(ROOT, 'assets/logo_b64.txt'), 'utf8').trim());
  store.set('init', 1);
  off = AR('2026-11-30', 13) - Date.now();
}
reset();

const MOCK = "<script>window.__MOCK_API=function(req){return fetch('/api',{method:'POST',body:JSON.stringify(req)}).then(function(r){return r.json()})};</script>";
function page() {
  const file = GROUP ? path.join(ROOT, 'out', GROUP, 'Index.html') : DEV ? path.join(ROOT, 'out/dev/Index.html') : path.join(ROOT, 'apps-script/Index.html');
  return fs.readFileSync(file, 'utf8').replace('<head>', '<head>' + MOCK);
}
function flyers() {
  const H = require('../assets/seed_history.json'), T = require('../apps-script/Engine.gs').TURNOS;
  const cases = H.filter((s) => s.matches.length).slice(-8).map((s) => ({ label: T[s.turno].label, theme: T[s.turno].theme, matches: s.matches, descansa: s.descansa, date: s.date }));
  return '<!doctype html><meta charset="utf-8"><title>Flyers</title><body style="background:#222;margin:0;padding:16px;font-family:sans-serif;color:#fff">' +
    '<link href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@700&family=Instrument+Sans:wght@400;700&display=swap" rel="stylesheet">' +
    '<div id=g style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px"></div><script>' + fs.readFileSync(path.join(ROOT, 'src/Flyer.js'), 'utf8') +
    '</script><script>fetch("/api",{method:"POST",body:\'{"action":"bootstrap"}\'}).then(r=>r.json()).then(async d=>{const C=' + JSON.stringify(cases) + ';' +
    'const ph={};await Promise.all(Object.keys(d.photos).map(n=>new Promise(r=>{const i=new Image();i.onload=()=>{ph[n]=i;r()};i.onerror=r;i.src=d.photos[n]})));' +
    'const L=await new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>r(null);i.src=d.logo});' +
    'try{await document.fonts.load("700 40px \'Big Shoulders Display\'");await document.fonts.load("700 20px \'Instrument Sans\'")}catch(e){}' +
    'C.forEach(c=>{const w=document.createElement("div"),cv=document.createElement("canvas");cv.style.width="100%";w.textContent=c.date+" "+c.label;w.appendChild(cv);g.appendChild(w);TennisFlyer.render(cv,c,{photos:ph,logo:L})});document.title="Flyers OK "+C.length})</script>';
}

http.createServer((q, s) => {
  if (q.method === 'GET') {
    s.setHeader('content-type', 'text/html; charset=utf-8');
    if (q.url === '/') return s.end(page());
    if (q.url === '/flyers') return s.end(flyers());
    s.statusCode = 404; return s.end('404');
  }
  let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => {
    let out;
    try {
      if (q.url === '/api') out = B.api(JSON.parse(b || '{}'));
      else if (q.url === '/now') { off = AR(...JSON.parse(b)) - Date.now(); out = { ok: true, now: Date.now() + off }; }
      else if (q.url === '/tick') out = { r: B.tick() };
      else if (q.url === '/reset') { reset(); out = { ok: true }; }
      else out = { ok: false, error: 'ruta desconocida' };
    } catch (e) { out = { ok: false, error: String(e.message || e) }; }
    s.setHeader('content-type', 'application/json'); s.end(JSON.stringify(out));
  });
}).listen(PORT, () => console.log('e2e server en http://localhost:' + PORT + (DEV ? ' (DEV)' : '')));
