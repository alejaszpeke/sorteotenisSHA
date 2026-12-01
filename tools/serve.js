#!/usr/bin/env node
/** Servidor estático mínimo para probar la versión web: node tools/serve.js out/web/dev 8780 */
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2] || 'out/web/dev'), port = +process.argv[3] || 8780;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { s.statusCode = 404; return s.end('404'); }
  s.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(s);
}).listen(port, () => console.log('sirviendo ' + root + ' en http://localhost:' + port));
