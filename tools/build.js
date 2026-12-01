#!/usr/bin/env node
/**
 * Build del cliente: apps-script/Index.html = src/Index.template.html con /*FLYER_JS*\/ reemplazado por src/Flyer.js.
 *
 *   node tools/build.js           regenera apps-script/Index.html (lo que va a PROD)
 *   node tools/build.js --check   falla si apps-script/Index.html no está al día con src/
 *   node tools/build.js --dev     arma out/dev/ = copia de apps-script/ con cartel "DEV" en el cliente
 *                                 (para subir al proyecto Apps Script de desarrollo; NUNCA a prod)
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

const DEV_BANNER = '<div id="devBanner" style="position:sticky;top:0;z-index:9;background:#ff2d55;color:#fff;text-align:center;font:700 13px/1.2 sans-serif;letter-spacing:2px;padding:6px">DEV · PRUEBAS · no es el link oficial</div>';

function main() {
  const args = process.argv.slice(2), html = build(), n = checkScripts(html, 'Index.html');
  const out = path.join(ROOT, 'apps-script/Index.html');
  if (args.includes('--check')) {
    const cur = fs.readFileSync(out, 'utf8').replace(/\r\n/g, '\n');
    if (cur.replace(/\n$/, '') !== html.replace(/\n$/, '')) { console.error('apps-script/Index.html NO está al día: correr `npm run build`'); process.exit(1); }
    console.log('OK build: Index.html al día (' + n + ' scripts compilan)');
    return;
  }
  if (args.includes('--dev')) {
    const dir = path.join(ROOT, 'out/dev'); fs.mkdirSync(dir, { recursive: true });
    ['Code.gs', 'Engine.gs', 'Seed.gs', 'appsscript.json'].forEach((f) => fs.copyFileSync(path.join(ROOT, 'apps-script', f), path.join(dir, f)));
    const dev = html.replace('<body>', '<body>' + DEV_BANNER).replace('<title>Grupo Tenis SHA</title>', '<title>[DEV] Grupo Tenis SHA</title>');
    if (dev.indexOf('devBanner') < 0) throw new Error('No se pudo insertar el cartel DEV');
    fs.writeFileSync(path.join(dir, 'Index.html'), dev);
    console.log('OK build DEV en out/dev/ (con cartel DEV)');
    return;
  }
  fs.writeFileSync(out, html);
  console.log('OK build: apps-script/Index.html (' + html.length + ' chars, ' + n + ' scripts compilan)');
}

if (require.main === module) main();
module.exports = { build, checkScripts };
