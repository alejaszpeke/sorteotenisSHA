/* Renderer de flyers (canvas 1080x1500). Sin dependencias. */
(function (root) {
  var W = 1080, H = 1500;
  var LIME = '#cdff08', CREAM = '#faf5eb', PINK = '#ff69b4';
  var THEMES = {
    clay:  { top: '#ba5c38', bot: '#9c492b', dark: '#5a2a16' },
    grass: { top: '#2a703a', bot: '#215a2e', dark: '#12301a' },
    blue:  { top: '#1c62a8', bot: '#164e86', dark: '#0a2646' }
  };
  var FD = "'Big Shoulders Display','Big Shoulders','Oswald','Arial Narrow',sans-serif";
  var FI = "'Instrument Sans','Helvetica Neue',Arial,sans-serif";
  var INVITADO = 'Invitado a conseguir';
  var FEM = false;   // grupos en femenino: se muestra 'Invitada a conseguir' (el dato guardado no cambia)

  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function font(wt, size, fam) { return wt + ' ' + size + 'px ' + fam; }
  function tw(c, txt, f) { c.font = f; return c.measureText(txt).width; }
  function text(c, txt, x, y, f, fill) {
    c.font = f; c.fillStyle = fill; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, x, y);
  }
  function rrect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function line(c, x1, y1, x2, y2, col, w) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }

  function background(c, th) {
    c.fillStyle = th.top; c.fillRect(0, 0, W, H / 2);
    c.fillStyle = th.bot; c.fillRect(0, H / 2, W, H / 2);
  }
  function ball(c, cx, cy, r) {
    c.save(); c.beginPath(); c.arc(cx, cy, r, 0, 7); c.clip();
    c.fillStyle = LIME; c.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    c.strokeStyle = '#96be00'; c.lineWidth = r * 0.09;
    [-1, 1].forEach(function (s) { c.beginPath(); c.arc(cx + s * r * 1.15, cy, r * 0.95, 0, 7); c.stroke(); });
    c.restore();
  }
  function frame(c, title) {
    c.strokeStyle = CREAM; c.lineWidth = 3; c.strokeRect(42, 42, W - 84, H - 84);
    if (frame.logo) {
      var lh = 78, lw = frame.logo.width * lh / frame.logo.height;
      c.drawImage(frame.logo, W / 2 - lw / 2, 50, lw, lh);
    } else text(c, 'Sorteo de Partidos · Armando Partidos', W / 2, 84, font(400, 28, FI), '#fff');
    var size = 108;
    while (tw(c, title, font(700, size, FD)) > 760 && size > 40) size -= 4;
    if (frame.logo && size > 96) size = 96;
    text(c, title, W / 2, opts_logo() ? 192 : 172, font(700, size, FD), LIME);
    ball(c, 42, opts_logo() ? 192 : 172, 34); ball(c, W - 42, opts_logo() ? 192 : 172, 34);
  }
  function opts_logo() { return !!frame.logo; }
  function courtLines(c, x0, y0, x1, y1, net, svc, alley, center) {
    var A = rgba(CREAM, 0.92), So = rgba(CREAM, 0.47), ins = alley ? 36 : 0, sx0 = x0 + ins, sx1 = x1 - ins;
    c.strokeStyle = A; c.lineWidth = 4; c.strokeRect(x0, y0, x1 - x0, y1 - y0);
    if (alley) { line(c, sx0, y0, sx0, y1, So, 3); line(c, sx1, y0, sx1, y1, So, 3); }
    line(c, x0, net, x1, net, A, 7);
    line(c, sx0, net - svc, sx1, net - svc, So, 3); line(c, sx0, net + svc, sx1, net + svc, So, 3);
    var cx = (x0 + x1) / 2;
    if (center) line(c, cx, net - svc, cx, net + svc, So, 3);
    line(c, cx, y0, cx, y0 + 14, A, 3); line(c, cx, y1, cx, y1 - 14, A, 3);
  }
  function vs(c, cx, cy, th) {
    c.fillStyle = LIME; rrect(c, cx - 44, cy - 35, 88, 70, 14); c.fill();
    text(c, 'VS', cx, cy + 1, font(700, 52, FD), th.dark);
  }

  // --- avatares ---
  function avatarImg(opts, name) { return opts.photos && opts.photos[name] ? opts.photos[name] : null; }
  function drawAvatar(c, opts, name, cx, cy, d, border, ring) {
    var rOuter = d / 2 + border;
    if (ring) { c.strokeStyle = PINK; c.lineWidth = 5; c.beginPath(); c.arc(cx, cy, rOuter + 5.5, 0, 7); c.stroke(); }
    c.fillStyle = LIME; c.beginPath(); c.arc(cx, cy, rOuter, 0, 7); c.fill();
    c.save(); c.beginPath(); c.arc(cx, cy, d / 2 - d * 0.012, 0, 7); c.clip();
    var img = avatarImg(opts, name);
    if (img) {
      var s = Math.min(img.width, img.height), sx = (img.width - s) / 2, sy = (img.height - s) / 2;
      c.drawImage(img, sx, sy, s, s, cx - d / 2, cy - d / 2, d, d);
    } else {
      c.fillStyle = '#e1e4e8'; c.fillRect(cx - d / 2, cy - d / 2, d, d);
      var ini = name.indexOf('Invitado') === 0 ? '?' : name.split(' ').slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
      text(c, ini, cx, cy + 2, font(700, d * 0.38, FI), '#464e5a');
    }
    c.restore();
  }
  function nameLines(c, n, maxw, size) {
    if (n === INVITADO) return { lines: [FEM ? 'Invitada' : 'Invitado', 'a conseguir'], size: size };
    for (;;) {
      var f = font(700, size, FI);
      if (tw(c, n, f) <= maxw) return { lines: [n], size: size };
      var i = n.lastIndexOf(' ');
      if (i > 0) { var a = n.slice(0, i), b = n.slice(i + 1); if (tw(c, a, f) <= maxw && tw(c, b, f) <= maxw) return { lines: [a, b], size: size }; }
      size -= 1; if (size < 12) return { lines: [n], size: 12 };
    }
  }
  function putPlayer(c, opts, name, cx, yTop, d, border, maxw, reserva, size) {
    var full = d + 2 * border + 16, tot = d + 2 * border + (reserva ? 16 : 0);
    drawAvatar(c, opts, name, cx, yTop + (full - tot) / 2 + tot / 2, d, border, reserva);
    var nl = nameLines(c, name, maxw, size), y = yTop + full + 6;
    nl.lines.forEach(function (l) { text(c, l, cx, y + nl.size * 0.62, font(700, nl.size, FI), '#fff'); y += nl.size * 1.2; });
    if (reserva) {
      var pf = font(700, 16, FI), w = tw(c, 'RESERVA', pf) + 26;
      c.fillStyle = PINK; rrect(c, cx - w / 2, y + 3, w, 24, 12); c.fill();
      text(c, 'RESERVA', cx, y + 15.5, pf, '#fff');
    }
  }
  function footer(c, opts, name, yDiv) {
    line(c, 90, yDiv, W - 90, yDiv, rgba(CREAM, 0.8), 2);
    c.save(); if ('letterSpacing' in c) c.letterSpacing = '5px';
    text(c, 'DESCANSA ESTA SEMANA', W / 2, yDiv + 24, font(400, 21, FI), CREAM); c.restore();
    var dd = 72, bd = 3, tot = dd + 2 * bd, nf = font(700, 32, FI), nw = tw(c, name, nf), gap = 18;
    var total = tot + gap + nw, x = W / 2 - total / 2, cy = yDiv + 82;
    c.fillStyle = '#fff'; c.beginPath(); c.arc(x + tot / 2, cy, tot / 2, 0, 7); c.fill();
    c.save(); c.beginPath(); c.arc(x + tot / 2, cy, dd / 2, 0, 7); c.clip();
    var img = avatarImg(opts, name);
    if (img) { var s = Math.min(img.width, img.height); c.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, x + bd, cy - dd / 2, dd, dd); }
    else { c.fillStyle = '#e1e4e8'; c.fillRect(x + bd, cy - dd / 2, dd, dd); text(c, name.split(' ').slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase(), x + tot / 2, cy + 1, font(700, 26, FI), '#464e5a'); }
    c.restore();
    c.font = nf; c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(name, x + tot + gap, cy + 1);
  }

  /** result: { label, theme, matches:[{type,a,b,reserva}], descansa:[] } */
  function render(canvas, result, opts) {
    opts = opts || {}; FEM = !!opts.fem;
    canvas.width = W; canvas.height = H;
    var c = canvas.getContext('2d'), th = THEMES[result.theme] || THEMES.clay;
    background(c, th); frame.logo = opts.logo || null; frame(c, result.label.toUpperCase());
    var desc = (result.descansa && result.descansa.length) ? result.descansa[0] : null;
    var M = result.matches, top = 300, bottom = desc ? 1300 : 1420, net = (top + bottom) / 2, half = (bottom - top) / 2, svc = 0.62 * half;
    var lf = font(700, 40, FD);
    if (M.length === 1 && M[0].type === 'D') {
      var m = M[0]; courtLines(c, 90, top, 990, bottom, net, svc, true, true);
      text(c, 'PAREJA 1', W / 2, net - svc - 38, font(700, 46, FD), LIME);
      text(c, 'PAREJA 2', W / 2, net + svc + 38, font(700, 46, FD), LIME);
      [[m.a, -1], [m.b, 1]].forEach(function (p) {
        p[0].forEach(function (n, i) { putPlayer(c, opts, n, W / 2 + (i ? 190 : -190), p[1] < 0 ? net - 298 : net + 50, 150, 8, 340, n === m.reserva, 26); });
      });
      vs(c, W / 2, net, th);
    } else {
      var N = Math.max(1, Math.min(M.length, 3)), cw = N === 3 ? 320 : 480, gap = N === 3 ? 30 : 40;
      var total = N * cw + (N - 1) * gap, x0 = (W - total) / 2;
      M.slice(0, 3).forEach(function (m, k) {
        var cx = x0 + k * (cw + gap) + cw / 2, dbl = m.type === 'D';
        var lab = 'PARTIDO ' + (k + 1) + (M.length === 1 ? '' : ' · ' + (dbl ? 'DOBLES' : 'SINGLES'));
        if (M.length > 1) text(c, lab, cx, 262, font(700, N === 3 ? 34 : 40, FD), LIME);
        courtLines(c, cx - cw / 2, top, cx + cw / 2, bottom, net, svc, dbl, dbl);
        if (dbl) {
          var off = N === 3 ? 76 : 112, d = N === 3 ? 100 : 130, bd = N === 3 ? 6 : 7, mw = N === 3 ? 140 : 196, fs = N === 3 ? 20 : 24;
          [[m.a, -1], [m.b, 1]].forEach(function (p) {
            p[0].forEach(function (n, i) { putPlayer(c, opts, n, cx + (i ? off : -off), p[1] < 0 ? net - 298 : net + 50, d, bd, mw, n === m.reserva, fs); });
          });
        } else {
          putPlayer(c, opts, m.a, cx, net - 296, 150, 8, 380, m.a === m.reserva, 28);
          putPlayer(c, opts, m.b, cx, net + 50, 150, 8, 380, m.b === m.reserva, 28);
        }
        vs(c, cx, net, th);
      });
    }
    if (desc) footer(c, opts, desc, 1322);
    return canvas;
  }
  root.TennisFlyer = { render: render, THEMES: THEMES, W: W, H: H, INVITADO: INVITADO };
})(typeof window !== 'undefined' ? window : this);
