#!/usr/bin/env node
/**
 * Build del cliente: apps-script/Index.html = src/Index.template.html con /*FLYER_JS*\/ reemplazado por src/Flyer.js.
 *
 *   node tools/build.js           regenera apps-script/Index.html (lo que va a PROD)
 *   node tools/build.js --check   falla si apps-script/Index.html no está al día con src/
 *   node tools/build.js --dev [dev2|chicas]   arma out/<env>/ = copia de apps-script/ para subir a su proyecto Apps Script
 *                                 (dev/dev2 con cartel; chicas = grupo aparte, sin jugadoras ni historial, ver web/config.json "group")
 *                                 (para subir al proyecto Apps Script de desarrollo; NUNCA a prod)
 *   node tools/build.js --web dev|dev2|chicas|prod   arma out/web/<env>/ = la app instalable para GitHub Pages
 */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

function build() {
  const tpl = rd('src/Index.template.html'), flyer = rd('src/Flyer.js');
  if (tpl.indexOf('/*FLYER_JS*/') < 0) throw new Error('El template no tiene el marcador /*FLYER_JS*/');
  return tpl.replace('/*FLYER_JS*/', () => flyer);   // función: evita que "$&" etc. del código se interpreten
}

/** Compila cada <script> inline para detectar errores de sintaxis (equivale a node --check). */
function checkScripts(html, label) {
  const re = /<script>([\s\S]*?)<\/script>/g; let m, i = 0;
  while ((m = re.exec(html))) { i++; try { new vm.Script(m[1], { filename: label + '#script' + i }); } catch (e) { throw new Error('Error de sintaxis en ' + label + ' script ' + i + ': ' + e.message); } }
  return i;
}

/**
 * Versión web (GitHub Pages, instalable como app): out/web/<env>/ con index.html, manifest, service worker e íconos.
 * El backend sigue siendo Apps Script (web/config.json → apiUrl).
 */
function buildWeb(env, html) {
  const cfg = JSON.parse(rd('web/config.json'))[env];
  if (!cfg) throw new Error('Entorno desconocido: ' + env);
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(cfg.apiUrl || '')) throw new Error('web/config.json: falta apiUrl válida para ' + env);
  const dir = path.join(ROOT, 'out/web', env); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'icons'), { recursive: true });
  const version = require('crypto').createHash('sha256').update(env + html + JSON.stringify(cfg) + rd('web/install.js') + rd('web/sw.js')).digest('hex').slice(0, 10);
  const head = [
    '<link rel="manifest" href="manifest.webmanifest">',
    '<link rel="icon" type="image/png" sizes="32x32" href="icons/icon-32.png">',
    '<link rel="apple-touch-icon" href="icons/icon-180.png">',
    '<meta name="apple-mobile-web-app-title" content="' + cfg.shortName + '">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    '<meta name="description" content="Inscripción y sorteo semanal del grupo de tenis SHA">',
    '<script>window.API_URL=' + JSON.stringify(cfg.apiUrl) + ';window.APP_VERSION=' + JSON.stringify(version) + ';window.APP_ENV=' + JSON.stringify(env) + ';</script>'
  ].join('\n');
  let page = themed(html, cfg).replace('</head>', head + '\n</head>')
    .replace('<title>Grupo Tenis SHA</title>', '<title>' + cfg.name + '</title>')
    .replace('</body>', '<script>\n' + rd('web/install.js') + '\n</script>\n</body>');
  if (BANNERS[env]) page = page.replace('<body>', '<body>' + BANNERS[env]);
  checkScripts(page, 'web/' + env + '/index.html');
  fs.writeFileSync(path.join(dir, 'index.html'), page);
  fs.writeFileSync(path.join(dir, 'sw.js'), rd('web/sw.js').replace('__ENV__', env).replace('__VERSION__', version));
  fs.writeFileSync(path.join(dir, 'manifest.webmanifest'), JSON.stringify({
    name: cfg.name, short_name: cfg.shortName, description: 'Inscripción y sorteo semanal del grupo de tenis SHA',
    lang: 'es-AR', start_url: './?app=1', scope: './', display: 'standalone', orientation: 'portrait',
    background_color: THEMES[cfg.theme || 'green'].bg, theme_color: THEMES[cfg.theme || 'green'].bg,
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  }, null, 2));
  fs.readdirSync(path.join(ROOT, 'web/icons')).forEach((f) => fs.copyFileSync(path.join(ROOT, 'web/icons', f), path.join(dir, 'icons', f)));
  fs.writeFileSync(path.join(dir, '.nojekyll'), '');
  return dir;
}

const banner = (bg, txt) => '<div id="devBanner" style="position:sticky;top:0;z-index:9;background:' + bg + ';color:#fff;text-align:center;font:700 13px/1.2 sans-serif;letter-spacing:2px;padding:6px">' + txt + '</div>';
const DEV_BANNER = banner('#ff2d55', 'DEV · PRUEBAS · no es el link oficial');
const BANNERS = { dev: DEV_BANNER, dev2: banner('#7b2cff', 'DEV2 · PRUEBAS V2 · no es el link oficial') };
// Grupos con su propio proyecto Apps Script (sin cartel): arrancan sin jugadoras ni historial.
const GROUP_ENVS = { chicas: 1 };
const THEMES = { green: { bg: '#072a1b' }, pink: { bg: '#4b0f31' } };
/** Aplica desde el primer instante el tema y el nombre del grupo (antes de hablar con el servidor). */
function themed(html, cfg) {
  const g = cfg.group || {};
  let out = html;
  if (cfg.theme && cfg.theme !== 'green') out = out.replace('<body>', '<body class="' + cfg.theme + '">').replace('<meta name="theme-color" content="#0a5c36">', '<meta name="theme-color" content="' + THEMES[cfg.theme].bg + '">');
  if (g.title) out = out.replace('<h1>GRUPO TENIS</h1>', '<h1>' + g.title + '</h1>');
  return out;
}

function main() {
  const args = process.argv.slice(2), html = build(), n = checkScripts(html, 'Index.html');
  const out = path.join(ROOT, 'apps-script/Index.html');
  if (args.includes('--check')) {
    const cur = fs.readFileSync(out, 'utf8').replace(/\r\n/g, '\n');
    if (cur.replace(/\n$/, '') !== html.replace(/\n$/, '')) { console.error('apps-script/Index.html NO está al día: correr `npm run build`'); process.exit(1); }
    console.log('OK build: Index.html al día (' + n + ' scripts compilan)');
    return;
  }
  const wi = args.indexOf('--web');
  if (wi >= 0) {
    const env = args[wi + 1] || 'dev';
    console.log('OK build web ' + env + ' en ' + path.relative(ROOT, buildWeb(env, html)));
    return;
  }
  const di = args.indexOf('--dev');
  if (di >= 0) {
    const env = (args[di + 1] && args[di + 1].indexOf('--') !== 0) ? args[di + 1] : 'dev';
    if (!BANNERS[env] && !GROUP_ENVS[env]) throw new Error('Entorno de desarrollo desconocido: ' + env);
    const dir = path.join(ROOT, 'out', env); fs.mkdirSync(dir, { recursive: true });
    ['Code.gs', 'Engine.gs', 'appsscript.json'].forEach((f) => fs.copyFileSync(path.join(ROOT, 'apps-script', f), path.join(dir, f)));
    // DEV arranca con fotos y logo precargados (en prod se cargan desde la app)
    let seedGs = rd('apps-script/Seed.gs')
      .replace('var SEED_PHOTOS = {};', () => 'var SEED_PHOTOS = ' + JSON.stringify(require(path.join(ROOT, 'assets/photos_small.json'))) + ';')
      .replace('var SEED_LOGO = null;', () => 'var SEED_LOGO = ' + JSON.stringify(rd('assets/logo_b64.txt').trim()) + ';');
    if (seedGs.indexOf('SEED_PHOTOS = {}') >= 0 || seedGs.indexOf('SEED_LOGO = null') >= 0) throw new Error('No se pudieron precargar fotos/logo en Seed.gs');
    let dev;
    if (GROUP_ENVS[env]) {
      // Grupo aparte: sin jugadoras precargadas ni historial; mismo logo del club; su configuración de grupo.
      const gc = JSON.parse(rd('web/config.json'))[env];
      if (!gc || !gc.group) throw new Error('web/config.json: falta "group" para ' + env);
      seedGs = seedGs.replace(/var SEED_PLAYERS = \[[^\n]*\];/, 'var SEED_PLAYERS = [];')
        .replace(/var SEED_PHOTOS = \{[^\n]*\};/, 'var SEED_PHOTOS = {};')
        .replace(/var SEED_HISTORY = \[[^\n]*\];/, 'var SEED_HISTORY = [];')
        .replace('var GROUP_CFG = null;', () => 'var GROUP_CFG = ' + JSON.stringify(gc.group) + ';');
      if (seedGs.indexOf('SEED_PLAYERS = [];') < 0 || seedGs.indexOf('SEED_HISTORY = [];') < 0 || seedGs.indexOf('GROUP_CFG = {') < 0) throw new Error('No se pudo armar Seed.gs de ' + env);
      dev = themed(html, gc).replace('<title>Grupo Tenis SHA</title>', '<title>' + gc.name + '</title>');
    } else {
      dev = html.replace('<body>', '<body>' + BANNERS[env]).replace('<title>Grupo Tenis SHA</title>', '<title>[' + env.toUpperCase() + '] Grupo Tenis SHA</title>');
      if (dev.indexOf('devBanner') < 0) throw new Error('No se pudo insertar el cartel DEV');
    }
    fs.writeFileSync(path.join(dir, 'Seed.gs'), seedGs);
    fs.writeFileSync(path.join(dir, 'Index.html'), dev);
    console.log('OK build ' + env.toUpperCase() + ' en out/' + env + '/' + (BANNERS[env] ? ' (con cartel)' : ' (grupo aparte)'));
    return;
  }
  fs.writeFileSync(out, html);
  console.log('OK build: apps-script/Index.html (' + html.length + ' chars, ' + n + ' scripts compilan)');
}

if (require.main === module) main();
module.exports = { build, checkScripts, buildWeb };
