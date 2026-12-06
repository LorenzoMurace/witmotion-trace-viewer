(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var FONT = '500 12px "Barlow Semi Condensed", "Arial Narrow", "Roboto Condensed", system-ui, sans-serif';
  var FONT_FLAG = '600 12px "Barlow Semi Condensed", "Arial Narrow", "Roboto Condensed", system-ui, sans-serif';

  var DS = null, DEVICES = null, FILE = '', IS_SAMPLE = false;
  var view = { t0: 0, t1: 1 };
  var marks = { A: null, B: null }, active = null;
  var panels = [];
  var mini = { canvas: $('mini'), ctx: $('mini').getContext('2d'), cols: null };
  var TH = {};
  var raf = 0;

  /* ---------- helpers ---------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function readTheme() {
    var cs = getComputedStyle(document.documentElement);
    ['bg', 'surface', 'ink', 'muted', 'line', 'grid', 'sx', 'sy', 'sz', 'sv', 'sf', 'mark', 'band', 'gap'].forEach(function (k) { TH[k] = cs.getPropertyValue('--' + k).trim(); });
  }
  function tokenFor(label, idx) {
    if (label === 'X') return 'sx'; if (label === 'Y') return 'sy'; if (label === 'Z') return 'sz';
    if (label === 'Total') return 'ink';
    if (label === 'Vertical' || label === 'Sagittal') return 'sv';
    if (label === 'Vertical 10 Hz') return 'sf';
    return ['ink', 'sx', 'sy', 'sz'][idx % 4];
  }
  function lowerBound(t, x) { var lo = 0, hi = t.length; while (lo < hi) { var m = (lo + hi) >> 1; if (t[m] < x) lo = m + 1; else hi = m; } return lo; }
  function nearestIndex(tt) {
    var t = DS.t, i = lowerBound(t, tt);
    if (i <= 0) return 0; if (i >= DS.N) return DS.N - 1;
    return (tt - t[i - 1] <= t[i] - tt) ? i - 1 : i;
  }
  function niceStep(raw) { var p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
  function full() { return Math.max(DS.dur, 1 / DS.fs); }
  function clampSpan(s) { var f = full(); return Math.min(f, Math.max(Math.min(f, 12 / DS.fs), s)); }
  function tDec() { return DS.fs >= 100 ? 3 : DS.fs >= 10 ? 2 : 1; }
  function minus(s) { return s.replace('-', '−'); }
  function fmtVal(v, unit) {
    if (v !== v) return '–';
    var d = unit === 'g' ? 3 : unit === '°/s' ? 1 : unit === '°' ? 2 : unit === 'µT' ? 1 : unit === 'm/s' || unit === 'm' ? 2 : 3;
    return minus(v.toFixed(d));
  }
  function fmtMs(sec) { var ms = sec * 1000; return (ms >= 10 || Math.abs(ms - Math.round(ms)) < 0.05 ? String(Math.round(ms)) : ms.toFixed(1)) + ' ms'; }
  function fmtRate(fs) { return (Math.abs(fs - Math.round(fs)) < 0.05 ? String(Math.round(fs)) : fs.toFixed(1)) + ' Hz'; }

  /* ---------- view and markers ---------- */
  function setView(t0, span) {
    span = clampSpan(span);
    t0 = Math.min(full() - span, Math.max(0, t0));
    view.t0 = t0; view.t1 = t0 + span;
    draw();
  }
  function zoom(f, about) {
    var span = view.t1 - view.t0, c = about;
    if (c == null) {
      c = (view.t0 + view.t1) / 2;
      if (active && marks[active] != null) { var mt = DS.t[marks[active]]; if (mt >= view.t0 && mt <= view.t1) c = mt; }
    }
    var ns = clampSpan(span * f);
    setView(c - (c - view.t0) / span * ns, ns);
  }
  function setMark(key, i) {
    marks[key] = Math.min(DS.N - 1, Math.max(0, i));
    active = key;
    changed();
  }
  function placeMark(i) {
    var key;
    if (marks.A == null) key = 'A';
    else if (marks.B == null) key = 'B';
    else key = Math.abs(marks.A - i) <= Math.abs(marks.B - i) ? 'A' : 'B';
    setMark(key, i);
  }
  function nudge(dir) {
    if (!active || marks[active] == null) return;
    setMark(active, marks[active] + dir);
    var tt = DS.t[marks[active]], span = view.t1 - view.t0;
    if (tt < view.t0) setView(tt - span * 0.15, span);
    else if (tt > view.t1) setView(tt - span * 0.85, span);
  }
  function changed() { if (V3.play) togglePlay(); V3.t = null; if (DS) computeVelocity(); updateReadout(); updateChips(); updateButtons(); if (DS) renderAnalysis(); draw(); }

  function updateButtons() {
    var any = marks.A != null || marks.B != null, both = marks.A != null && marks.B != null;
    $('nudgeL').disabled = $('nudgeR').disabled = !active;
    $('clear').disabled = !any;
    $('fitAB').disabled = !both || marks.A === marks.B;
  }

  function updateReadout() {
    var el = $('readout'), a = marks.A, b = marks.B, t = DS.t, dec = tDec();
    if (a == null && b == null) { el.innerHTML = '<p class="hint">Tap the trace to place marker A.</p>'; return; }
    if (a == null || b == null) {
      var k = a != null ? 'A' : 'B', o = a != null ? 'B' : 'A';
      el.innerHTML = '<p class="hint">Marker ' + k + ' is at ' + t[marks[k]].toFixed(dec) + ' s. Tap again to place ' + o + ' and measure the time between them.</p>';
      return;
    }
    var d = Math.abs(t[b] - t[a]), val, unit;
    if (d < 1) { var m = fmtMs(d).split(' '); val = m[0]; unit = 'ms'; } else { val = d.toFixed(dec); unit = 's'; }
    el.innerHTML =
      '<div class="delta"><span class="val">' + val + '</span><span class="unit">' + unit + '</span><span class="tol">± ' + fmtMs(1 / DS.fs) + '</span></div>' +
      '<div class="ab"><span><b class="m">A</b> ' + t[a].toFixed(dec) + ' s</span><span><b class="m">B</b> ' + t[b].toFixed(dec) + ' s</span>' +
      (d > 0 && d <= 5 ? '<span class="rate">' + (1 / d).toFixed(2) + ' per second</span>' : '') + '</div>';
  }

  function updateChips() {
    var i = active ? marks[active] : null;
    panels.forEach(function (p) {
      p.chips.forEach(function (ch) {
        ch.val.textContent = i == null ? '' : fmtVal(ch.series.data[i], p.group.unit);
        ch.el.setAttribute('aria-pressed', ch.series.on ? 'true' : 'false');
      });
    });
  }

  /* ---------- drawing ---------- */
  function sizeCanvas(c) {
    var r = c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    var w = Math.max(60, Math.round(r.width)), h = Math.max(20, Math.round(r.height));
    var W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    c._w = w; c._h = h; c._dpr = dpr;
  }
  function resizeAll() { panels.forEach(function (p) { if (!p.sec || !p.sec.classList.contains('collapsed')) sizeCanvas(p.canvas); }); sizeCanvas(mini.canvas); mini.cols = null; if (document.body.classList.contains('is-live')) sizeCanvas($('liveCanvas')); }
  function draw() { if (raf || !DS) return; raf = requestAnimationFrame(function () { raf = 0; panels.forEach(function (p) { if (!p.sec || !p.sec.classList.contains('collapsed')) drawPanel(p); }); drawMini(); draw3d(); }); }

  function xLabel(v, step) {
    if (DS.dur >= 600 && step >= 1) { var s = Math.round(v), m = Math.floor(s / 60), r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; }
    var dec = Math.max(0, Math.ceil(-Math.log10(step) - 1e-9));
    return v.toFixed(dec) + ' s';
  }
  function plate(ctx, txt, x, y) {
    var w = ctx.measureText(txt).width;
    ctx.globalAlpha = 0.86; ctx.fillStyle = TH.surface;
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x - 4, y - 7, w + 8, 14, 4); ctx.fill(); } else ctx.fillRect(x - 4, y - 7, w + 8, 14);
    ctx.globalAlpha = 1; ctx.fillStyle = TH.muted; ctx.fillText(txt, x, y + 0.5);
  }

  function drawPanel(p) {
    var c = p.canvas, ctx = p.ctx, W = c._w, H = c._h;
    ctx.setTransform(c._dpr, 0, 0, c._dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var padT = 8, padB = 21, ph = H - padT - padB;
    var t = DS.t, N = DS.N, t0 = view.t0, t1 = view.t1, span = t1 - t0;
    var X = function (tt) { return (tt - t0) / span * W; };
    var i0 = Math.max(0, lowerBound(t, t0) - 1), i1 = Math.min(N - 1, lowerBound(t, t1));
    var ser = p.group.series.filter(function (s) { return s.on; });
    ser.sort(function (a, b) { return (a.label === 'Total' ? 0 : 1) - (b.label === 'Total' ? 0 : 1); });

    var lo = Infinity, hi = -Infinity, i, v, s;
    for (s = 0; s < ser.length; s++) { var d = ser[s].data; for (i = i0; i <= i1; i++) { v = d[i]; if (v < lo) lo = v; if (v > hi) hi = v; } }
    if (!(hi >= lo)) { lo = -1; hi = 1; }
    if (hi - lo < p.minRange) { var mid = (hi + lo) / 2; lo = mid - p.minRange / 2; hi = mid + p.minRange / 2; }
    var pad = (hi - lo) * 0.09; lo -= pad; hi += pad;
    var Y = function (val) { return padT + (hi - val) / (hi - lo) * ph; };

    // grid
    ctx.lineWidth = 1; ctx.strokeStyle = TH.grid; ctx.beginPath();
    var ys = niceStep((hi - lo) / Math.max(4, Math.floor(ph / 15))), yt = [], k;
    for (k = Math.ceil(lo / ys); k * ys <= hi; k++) { var yy = Math.round(Y(k * ys)) + 0.5; ctx.moveTo(0, yy); ctx.lineTo(W, yy); yt.push([k * ys, yy]); }
    var xs = niceStep(span / Math.max(2, Math.floor(W / 62))), xt = [];
    for (k = Math.ceil(t0 / xs - 1e-9); k * xs <= t1 + 1e-9; k++) { var xx = Math.round(X(k * xs)) + 0.5; ctx.moveTo(xx, padT); ctx.lineTo(xx, padT + ph + 4); xt.push([k * xs, xx]); }
    ctx.stroke();
    var mant = ys / Math.pow(10, Math.floor(Math.log10(ys) + 1e-9)), sub = ys / (mant > 4 ? 5 : 2);
    if (ys / (hi - lo) * ph / (ys / sub) >= 5) {
      ctx.save(); ctx.globalAlpha = 0.55; ctx.beginPath();
      for (k = Math.ceil(lo / sub); k * sub <= hi; k++) { var my = Math.round(Y(k * sub)) + 0.5; ctx.moveTo(0, my); ctx.lineTo(W, my); }
      ctx.stroke(); ctx.restore();
    }
    ctx.strokeStyle = TH.line; ctx.beginPath();
    if (lo < 0 && hi > 0) { var zy = Math.round(Y(0)) + 0.5; ctx.moveTo(0, zy); ctx.lineTo(W, zy); }
    ctx.moveTo(0, padT + ph + 0.5); ctx.lineTo(W, padT + ph + 0.5); ctx.stroke();

    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, padT + ph); ctx.clip();

    // dropouts and the measured span
    ctx.fillStyle = TH.gap;
    DS.gaps.forEach(function (g) { if (g.t1 > t0 && g.t0 < t1) ctx.fillRect(X(g.t0), padT, X(g.t1) - X(g.t0), ph); });
    if (marks.A != null && marks.B != null) {
      var xa = X(t[marks.A]), xb = X(t[marks.B]);
      ctx.fillStyle = TH.band; ctx.fillRect(Math.min(xa, xb), padT, Math.abs(xb - xa), ph);
    }

    // traces
    var n = i1 - i0 + 1, dense = n > W * 2.5, brk = 1.5 / DS.fs, pxPer = W / span / DS.fs;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ser.forEach(function (sr) {
      var d = sr.data, pen = false, x, y;
      ctx.strokeStyle = TH[sr.token]; ctx.lineWidth = sr.label === 'Total' ? 1.3 : 1.7;
      ctx.beginPath();
      if (!dense) {
        for (i = i0; i <= i1; i++) {
          v = d[i]; if (v !== v) { pen = false; continue; }
          if (pen && t[i] - t[i - 1] > brk) pen = false;
          x = X(t[i]); y = Y(v);
          if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
        }
      } else {
        var col = -1e9, mn = 0, mx = 0, first = 0, last = 0;
        var flush = function () {
          if (col < -1e8) return;
          var cx = col + 0.5;
          if (pen) ctx.lineTo(cx, Y(first)); else { ctx.moveTo(cx, Y(first)); pen = true; }
          ctx.lineTo(cx, Y(mx)); ctx.lineTo(cx, Y(mn)); ctx.lineTo(cx, Y(last));
        };
        for (i = i0; i <= i1; i++) {
          v = d[i]; if (v !== v) continue;
          var px = Math.floor(X(t[i]));
          if (i > i0 && t[i] - t[i - 1] > brk) { flush(); col = -1e9; pen = false; }
          if (px !== col) { flush(); col = px; mn = mx = first = last = v; }
          else { if (v < mn) mn = v; if (v > mx) mx = v; last = v; }
        }
        flush();
      }
      ctx.stroke();
      if (pxPer >= 7) {
        ctx.fillStyle = TH[sr.token];
        for (i = i0; i <= i1; i++) { v = d[i]; if (v !== v) continue; ctx.beginPath(); ctx.arc(X(t[i]), Y(v), 2, 0, 6.2832); ctx.fill(); }
      }
    });

    // detected events
    if (p.group.name === 'Acceleration' && AN.mode !== 'bar' && VEL.level10 != null && VEL.contacts && VEL.contacts.length) {
      var lpS = p.group.series.filter(function (q) { return q.label === 'Vertical 10 Hz'; })[0];
      if (lpS && lpS.on && VEL.level10 > lo && VEL.level10 < hi) {
        ctx.save(); ctx.setLineDash([2, 3]); ctx.strokeStyle = TH.sf; ctx.lineWidth = 1.2; ctx.beginPath();
        var ly = Math.round(Y(VEL.level10)) + 0.5; ctx.moveTo(0, ly); ctx.lineTo(W, ly); ctx.stroke(); ctx.restore();
      }
    }
    if (p.group.name === 'Acceleration' && AN.res && AN.mode !== 'bar') {
      var R = AN.res;
      if (AN.mode === 'steps') {
        if (R.thr != null && R.thr > lo && R.thr < hi) {
          ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = TH.muted; ctx.lineWidth = 1; ctx.beginPath();
          var ty = Math.round(Y(R.thr)) + 0.5; ctx.moveTo(0, ty); ctx.lineTo(W, ty); ctx.stroke(); ctx.restore();
        }
        ctx.fillStyle = TH.ink;
        R.events.forEach(function (ei) {
          var ex = X(t[ei]); if (ex < -6 || ex > W + 6) return;
          ctx.beginPath(); ctx.moveTo(ex, padT + ph - 9); ctx.lineTo(ex - 5, padT + ph); ctx.lineTo(ex + 5, padT + ph); ctx.closePath(); ctx.fill();
        });
      }
      var ankleView = AN.mode === 'steps' && AN.place === 'leg';
      if (ankleView && R.ankle) {
        ctx.fillStyle = TH.mark;
        R.ankle.forEach(function (c) { if (c.contact == null) return; var xa = X(c.td), xb = X(c.to); if (xb >= 0 && xa <= W) ctx.fillRect(xa, padT + ph - 5, Math.max(2, xb - xa), 5); });
      }
      if (!(AN.mode === 'steps' && AN.place !== 'trunk') && VEL.contacts) {
        ctx.fillStyle = TH.mark;
        VEL.contacts.forEach(function (c) { if (c.td == null || c.to == null) return; var xa = X(c.td), xb = X(c.to); if (xb >= 0 && xa <= W) ctx.fillRect(xa, padT + ph - 5, Math.max(2, xb - xa), 5); });
      }
      if (!(AN.mode === 'steps' && AN.place !== 'trunk')) R.jumps.forEach(function (j) {
        var xa = X(j.t0 != null ? j.t0 : t[j.i0]), xb = X(j.t1 != null ? j.t1 : t[Math.min(j.i1 + 1, N - 1)]); if (xb < 0 || xa > W) return;
        ctx.fillStyle = TH.ink; ctx.globalAlpha = 0.1; ctx.fillRect(xa, padT, xb - xa, ph); ctx.globalAlpha = 1;
      });
    }

    if (p.group.name === 'Angular velocity' && AN.mode === 'steps' && AN.place === 'leg' && AN.res && AN.res.ankle) {
      ctx.fillStyle = TH.mark;
      AN.res.ankle.forEach(function (c) { if (c.contact == null) return; var xa = X(c.td), xb = X(c.to); if (xb >= 0 && xa <= W) ctx.fillRect(xa, padT + ph - 5, Math.max(2, xb - xa), 5); });
    }
    if (p.group.name === 'Velocity' && AN.mode === 'bar' && AN.res && AN.res.bar) {
      ctx.fillStyle = TH.ink; ctx.globalAlpha = 0.1;
      AN.res.bar.reps.forEach(function (r) { r.bands.forEach(function (b) { var xa = X(b[0]), xb = X(b[1]); if (xb >= 0 && xa <= W) { ctx.globalAlpha = b[2]; ctx.fillRect(xa, padT, xb - xa, ph); } }); });
      ctx.globalAlpha = 1;
    }

    // play head of the 3D view
    if (V3.t != null && VEL.p3) { var xp = X(V3.t); if (xp >= 0 && xp <= W) { ctx.strokeStyle = TH.mark; ctx.globalAlpha = 0.7; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(xp, padT); ctx.lineTo(xp, padT + ph); ctx.stroke(); ctx.globalAlpha = 1; } }
    // markers
    ['A', 'B'].forEach(function (key) {
      var idx = marks[key]; if (idx == null) return;
      var x = X(t[idx]); if (x < -12 || x > W + 12) return;
      var on = key === active, xr = Math.round(x) + 0.5;
      ctx.strokeStyle = TH.mark; ctx.lineWidth = on ? 2 : 1.25;
      ctx.beginPath(); ctx.moveTo(xr, padT); ctx.lineTo(xr, padT + ph); ctx.stroke();
      if (on) ser.forEach(function (sr) {
        var val = sr.data[idx]; if (val !== val) return;
        ctx.beginPath(); ctx.arc(x, Y(val), 3.5, 0, 6.2832);
        ctx.fillStyle = TH[sr.token]; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = TH.surface; ctx.stroke();
      });
      var fx = Math.min(W - 19, Math.max(1, x - 9));
      ctx.fillStyle = TH.mark; ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(fx, padT, 18, 17, 4); else ctx.rect(fx, padT, 18, 17);
      ctx.fill();
      ctx.font = FONT_FLAG; ctx.fillStyle = TH.surface; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(key, fx + 9, padT + 9);
    });
    ctx.restore();

    // tick labels
    ctx.font = FONT; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    var ydec = Math.max(0, Math.ceil(-Math.log10(ys) - 1e-9));
    yt.forEach(function (e) { if (e[1] < padT + 8 || e[1] > padT + ph - 8) return; plate(ctx, minus(e[0].toFixed(ydec)), 6, e[1]); });
    ctx.textBaseline = 'alphabetic'; ctx.fillStyle = TH.muted;
    xt.forEach(function (e) {
      var lab = xLabel(e[0], xs), w = ctx.measureText(lab).width, x = e[1];
      if (x - w / 2 < 4 || x + w / 2 > W - 4) return;
      ctx.textAlign = 'center'; ctx.fillText(lab, x, H - 5);
    });
  }

  function drawMini() {
    var c = mini.canvas, ctx = mini.ctx, W = c._w, H = c._h;
    ctx.setTransform(c._dpr, 0, 0, c._dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var f = full(), src = mini.series;
    if (!mini.cols || mini.cols.W !== W) {
      var mn = new Float32Array(W).fill(Infinity), mx = new Float32Array(W).fill(-Infinity), lo = Infinity, hi = -Infinity;
      for (var i = 0; i < DS.N; i++) {
        var v = src[i]; if (v !== v) continue;
        var px = Math.min(W - 1, Math.floor(DS.t[i] / f * W));
        if (v < mn[px]) mn[px] = v; if (v > mx[px]) mx[px] = v;
        if (v < lo) lo = v; if (v > hi) hi = v;
      }
      if (!(hi > lo)) { hi = lo + 1; }
      mini.cols = { W: W, mn: mn, mx: mx, lo: lo, hi: hi };
    }
    var m = mini.cols, y = function (v) { return 4 + (m.hi - v) / (m.hi - m.lo) * (H - 8); };
    ctx.strokeStyle = TH.muted; ctx.lineWidth = 1; ctx.beginPath();
    var pen = false;
    for (var x = 0; x < W; x++) {
      if (m.mn[x] === Infinity) continue;
      var a = y(m.mx[x]), b = y(m.mn[x]);
      if (pen) ctx.lineTo(x + 0.5, a); else { ctx.moveTo(x + 0.5, a); pen = true; }
      ctx.lineTo(x + 0.5, Math.max(b, a + 0.75));
    }
    ctx.stroke();
    ['A', 'B'].forEach(function (key) {
      if (marks[key] == null) return;
      var mxp = Math.round(DS.t[marks[key]] / f * W) + 0.5;
      ctx.strokeStyle = TH.mark; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(mxp, 0); ctx.lineTo(mxp, H); ctx.stroke();
    });
    var x0 = view.t0 / f * W, x1 = view.t1 / f * W;
    if (x1 - x0 < W - 0.5) {
      ctx.globalAlpha = 0.62; ctx.fillStyle = TH.bg;
      ctx.fillRect(0, 0, x0, H); ctx.fillRect(x1, 0, W - x1, H);
      ctx.globalAlpha = 1;
      var w = Math.max(3, x1 - x0), xs0 = Math.min(W - w, x0);
      ctx.strokeStyle = TH.ink; ctx.lineWidth = 1.5; ctx.strokeRect(xs0 + 0.75, 0.75, w - 1.5, H - 1.5);
    }
  }

  /* ---------- gestures ---------- */
  function hitMarker(x, W) {
    var span = view.t1 - view.t0, best = null, bd = 22;
    ['A', 'B'].forEach(function (key) {
      if (marks[key] == null) return;
      var d = Math.abs((DS.t[marks[key]] - view.t0) / span * W - x);
      if (d <= bd) { bd = d; best = key; }
    });
    return best;
  }

  function attach(p) {
    var c = p.canvas, pts = new Map(), g = null;
    function px(ev) { return ev.clientX - c.getBoundingClientRect().left; }
    function two() { var a = Array.from(pts.values()); return { d: Math.max(24, Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y)), m: (a[0].x + a[1].x) / 2 }; }
    function timeAt(x) { return view.t0 + x / c._w * (view.t1 - view.t0); }

    c.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      try { c.setPointerCapture(ev.pointerId); } catch (e) {}
      var x = px(ev);
      pts.set(ev.pointerId, { x: x, y: ev.clientY });
      if (pts.size === 1) {
        var hit = hitMarker(x, c._w);
        g = { mode: hit ? 'mark' : 'tap', id: ev.pointerId, x0: x, time: performance.now(), t0: view.t0, span: view.t1 - view.t0, mark: hit };
        if (hit && active !== hit) { active = hit; changed(); }
      } else if (pts.size === 2) {
        var q = two();
        g = { mode: 'pinch', d0: q.d, span: view.t1 - view.t0, tm: timeAt(q.m) };
      }
    });
    c.addEventListener('pointermove', function (ev) {
      var pt = pts.get(ev.pointerId); if (!pt || !g) return;
      var x = px(ev); pt.x = x; pt.y = ev.clientY;
      if (g.mode === 'pinch') {
        if (pts.size < 2) return;
        var q = two(), ns = clampSpan(g.span * g.d0 / q.d);
        setView(g.tm - q.m / c._w * ns, ns);
        return;
      }
      if (ev.pointerId !== g.id) return;
      if (g.mode === 'mark') { var i = nearestIndex(timeAt(x)); if (i !== marks[g.mark]) setMark(g.mark, i); return; }
      if (g.mode === 'tap' && Math.abs(x - g.x0) > 8) g.mode = 'pan';
      if (g.mode === 'pan') setView(g.t0 - (x - g.x0) / c._w * g.span, g.span);
    });
    function end(ev, cancelled) {
      if (!pts.has(ev.pointerId)) return;
      var x = px(ev);
      pts.delete(ev.pointerId);
      if (!cancelled && g && g.mode === 'tap' && ev.pointerId === g.id && performance.now() - g.time < 600) placeMark(nearestIndex(timeAt(x)));
      if (pts.size === 1 && g && g.mode === 'pinch') {
        var rem = Array.from(pts.entries())[0];
        g = { mode: 'pan', id: rem[0], x0: rem[1].x, t0: view.t0, span: view.t1 - view.t0 };
      } else if (pts.size === 0) g = null;
    }
    c.addEventListener('pointerup', function (ev) { end(ev, false); });
    c.addEventListener('pointercancel', function (ev) { end(ev, true); });
    c.addEventListener('wheel', function (ev) {
      if (ev.ctrlKey || ev.metaKey) { ev.preventDefault(); zoom(Math.exp(ev.deltaY * 0.01), timeAt(px(ev))); }
      else if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) { ev.preventDefault(); var sp = view.t1 - view.t0; setView(view.t0 + ev.deltaX / c._w * sp, sp); }
    }, { passive: false });
  }

  (function attachMini() {
    var c = mini.canvas, down = false;
    function go(ev) {
      var x = ev.clientX - c.getBoundingClientRect().left, span = view.t1 - view.t0;
      setView(x / c._w * full() - span / 2, span);
    }
    c.addEventListener('pointerdown', function (ev) { down = true; try { c.setPointerCapture(ev.pointerId); } catch (e) {} go(ev); });
    c.addEventListener('pointermove', function (ev) { if (down) go(ev); });
    c.addEventListener('pointerup', function () { down = false; });
    c.addEventListener('pointercancel', function () { down = false; });
  })();


  /* ---------- analysis: steps, jumps, ranges ---------- */
  var AN = { mode: 'steps', place: 'trunk', method: 'fall', thMode: (window.__thMode || 'fixed'), thMargin: 0.5, lift: 'squat', depth: null, thr: null, res: null };

  function accTotal() {
    var g = DS.groups.filter(function (q) { return q.name === 'Acceleration'; })[0];
    if (!g) return null;
    return (g.series.filter(function (q) { return q.label === 'Total'; })[0] || g.series[g.series.length - 1]).data;
  }
  function windowIdx() {
    if (marks.A != null && marks.B != null && marks.A !== marks.B) return [Math.min(marks.A, marks.B), Math.max(marks.A, marks.B), true];
    return [0, DS.N - 1, false];
  }
  function autoThr(s, i0, i1) {
    var mx = 0; for (var i = i0; i <= i1; i++) if (s[i] > mx) mx = s[i];
    return Math.max(1.5, Math.round((1 + 0.4 * (mx - 1)) * 20) / 20);
  }
  function stats(arr) {
    var n = arr.length; if (!n) return null;
    var sum = 0, mn = Infinity, mx = -Infinity, i;
    for (i = 0; i < n; i++) { sum += arr[i]; if (arr[i] < mn) mn = arr[i]; if (arr[i] > mx) mx = arr[i]; }
    var m = sum / n, v = 0; for (i = 0; i < n; i++) v += (arr[i] - m) * (arr[i] - m);
    return { n: n, mean: m, min: mn, max: mx, sd: n > 1 ? Math.sqrt(v / (n - 1)) : 0 };
  }
  function detectSteps(s, t, i0, i1, thr) {
    var ev = [], last = -1, minSep = 0.12;
    for (var i = Math.max(1, i0); i < i1; i++) {
      if (s[i] < thr || s[i] < s[i - 1] || s[i] <= s[i + 1]) continue;
      if (last >= 0 && t[i] - t[last] < minSep) { if (s[i] > s[last]) { ev[ev.length - 1] = i; last = i; } continue; }
      ev.push(i); last = i;
    }
    return ev;
  }
  /* A flight is a stretch where total acceleration stays under body weight (1 g)
     and dips clearly below it; brief small bumps inside it are ignored.
     Contact is the time between the end of one flight and the start of the next. */
  function detectJumps(s, t, i0, i1) {
    var LV = 1.0, BUMP = 2.0, DIP = 0.7, MINF = 0.08, MAXF = 1.5, n = i1 - i0 + 1, low = new Uint8Array(n), raw = new Uint8Array(n), i, j, k;
    for (i = 0; i < n; i++) { raw[i] = s[i0 + i] < LV ? 1 : 0; low[i] = raw[i]; }
    i = 0;
    while (i < n) {
      if (raw[i]) { i++; continue; }
      j = i; var mx = 0;
      while (j < n && !raw[j]) { if (s[i0 + j] > mx) mx = s[i0 + j]; j++; }
      if (j < n && i > 0 && t[i0 + j] - t[i0 + i] < 0.05 && mx < BUMP) for (k = i; k < j; k++) low[k] = 1;
      i = j;
    }
    var runs = [], st = -1;
    for (i = 0; i <= n; i++) {
      var on = i < n && low[i];
      if (on && st < 0) st = i;
      else if (!on && st >= 0) {
        var mn = Infinity; for (k = st; k < i; k++) if (s[i0 + k] < mn) mn = s[i0 + k];
        var dur = t[i0 + Math.min(i, n - 1)] - t[i0 + st];
        var hole = false; for (k = st + 1; k <= Math.min(i, n - 1); k++) if (t[i0 + k] - t[i0 + k - 1] > 1.5 / DS.fs) hole = true;
        if (dur >= MINF) runs.push({ a: i0 + st, b: i0 + i - 1, ok: st > 0 && i < n && dur <= MAXF && mn < DIP && !hole });
        st = -1;
      }
    }
    var jumps = [];
    runs.forEach(function (r, q) {
      if (!r.ok) return;
      var tf = t[r.b + 1] - t[r.a];
      var jmp = { i0: r.a, i1: r.b, flight: tf, height: 9.81 * tf * tf / 8, contact: null, rsi: null };
      var prev = runs[q - 1];
      if (prev && prev.ok) { var tc = t[r.a] - t[prev.b + 1]; if (tc > 0 && tc <= 1.5) { jmp.contact = tc; jmp.rsi = jmp.height / tc; } }
      jumps.push(jmp);
    });
    return jumps;
  }
  function rangeRows(groupName) {
    var g = DS.groups.filter(function (q) { return q.name === groupName; })[0]; if (!g) return null;
    var w = windowIdx(), rows = [];
    g.series.forEach(function (sr) {
      if (sr.label === 'Total') return;
      var mn = Infinity, mx = -Infinity, pk = 0;
      for (var i = w[0]; i <= w[1]; i++) { var v = sr.data[i]; if (v !== v) continue; if (v < mn) mn = v; if (v > mx) mx = v; if (Math.abs(v) > pk) pk = Math.abs(v); }
      if (mx >= mn) rows.push({ label: sr.label, min: mn, max: mx, range: mx - mn, peak: pk });
    });
    return { unit: g.unit, rows: rows };
  }

  /* One row per detected landing: time to the next one, the contact it belongs to
     (between the flight before and the flight after), the flight that follows,
     and the mean horizontal speed and distance until the next landing. */
  function stepRows(res, t) {
    var fl = res.jumps, ev = res.events, vg = grp('Velocity'), cs = VEL.contacts;
    var hz = vg && VEL.info && (VEL.info.still > 0 || VEL.info.rest) ? vg.series[3].data : null;
    return ev.map(function (p, k) {
      var row = { t: t[p], interval: k < ev.length - 1 ? t[ev[k + 1]] - t[p] : null, contact: null, flight: null, speed: null, length: null }, q;
      if (cs) {
        var best = null;
        for (q = 0; q < cs.length; q++) {
          var lo = cs[q].td != null ? cs[q].td : t[cs[q].p] - 0.1, hi = cs[q].to != null ? cs[q].to : t[cs[q].p] + 0.1;
          if (t[p] >= lo - 0.03 && t[p] <= hi + 0.03) { best = cs[q]; break; }
        }
        if (best) {
          if (best.td != null && best.to != null) row.contact = best.to - best.td;
          for (q = 0; q < fl.length; q++) if (fl[q].t0 === best.to) { row.flight = fl[q].flight; break; }
        }
      }
      if (hz && row.interval != null) {
        var sum = 0, cnt = 0;
        for (q = p; q < ev[k + 1]; q++) if (hz[q] === hz[q]) { sum += hz[q]; cnt++; }
        if (cnt) { row.speed = sum / cnt; row.length = row.speed * row.interval; }
      }
      return row;
    });
  }

  /* ---------- ankle: strides, stance and swing from the shank's rotation ---------- */
  /* The shank mostly rotates about one axis (knee and ankle bending). That axis is found
     as the direction in which the gyroscope varies most; its sign is set so the long,
     smooth forward swing of the leg is positive. */
  function sagittalGyro(i0, i1) {
    var g = grp('Angular velocity'); if (!g || g.series.length < 3) return null;
    var X = g.series[0].data, Y = g.series[1].data, Z = g.series[2].data, n = i1 - i0 + 1, k, i, it;
    var c = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (k = 0; k < n; k++) {
      i = i0 + k; var v = [X[i], Y[i], Z[i]]; if (v[0] !== v[0]) continue;
      for (var a = 0; a < 3; a++) for (var b = 0; b < 3; b++) c[a][b] += v[a] * v[b];
    }
    var e = [1, 0.9, 0.8];
    for (it = 0; it < 50; it++) {
      var r = [c[0][0] * e[0] + c[0][1] * e[1] + c[0][2] * e[2], c[1][0] * e[0] + c[1][1] * e[1] + c[1][2] * e[2], c[2][0] * e[0] + c[2][1] * e[1] + c[2][2] * e[2]];
      var nr = Math.sqrt(r[0] * r[0] + r[1] * r[1] + r[2] * r[2]); if (!nr) return null;
      e = [r[0] / nr, r[1] / nr, r[2] / nr];
    }
    var s = new Float64Array(n);
    for (k = 0; k < n; k++) { i = i0 + k; var q = X[i] * e[0] + Y[i] * e[1] + Z[i] * e[2]; s[k] = q === q ? q : 0; }
    var s5 = lowpass(s, 5, DS.fs), mx = -Infinity, mn = Infinity;
    for (k = 0; k < n; k++) { if (s5[k] > mx) mx = s5[k]; if (s5[k] < mn) mn = s5[k]; }
    if (mx < -mn) for (k = 0; k < n; k++) { s[k] = -s[k]; s5[k] = -s5[k]; }
    return { s: s, s5: s5, i0: i0, i1: i1 };
  }
  /* One stride of the instrumented leg, as seen at the ankle:
     1. forward swing: a long smooth positive hump in the sagittal rotation;
     2. touchdown: within 0.35 s after it, the acceleration suddenly jumps from one sample
        to the next (the impact). Touchdown is the start of that jump;
     3. stance: the shank rolls forward over the foot (rotation moderately negative);
     4. toe-off: the rotation makes a small upward bump as the leg pushes off, then dives
        as the knee folds and the heel comes up. Toe-off is the steepest part of that dive.
     Checked against the open OptoJump dataset of Lubrano et al. (J. Biomech. 2026; shank
     sensor above the lateral malleolus, 10 runners, 15 to 25 km/h), resampled to 200 Hz and
     clipped to 16 g: contact-time error median -4 ms, interquartile range 13 ms. */
  function ankleStrides(tot, t, i0, i1, thr) {
    var S = VEL.sag, out = { events: [], contacts: [] };
    if (!S || S.i0 !== i0 || S.i1 !== i1) return out;
    var n = i1 - i0 + 1, fs = DS.fs, s = S.s, s5 = S.s5, A = grp('Acceleration').series, ax = A[0].data, ay = A[1].data, az = A[2].data, k, q;
    var j = new Float64Array(n);
    for (k = 1; k < n; k++) { var dx = ax[i0 + k] - ax[i0 + k - 1], dy = ay[i0 + k] - ay[i0 + k - 1], dz = az[i0 + k] - az[i0 + k - 1], d = Math.sqrt(dx * dx + dy * dy + dz * dz) * fs / 200; j[k] = d === d ? d : 0; }
    var sl = lowpass(s, 25, fs);
    var srt = Array.prototype.slice.call(s5).sort(function (a, b) { return a - b; }), minH = Math.max(100, 0.5 * srt[Math.floor(srt.length * 0.99)]), gap = Math.round(0.3 * fs), pk = [];
    for (k = 1; k < n - 1; k++) {
      if (s5[k] >= minH && s5[k] >= s5[k - 1] && s5[k] > s5[k + 1]) {
        var last = pk.length - 1;
        if (last >= 0 && k - pk[last] < gap) { if (s5[k] > s5[pk[last]]) pk[last] = k; } else pk.push(k);
      }
    }
    pk.forEach(function (p, idx) {
      var end = Math.min(n - 1, p + Math.round(0.35 * fs)), ip = p, jm = 0;
      for (q = p; q <= end; q++) if (j[q] > jm) { jm = j[q]; ip = q; }
      if (jm < 0.5) return;
      var th = Math.max(0.3, 0.2 * jm), on = ip;
      for (q = Math.max(p + 1, ip - 8); q <= ip; q++) if (j[q] > th) { on = q; break; }
      var ipk = on, e2 = Math.min(n - 1, ip + 4);
      for (q = on; q <= e2; q++) if (tot[i0 + q] > tot[i0 + ipk]) ipk = q;
      if (!(tot[i0 + ipk] >= thr)) return;
      var c = { td: (t[i0 + on - 1] + t[i0 + on]) / 2, to: null, contact: null, swing: t[i0 + p] };
      var next = Math.min(idx < pk.length - 1 ? pk[idx + 1] : n - 1, on + Math.round(0.9 * fs));
      // the early-swing trough: walking back from the next forward swing, the point where
      // the smoothed rotation stops falling. The push-off bump lies between touchdown and it.
      var tr = next;
      while (tr > on && s5[tr] > 0) tr--;
      while (tr > on && s5[tr - 1] <= s5[tr]) tr--;
      var a = on + Math.round(0.05 * fs);
      if (tr > a + 1) {
        var sb = a; for (q = a; q <= tr; q++) if (s[q] > s[sb]) sb = q;
        var sd = -1, dmin = 0, e3 = Math.min(tr, sb + Math.round(0.08 * fs));
        for (q = sb + 1; q <= e3; q++) { var dd = sl[q] - sl[q - 1]; if (dd < dmin) { dmin = dd; sd = q; } }
        if (sd > 0) { var to = (t[i0 + sd - 1] + t[i0 + sd]) / 2, ct = to - c.td; if (ct >= 0.05 && ct <= 0.45) { c.to = to; c.contact = ct; } }
      }
      out.events.push(i0 + ipk); out.contacts.push(c);
    });
    return out;
  }

  /* ---------- thigh: rapid-skipping cycles from the thigh's swing ---------- */
  /* The sagittal angle swings up and down once per cycle. Turning points are taken where the
     angle reverses by at least 15 degrees. A cycle runs from one top of the knee lift to the next. */
  function thighCycles(t, i0, i1) {
    var S = VEL.sag, out = { events: [], cycles: [] };
    if (!S || !S.theta || S.i0 !== i0 || S.i1 !== i1) return out;
    var n = i1 - i0 + 1, th = lowpass(S.theta, 12, DS.fs), s = S.s, tilt = S.tilt, H = 15, ext = [], hiI = 0, loI = 0, dir = 0, k, q;
    for (k = 1; k < n; k++) {
      if (th[k] > th[hiI]) hiI = k;
      if (th[k] < th[loI]) loI = k;
      if (dir <= 0 && th[k] - th[loI] >= H) { ext.push({ i: loI, top: false }); dir = 1; hiI = k; }
      else if (dir >= 0 && th[hiI] - th[k] >= H) { ext.push({ i: hiI, top: true }); dir = -1; loI = k; }
    }
    var tops = [];
    ext.forEach(function (e, x) { if (e.top) tops.push(x); });
    for (k = 0; k < tops.length; k++) {
      var a = ext[tops[k]].i;
      out.events.push(i0 + a);
      if (k === tops.length - 1) break;
      var b = ext[tops[k + 1]].i, m = ext[tops[k] + 1].i, T = t[i0 + b] - t[i0 + a], fv = 0, ev = 0;
      for (q = m; q <= b; q++) if (s[q] > fv) fv = s[q];
      for (q = a; q <= m; q++) if (-s[q] > ev) ev = -s[q];
      out.cycles.push({ time: T, ok: T >= 0.12 && T <= 1.5, rom: th[b] - th[m], lift: tilt[b], flex: fv, ext: ev });
    }
    return out;
  }
  function thighHtml(res) {
    var C = (res.thigh || []).filter(function (c) { return c.ok; }), h = '';
    if (C.length < 2) return '<p class="empty">No repeated thigh swing found in this window. The thigh has to swing through at least 15° each way, and the window should start with you standing still.</p>';
    function col(f) { return stats(C.map(f)); }
    var T = col(function (c) { return c.time; }), R = col(function (c) { return c.rom; }), L = col(function (c) { return c.lift; }), F = col(function (c) { return c.flex; }), E = col(function (c) { return c.ext; });
    var fast = 0; C.forEach(function (c, q) { if (c.time < C[fast].time) fast = q; });
    h += '<div class="stats">';
    h += stat(C.length, '', 'cycles of this leg');
    h += stat((1 / T.mean).toFixed(2), '/s', 'mean cycle rate');
    h += stat((1 / T.min).toFixed(2), '/s', 'max cycle rate, no. ' + (fast + 1));
    h += stat((2 / T.mean).toFixed(2), '/s', 'steps per second, both legs');
    h += stat(ms(T.mean), 'ms', 'mean cycle');
    h += stat((100 * T.sd / T.mean).toFixed(1), '%', 'variation');
    h += stat(R.mean.toFixed(0), '°', 'mean range of motion');
    h += stat(R.min.toFixed(0) + '–' + R.max.toFixed(0), '°', 'smallest to largest range');
    h += stat(L.mean.toFixed(0), '°', 'mean knee-lift angle');
    h += stat(Math.round(F.mean), '°/s', 'mean peak lift speed');
    h += stat(Math.round(F.max), '°/s', 'fastest lift');
    h += stat(Math.round(E.mean), '°/s', 'mean peak drive-down speed');
    h += '</div>';
    h += '<table class="tbl"><thead><tr><th>Cycle</th><th>Time</th><th>Range</th><th>Lift</th><th>Up</th><th>Down</th></tr></thead><tbody>';
    C.forEach(function (c, q) {
      h += '<tr><td>' + (q + 1) + '</td><td>' + ms(c.time) + ' ms</td><td>' + c.rom.toFixed(0) + '°</td><td>' + c.lift.toFixed(0) + '°</td><td>' + Math.round(c.flex) + ' °/s</td><td>' + Math.round(c.ext) + ' °/s</td></tr>';
    });
    h += '</tbody></table>';
    return h + '<p class="empty">Each cycle runs from one top of the knee lift to the next, marked by the triangles. Range is how far the thigh rises from its lowest point to the top that follows. Lift is how far the thigh is tipped from where it was at the start of the window, so start standing upright. Up and Down are the peak rotation speeds while lifting and while driving the leg down. Not yet checked on a real thigh recording.</p>';
  }

  function analyse() {
    var s = accTotal(), t = DS.t, w = windowIdx(), res = { win: w, events: [], jumps: [] };
    if (!s) { AN.res = res; return res; }
    if (AN.mode === 'steps') {
      var ankle = AN.place === 'leg' && VEL.sag;
      if (AN.thr == null) AN.thr = ankle ? Math.max(2.5, Math.round((1 + 0.25 * (autoThr(s, w[0], w[1]) - 1) / 0.4) * 20) / 20) : autoThr(s, w[0], w[1]);
      res.thr = AN.thr; res.ankle = null;
      res.thigh = null;
      if (AN.place === 'thigh') { var tc = thighCycles(t, w[0], w[1]); res.events = tc.events; res.thigh = tc.cycles; res.thr = null; }
      else if (ankle) { var ak = ankleStrides(s, t, w[0], w[1], AN.thr); res.events = ak.events; res.ankle = ak.contacts; }
      else res.events = detectSteps(s, t, w[0], w[1], AN.thr);
      var iv = [], pk = [];
      for (var k = 1; k < res.events.length; k++) iv.push(t[res.events[k]] - t[res.events[k - 1]]);
      res.events.forEach(function (i) { pk.push(s[i]); });
      res.intervals = iv; res.iv = stats(iv); res.pk = stats(pk);
      if (res.events.length > 1) res.rate = (res.events.length - 1) / (t[res.events[res.events.length - 1]] - t[res.events[0]]);
      res.jumps = flightsNow(s, t, w);
      res.rows = stepRows(res, t);
      if (res.ankle) {
        res.rows.forEach(function (r, k) {
          r.contact = res.ankle[k].contact;
          r.flight = r.contact != null && r.interval != null ? r.interval - r.contact : null;
        });
      }
      res.ctS = stats(res.rows.filter(function (r) { return r.contact != null; }).map(function (r) { return r.contact; }));
      res.flS = stats(res.rows.filter(function (r) { return r.flight != null; }).map(function (r) { return r.flight; }));
      res.spS = stats(res.rows.filter(function (r) { return r.speed != null; }).map(function (r) { return r.speed; }));
      res.fast = -1; res.rows.forEach(function (r, k) { if (r.speed != null && (res.fast < 0 || r.speed > res.rows[res.fast].speed)) res.fast = k; });
    } else if (AN.mode === 'bar') {
      res.bar = barReps();
    } else {
      res.jumps = flightsNow(s, t, w);
      res.fl = stats(res.jumps.map(function (j) { return j.flight; }));
      res.ht = stats(res.jumps.map(function (j) { return j.height; }));
      var withC = res.jumps.filter(function (j) { return j.contact != null; });
      res.ct = stats(withC.map(function (j) { return j.contact; }));
      res.rsi = stats(withC.map(function (j) { return j.rsi; }));
    }
    res.angles = rangeRows('Angle'); res.gyro = rangeRows('Angular velocity');
    AN.res = res;
    return res;
  }

  function stat(v, unit, label) { return '<div class="stat"><div class="v">' + v + (unit ? '<small>' + unit + '</small>' : '') + '</div><div class="l">' + label + '</div></div>'; }
  function ms(x) { return Math.round(x * 1000); }

  function renderAnalysis() {
    var res = analyse(), el = $('metrics'), html = '', w = res.win, t = DS.t;
    $('winLabel').textContent = w[2] ? 'A–B, ' + (t[w[1]] - t[w[0]]).toFixed(2) + ' s' : 'whole recording';
    $('placeSeg').style.display = AN.mode === 'steps' ? '' : 'none';
    $('loadBox').style.display = AN.mode === 'bar' ? '' : 'none';
    $('methodSeg').style.display = AN.mode === 'steps' && AN.place === 'trunk' ? '' : 'none';
    $('lvlBox').style.display = AN.mode === 'steps' && AN.place === 'trunk' && AN.method !== 'benson' ? '' : 'none';
    lvlShow();
    var sq = AN.mode === 'bar' && (AN.lift === 'squat' || AN.lift === 'jump');
    $('loadLabel').textContent = AN.lift === 'lpss' ? 'Moving mass' : 'Load';
    $('liftSeg').style.display = AN.mode === 'bar' ? '' : 'none';
    $('thrBox').style.display = sq || (AN.mode === 'steps' && AN.place !== 'thigh') ? '' : 'none';
    if (sq) $('thrVal').textContent = res.bar && res.bar.depthThr != null ? 'depth ≥ ' + Math.round(res.bar.depthThr * 100) + ' cm' : '';
    else if (res.thr != null && AN.place !== 'thigh') $('thrVal').textContent = res.thr.toFixed(2) + ' g';
    if (!accTotal()) { el.innerHTML = '<p class="empty">This file has no acceleration columns, so steps and jumps cannot be detected.</p>'; return; }

    if (AN.mode === 'steps' && AN.place === 'thigh') {
      html += thighHtml(res);
    } else if (AN.mode === 'steps') {
      var n = res.events.length, leg = AN.place === 'leg', one = leg ? 'stride' : 'step', many = leg ? 'strides' : 'steps';
      if (n < 2) {
        html += '<p class="empty">' + (n ? 'One peak' : 'No peaks') + ' above ' + res.thr.toFixed(2) + ' g in this window. Lower the threshold, or place A and B around the part you want to analyse.</p>';
      } else {
        html += '<div class="stats">';
        html += stat(n, '', many + ' detected');
        html += stat(res.rate.toFixed(2), '/s', 'mean ' + one + ' rate');
        var fastI = 0; res.intervals.forEach(function (x, q) { if (x < res.intervals[fastI]) fastI = q; });
        html += stat((1 / res.iv.min).toFixed(2), '/s', 'max ' + one + ' rate, no. ' + (fastI + 1));
        if (leg) html += stat((2 * res.rate).toFixed(2), '/s', 'steps per second, both legs');
        html += stat(ms(res.iv.mean), 'ms', 'mean ' + one);
        html += stat(ms(res.iv.min) + '–' + ms(res.iv.max), 'ms', 'shortest to longest');
        html += stat((100 * res.iv.sd / res.iv.mean).toFixed(1), '%', 'variation');
        html += stat(res.pk.max.toFixed(1), 'g', 'hardest landing');
        if (res.ctS) html += stat(ms(res.ctS.mean), 'ms', 'mean contact');
        if (res.flS) html += stat(ms(res.flS.mean), 'ms', leg ? 'mean swing' : 'mean flight');
        if (res.spS) {
          html += stat(res.spS.mean.toFixed(2), 'm/s', 'mean speed');
          html += stat(res.rows[res.fast].speed.toFixed(2), 'm/s', 'fastest ' + one + ', no. ' + (res.fast + 1));
        }
        html += '</div>';
        var sp = !!res.spS, cap = one.charAt(0).toUpperCase() + one.slice(1);
        html += '<table class="tbl"><thead><tr><th>' + cap + '</th><th>Interval</th><th>Contact</th><th>' + (leg ? 'Swing' : 'Flight') + '</th>' + (sp ? '<th>Speed</th><th>Length</th>' : '') + '</tr></thead><tbody>';
        res.rows.forEach(function (r, k) {
          html += '<tr><td>' + (k + 1) + '</td><td>' + (r.interval != null ? ms(r.interval) + ' ms' : '–') + '</td><td>' + (r.contact != null ? ms(r.contact) + ' ms' : '–') + '</td><td>' + (r.flight != null ? ms(r.flight) + ' ms' : '–') + '</td>' +
            (sp ? '<td>' + (r.speed != null ? r.speed.toFixed(2) + ' m/s' : '–') + '</td><td>' + (r.length != null ? r.length.toFixed(2) + ' m' : '–') + '</td>' : '') + '</tr>';
        });
        html += '</tbody></table>';
        var notes = [];
        if (leg) notes.push('Ankle strides are found from the “Sagittal” rotation trace: each long positive hump is a forward swing. Touchdown is the sudden jump in acceleration that follows it. Toe-off is where the rotation, after a small upward bump at push-off, dives as the heel comes up. The bars under the acceleration and rotation traces mark each contact; swing is the rest of the stride. Against published photocell data for running at 15 to 25 km/h, this rule’s contact times were within 20 ms in 85% of steps (median error −4 ms).');
        if (!sp) notes.push('Speed per ' + one + ' needs a still moment in the window, such as a standing start or stop, to anchor the horizontal velocity.');
        else notes.push('Speed and length come from the integrated horizontal velocity, so treat them as rough.');
        if (!leg) {
          if (VEL.method === 'benson') notes.unshift('Contact follows Benson et al. (2019): touchdown at the braking peak of the fore-aft acceleration, toe-off from the fore-aft signal before the next touchdown. The fore-aft axis was found from the data.');
          else if (AN.method === 'benson') notes.unshift('Benson’s rule needs at least three running steps in the window, so the free-fall rule was used here.');
          else if (VEL.method === 'cal') notes.unshift('Contact follows the linear formula: −15 ms + 0.367 × the original free-fall contact + 0.203 × the stride time (here ' + ms(calibrated.stride) + ' ms). Against published photocell data at 15 to 25 km/h, on runners left out of the fit, 76% of steps were within 20 ms (median error −1 ms), against 46% for the free-fall rule alone. It shrinks differences between runners to about 0.4 of their raw size, because about half of those raw differences come from the mounting, not the running. To follow one athlete over time with the same mounting, “Original” keeps changes at full size. Outside 15 to 25 km/h, as in sprinting, the correction is less certain.');
          else if (AN.method === 'cal') notes.unshift('The linear formula needs at least three steps in the window, so the original rule was used here.');
          else notes.unshift('Contact follows the original free-fall rule: on the ground while vertical acceleration is above the flight floor.');
        }
        html += '<p class="empty">' + notes.join(' ') + '</p>';
      }
    } else if (AN.mode === 'bar') {
      html += barHtml(res);
    } else {
      var J = res.jumps;
      if (!J.length) {
        html += '<p class="empty">No flight phase found between two contacts. Flights show best with the sensor on the lower back or hip.</p>';
      } else {
        html += '<div class="stats">';
        html += stat(J.length, '', J.length === 1 ? 'flight phase' : 'flight phases');
        html += stat(ms(res.fl.mean), 'ms', 'mean flight');
        html += stat((100 * res.ht.mean).toFixed(1), 'cm', 'mean height');
        html += stat((100 * res.ht.max).toFixed(1), 'cm', 'best height');
        if (res.ct) { html += stat(ms(res.ct.mean), 'ms', 'mean contact'); html += stat(res.rsi.mean.toFixed(2), '', 'reactive strength, m/s'); }
        if (VEL.info && VEL.info.level && VEL.info.takeoff.length) html += stat((VEL.info.takeoff.reduce(function (x, y) { return x + y; }, 0) / VEL.info.takeoff.length).toFixed(2), 'm/s', 'mean take-off speed, integrated');
        html += '</div>';
        html += '<table class="tbl"><thead><tr><th>Jump</th><th>Contact</th><th>Flight</th><th>Height</th><th>RSI</th></tr></thead><tbody>';
        J.forEach(function (j, k) {
          html += '<tr><td>' + (k + 1) + '</td><td>' + (j.contact != null ? ms(j.contact) + ' ms' : '–') + '</td><td>' + ms(j.flight) + ' ms</td><td>' + (100 * j.height).toFixed(1) + ' cm</td><td>' + (j.rsi != null ? j.rsi.toFixed(2) : '–') + '</td></tr>';
        });
        html += '</tbody></table>';
      }
    }
    if (AN.mode !== 'bar' && res.angles && res.angles.rows.length) {
      html += '<table class="tbl"><thead><tr><th>Angle</th><th>Min</th><th>Max</th><th>Range</th>' + (res.gyro ? '<th>Peak rate</th>' : '') + '</tr></thead><tbody>';
      res.angles.rows.forEach(function (r, k) {
        var gy = res.gyro && res.gyro.rows.filter(function (q) { return q.label === r.label; })[0];
        html += '<tr><td>' + r.label + '</td><td>' + minus(r.min.toFixed(1)) + '°</td><td>' + minus(r.max.toFixed(1)) + '°</td><td>' + r.range.toFixed(1) + '°</td>' + (gy ? '<td>' + Math.round(gy.peak) + ' °/s</td>' : (res.gyro ? '<td>–</td>' : '')) + '</tr>';
      });
      html += '</tbody></table>';
    }
    if (AN.mode !== 'bar' && !(AN.mode === 'steps' && AN.place === 'thigh')) html += velocityHtml();
    el.innerHTML = html;
  }

  function summaryText() {
    var res = AN.res || analyse(), t = DS.t, w = res.win, L = [];
    var when = ''; try { when = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: DS.naiveTime ? 'UTC' : undefined }).format(new Date(DS.startMs)); } catch (e) {}
    L.push(shortName(DS.device) + (when ? ', ' + when : '') + ', ' + fmtRate(DS.fs));
    L.push(w[2] ? 'Window A–B: ' + t[w[0]].toFixed(3) + '–' + t[w[1]].toFixed(3) + ' s (' + (t[w[1]] - t[w[0]]).toFixed(3) + ' s)' : 'Window: whole recording, ' + DS.dur.toFixed(2) + ' s');
    if (AN.mode === 'steps' && AN.place === 'thigh' && res.thigh) {
      var TC = res.thigh.filter(function (c) { return c.ok; });
      if (TC.length) {
        var tm = 0, rm = 0, tmin = Infinity; TC.forEach(function (c) { tm += c.time; rm += c.rom; if (c.time < tmin) tmin = c.time; }); tm /= TC.length; rm /= TC.length;
        L.push('Thigh: ' + TC.length + ' cycles, mean rate ' + (1 / tm).toFixed(2) + '/s, max ' + (1 / tmin).toFixed(2) + '/s, mean range ' + rm.toFixed(0) + '°');
        L.push('Per cycle (ms, range °, up °/s, down °/s): ' + TC.map(function (c) { return ms(c.time) + ' ' + c.rom.toFixed(0) + ' ' + Math.round(c.flex) + ' ' + Math.round(c.ext); }).join('; '));
      }
    }
    if (AN.mode === 'steps' && AN.place !== 'thigh' && res.events.length > 1) {
      var leg = AN.place === 'leg', one = leg ? 'stride' : 'step';
      L.push(res.events.length + ' ' + one + 's, ' + res.rate.toFixed(2) + '/s' + (leg ? ' (about ' + (2 * res.rate).toFixed(2) + ' steps/s)' : '') + ', mean ' + ms(res.iv.mean) + ' ms, ' + ms(res.iv.min) + '–' + ms(res.iv.max) + ' ms, max rate ' + (1 / res.iv.min).toFixed(2) + '/s, variation ' + (100 * res.iv.sd / res.iv.mean).toFixed(1) + '%, peak ' + res.pk.max.toFixed(1) + ' g');
      L.push('Intervals (ms): ' + res.intervals.map(ms).join(' '));
      if (res.ctS && AN.place === 'leg') L.push('Contact, ankle: mean ' + ms(res.ctS.mean) + ' ms (' + ms(res.ctS.min) + '–' + ms(res.ctS.max) + '); swing: mean ' + ms(res.flS.mean) + ' ms');
      if (res.ctS && AN.place !== 'leg') L.push('Contact (' + (VEL.method === 'benson' ? 'Benson 2019' : VEL.method === 'cal' ? 'linear formula' : 'original free-fall rule') + '): mean ' + ms(res.ctS.mean) + ' ms (' + ms(res.ctS.min) + '–' + ms(res.ctS.max) + '); flight: mean ' + ms(res.flS.mean) + ' ms (' + ms(res.flS.min) + '–' + ms(res.flS.max) + ')');
      if (res.spS) L.push('Speed per ' + one + ' (rough): mean ' + res.spS.mean.toFixed(2) + ' m/s, fastest ' + res.rows[res.fast].speed.toFixed(2) + ' m/s at no. ' + (res.fast + 1) + '; m/s: ' + res.rows.filter(function (r) { return r.speed != null; }).map(function (r) { return r.speed.toFixed(2); }).join(' '));
    } else if (AN.mode === 'jumps' && res.jumps.length) {
      L.push(res.jumps.length + ' flight phases, mean flight ' + ms(res.fl.mean) + ' ms, mean height ' + (100 * res.ht.mean).toFixed(1) + ' cm, best ' + (100 * res.ht.max).toFixed(1) + ' cm' + (res.ct ? ', mean contact ' + ms(res.ct.mean) + ' ms, RSI ' + res.rsi.mean.toFixed(2) : ''));
      L.push('Jumps: ' + res.jumps.map(function (j, k) { return (k + 1) + ') ' + (j.contact != null ? ms(j.contact) + '/' : '') + ms(j.flight) + ' ms, ' + (100 * j.height).toFixed(1) + ' cm'; }).join('; '));
    }
    if (AN.mode === 'bar' && res.bar && res.bar.reps.length) {
      var BB = res.bar;
      L.push(BB.reps.length + (BB.lift === 'squat' ? ' squats' : BB.lift === 'jump' ? ' jump squats' : BB.lift === 'snatch' ? ' snatches' : BB.lift === 'lpss' ? ' leg press pushes' : ' lifts') + (BB.load ? (BB.lift === 'lpss' ? ', moving mass ' : ' at ') + BB.load + ' kg' : '') + (BB.lift === 'lpss' && BB.lpss.incline != null ? ', rail incline ' + Math.round(BB.lpss.incline) + '°' : ''));
      BB.reps.forEach(function (r, i) {
        var x = (BB.lift === 'lpss' ? 'Push ' : 'Rep ') + (i + 1) + ': ';
        if (BB.lift === 'lpss') { L.push(x + 'push ' + ms(r.push) + ' ms, to peak ' + ms(r.tpk) + ' ms, release ' + r.v.toFixed(2) + ' m/s' + (r.air != null ? ', air ' + ms(r.air) + ' ms' : '') + (BB.load ? ', peak force ' + Math.round(r.Fpk) + ' N, mean ' + Math.round(r.Fmean) + ' N, impulse ' + r.Imp.toFixed(0) + ' N·s' : ', peak force ' + r.fpk.toFixed(2) + ' sled weights')); return; }
        if (BB.lift === 'jump') x += 'take-off ' + r.vto.toFixed(2) + ' m/s, flight ' + (r.flight != null ? ms(r.flight) + ' ms' : 'not found') + ', height ' + (r.hF != null ? (r.hF * 100).toFixed(1) + ' cm from flight time / ' : '') + (r.hV * 100).toFixed(1) + ' cm from take-off velocity' + (r.hDiff ? ' (heights disagree)' : '') + ', depth ' + (r.depth * 100).toFixed(0) + ' cm, descent ' + r.down.toFixed(2) + ' s, push ' + r.time.toFixed(2) + ' s, mean ' + r.mean.toFixed(2) + ' m/s, propulsive ' + r.prop.toFixed(2) + ', peak ' + r.peak.toFixed(2) + ' m/s';
        else if (BB.lift === 'snatch') x += 'peak ' + r.peak.toFixed(2) + ' m/s, peak height ' + (r.height * 100).toFixed(0) + ' cm' + (r.caught ? ', drop ' + (r.drop * 100).toFixed(0) + ' cm, catch ' + (r.catchH * 100).toFixed(0) + ' cm, finish ' + (r.finishH * 100).toFixed(0) + ' cm, recovery ' + r.recMean.toFixed(2) + ' m/s' : ', no catch found');
        else {
          x += 'mean ' + r.mean.toFixed(2) + ' m/s, propulsive ' + r.prop.toFixed(2) + ', peak ' + r.peak.toFixed(2) + ' m/s, range ' + (r.rom * 100).toFixed(0) + ' cm, ' + r.time.toFixed(2) + ' s';
          if (r.depth != null) x += ', depth ' + (r.depth * 100).toFixed(0) + ' cm, descent ' + r.down.toFixed(2) + ' s';
          if (r.off != null) x += ', bar off the shoulders ' + ms(r.off) + ' ms';
        }
        if (BB.load) x += ', mean power ' + Math.round(r.mp) + ' W, peak ' + Math.round(r.pp) + ' W';
        L.push(x);
      });
      return L.join('\n');
    }
    if (res.angles) res.angles.rows.forEach(function (r) {
      var gy = res.gyro && res.gyro.rows.filter(function (q) { return q.label === r.label; })[0];
      L.push('Angle ' + r.label + ': ' + r.min.toFixed(1) + ' to ' + r.max.toFixed(1) + '°, range ' + r.range.toFixed(1) + '°' + (gy ? ', peak ' + Math.round(gy.peak) + ' °/s' : ''));
    });
    if (VEL.info) L.push('Velocity (integrated' + (VEL.info.rest ? ', end at rest' : '') + '): peak up ' + VEL.info.peakUp.toFixed(2) + ' m/s, peak down ' + VEL.info.peakDown.toFixed(2) + ' m/s, peak horizontal ' + VEL.info.peakH.toFixed(2) + ' m/s');
    if (VEL.info) L.push('Displacement: highest ' + VEL.info.dUp.toFixed(2) + ' m, lowest ' + VEL.info.dDown.toFixed(2) + ' m, horizontal at end ' + VEL.info.dEndH.toFixed(2) + ' m');
    return L.join('\n');
  }
  function toast(msg) { var el = $('toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('on'); }, 1800); }
  function share() {
    var txt = summaryText();
    if (navigator.share) { navigator.share({ text: txt }).catch(function () {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { toast('Summary copied'); }, function () { window.prompt('Copy the summary', txt); });
    else window.prompt('Copy the summary', txt);
  }


  /* ---------- velocity by integration ---------- */
  var VEL = { rest: false, level: true, info: null };
  function grp(name) { return DS.groups.filter(function (q) { return q.name === name; })[0]; }
  function addVelocity() {
    var a = grp('Acceleration'), an = grp('Angular velocity');
    if (!a || !an || a.series.length < 3 || an.series.length < 3) return;
    an.series.push({ label: 'Sagittal', data: new Float32Array(DS.N).fill(NaN), on: true });
    var angG = grp('Angle'); if (angG) angG.series.push({ label: 'Sagittal', data: new Float32Array(DS.N).fill(NaN), on: true });
    a.series.push({ label: 'Vertical', data: new Float32Array(DS.N).fill(NaN), on: true });
    a.series.push({ label: 'Vertical 10 Hz', data: new Float32Array(DS.N).fill(NaN), on: true });
    ['Velocity', 'Displacement'].forEach(function (nm) {
      DS.groups.push({ name: nm, unit: nm === 'Velocity' ? 'm/s' : 'm', series: [
        { label: 'Up', data: new Float32Array(DS.N).fill(NaN), on: true },
        { label: 'Forward', data: new Float32Array(DS.N).fill(NaN), on: true },
        { label: 'Side', data: new Float32Array(DS.N).fill(NaN), on: true },
        { label: 'Horizontal', data: new Float32Array(DS.N).fill(NaN), on: false }] });
    });
  }
  /* ---------- contacts and flights from vertical acceleration ---------- */
  /* Zero-phase 2nd-order Butterworth low-pass (run forward, then backward). */
  function lowpass(x, fc, fs) {
    var n = x.length, K = Math.tan(Math.PI * Math.min(fc, fs * 0.45) / fs), nm = 1 / (1 + Math.SQRT2 * K + K * K);
    var b0 = K * K * nm, b1 = 2 * b0, b2 = b0, a1 = 2 * (K * K - 1) * nm, a2 = (1 - Math.SQRT2 * K + K * K) * nm;
    var y = new Float64Array(n), pass, i, v, o, z1, z2;
    var src = x;
    for (pass = 0; pass < 2; pass++) {
      var first = pass ? src[n - 1] : src[0];
      z1 = first * (1 - b0); z2 = first * (b2 - a2);
      for (i = 0; i < n; i++) {
        var idx = pass ? n - 1 - i : i;
        v = src[idx]; if (v !== v) v = 0;
        o = b0 * v + z1; z1 = b1 * v - a1 * o + z2; z2 = b2 * v - a2 * o;
        y[idx] = o;
      }
      src = y;
    }
    return y;
  }
  /* Step peaks are found on a 10 Hz low-pass of vertical acceleration. The level TH sits
     0.5 g above the flight floor (the low stretches between contacts).
     Touchdown: the foot of the steep rise in the raw signal, where it leaves TH (kept
     unfiltered, because the edge is sharp; small bumps before landing are skipped).
     Toe-off: the raw signal's fall through TH; the low-pass only decides which fall it is,
     so the ripple after push-off cannot be mistaken for it. Both are interpolated
     between samples. */
  function findContacts(i0, av, n) {
    var t = DS.t, af = lowpass(av, 10, DS.fs), TH = 0.3, PK = 1.5, peaks = [], out = [], i;
    for (i = 1; i < n - 1; i++) {
      if (af[i] > PK && af[i] >= af[i - 1] && af[i] > af[i + 1]) {
        var last = peaks.length - 1;
        if (last >= 0 && t[i0 + i] - t[i0 + peaks[last]] < 0.15) { if (af[i] > af[peaks[last]]) peaks[last] = i; }
        else peaks.push(i);
      }
    }
    if (peaks.length >= 2) {
      var seg = Array.prototype.slice.call(af, peaks[0], peaks[peaks.length - 1] + 1).sort(function (a, b) { return a - b; });
      var floor = seg[Math.floor(seg.length * 0.2)];
      TH = Math.min(0.8, Math.max(0.2, floor + 0.5));
      if (AN.thMode === 'manual') TH = Math.max(0.05, floor + AN.thMargin);
    }
    function cross(x, k) { var d = x[k] - x[k - 1]; return t[i0 + k - 1] + (d ? (TH - x[k - 1]) / d : 0) * (t[i0 + k] - t[i0 + k - 1]); }
    function detect(lv) {
    var out = [], TH0 = TH;
    peaks.forEach(function (p) {
      var j = p, k = p, td = null, to = null, q, L = lv && lv[p];
      TH = L && L.to != null ? L.to : TH0;
      while (j < n - 1 && af[j] >= TH) j++;
      if (af[j] < TH && t[i0 + j] - t[i0 + p] < 1) {
        to = cross(af, j);
        // the low-pass only picks which fall is the toe-off; the time is read on the raw signal
        var bestTo = null, span = Math.round(0.04 * DS.fs);
        for (q = Math.max(1, j - span); q <= Math.min(n - 1, j + span); q++) {
          if (av[q - 1] >= TH && av[q] < TH) { var tc = cross(av, q); if (bestTo == null || Math.abs(tc - to) < Math.abs(bestTo - to)) bestTo = tc; }
        }
        if (bestTo != null) to = bestTo;
      }
      TH = L && L.td != null ? L.td : TH0;
      while (k > 0 && af[k] >= TH) k--;
      if (af[k] < TH && t[i0 + p] - t[i0 + k] < 1) {
        td = t[i0 + k];
        var a = Math.max(1, k - 10);
        for (q = a; q <= p; q++) {
          if (av[q] >= 2) {
            while (q - 1 >= a && av[q - 1] < av[q] && av[q - 1] >= TH) q--;
            td = av[q - 1] < TH && av[q] > av[q - 1] ? cross(av, q) : t[i0 + q];
            break;
          }
        }
      }
      var prev = out[out.length - 1];
      if (prev && to != null && prev.to === to) return;
      out.push({ p: i0 + p, td: td, to: to });
    });
    TH = TH0;
    return out;
    }
    out = detect();
    /* Auto level (default): take the flights found with the first level, drop the last 30 ms
       before each touchdown (the landing's rising edge), and set the level at the 95th
       percentile of the remaining raw flight samples, just above the flight ripple. Then
       find touchdown and toe-off again with it. */
    if (AN.thMode === 'auto' && out.length >= 3) {
      var fl = [], cut = 0.03, z;
      for (z = 1; z < out.length; z++) {
        var f0 = out[z - 1].to, f1 = out[z].td;
        if (f0 == null || f1 == null || f1 - cut - f0 < 0.02) continue;
        for (i = 0; i < n; i++) { var ti = t[i0 + i]; if (ti > f0 && ti < f1 - cut && isFinite(av[i])) fl.push(av[i]); }
      }
      if (fl.length >= 20) {
        fl.sort(function (x, y) { return x - y; });
        TH = Math.min(0.8, Math.max(0.05, fl[Math.floor(fl.length * 0.95)]));
        out = detect();
      }
    }
    /* Each flight: every flight gets its own level, the 95th percentile of its raw samples from
       toe-off to 30 ms before touchdown. A contact's touchdown uses the flight before it, its
       toe-off the flight after it; where a flight is missing, the run's level is kept. */
    if (AN.thMode === 'flight' && out.length >= 2) {
      var lvF = [], lv = {}, zz, cutF = 0.03;
      for (zz = 1; zz < out.length; zz++) {
        var g0 = out[zz - 1].to, g1 = out[zz].td, xs = [];
        if (g0 != null && g1 != null && g1 - cutF - g0 >= 0.02) {
          for (i = 0; i < n; i++) { var tj = t[i0 + i]; if (tj > g0 && tj < g1 - cutF && isFinite(av[i])) xs.push(av[i]); }
        }
        if (xs.length >= 4) { xs.sort(function (x, y) { return x - y; }); lvF[zz] = Math.min(0.8, Math.max(0.05, xs[Math.floor(xs.length * 0.95)])); }
      }
      for (zz = 0; zz < out.length; zz++) lv[out[zz].p - i0] = { td: lvF[zz] != null ? lvF[zz] : null, to: lvF[zz + 1] != null ? lvF[zz + 1] : null };
      out = detect(lv);
      findContacts.levels = lvF.filter(function (x) { return x != null; });
    }
    findContacts.TH = TH; findContacts.af = af;
    return out;
  }
  /* Lower back, calibrated: the free-fall rule's contact corrected with the running rhythm.
     Fitted on published photocell data (Lubrano et al. 2026: 10 runners, 15 to 25 km/h, 354 steps,
     resampled to 200 Hz and clipped at 16 g):
        contact = −15 ms + 0.367 × free-fall contact + 0.203 × stride time (median, both feet)
     Tested on trials left out of the fit (five folds): median error −1 ms, IQR 21 ms, 76% of
     steps within 20 ms, against −12 ms, IQR 41 ms and 46% for the free-fall rule alone.
     The touchdown is kept; only the toe-off moves. */
  function calibrated(cs) {
    var iv = [], k;
    for (k = 0; k + 1 < cs.length; k++) if (cs[k].td != null && cs[k + 1].td != null) { var d = cs[k + 1].td - cs[k].td; if (d > 0.15 && d < 1) iv.push(d); }
    if (iv.length < 2) return null;
    iv.sort(function (a, b) { return a - b; });
    var stride = 2 * (iv.length % 2 ? iv[iv.length >> 1] : (iv[iv.length / 2 - 1] + iv[iv.length / 2]) / 2);
    calibrated.stride = stride;
    return cs.map(function (c) {
      if (c.td == null || c.to == null) return c;
      var ct = -0.015 + 0.3674 * (c.to - c.td) + 0.2031 * stride;
      return { p: c.p, td: c.td, to: c.td + ct, raw: c.to };
    });
  }
  function flightsFrom(cs) {
    var t = DS.t, out = [], brk = 1.5 / DS.fs;
    for (var k = 0; k < cs.length - 1; k++) {
      var a = cs[k], b = cs[k + 1];
      if (a.to == null || b.td == null) continue;
      var tf = b.td - a.to; if (tf < 0.04 || tf > 1.5) continue;
      var ia = lowerBound(t, a.to), ib = lowerBound(t, b.td) - 1, hole = false;
      for (var q = Math.max(1, ia); q <= Math.min(DS.N - 1, ib + 1); q++) if (t[q] - t[q - 1] > brk) hole = true;
      if (hole || ib < ia) continue;
      var j = { i0: ia, i1: ib, t0: a.to, t1: b.td, flight: tf, height: 9.81 * tf * tf / 8, contact: a.td != null ? a.to - a.td : null, rsi: null };
      if (j.contact != null) j.rsi = j.height / j.contact;
      out.push(j);
    }
    return out;
  }
  function flightsNow(s, t, w) {
    if (VEL.flights && VEL.win && VEL.win[0] === w[0] && VEL.win[1] === w[1]) return VEL.flights;
    return detectJumps(s, t, w[0], w[1]);
  }

  /* Orientation is rebuilt here from the gyroscope (with a weak pull of "up"
     towards the average measured acceleration), not taken from the sensor's own
     angles, which jump during flights and impacts. Acceleration is turned into
     the ground frame, gravity removed, and the rest summed over the window.
     With "Level ground", vertical velocity is pinned to zero at the top of every
     flight and height to zero at every landing. */
  function pinned(arr, anchors) {
    if (!anchors.length) return;
    anchors.sort(function (a, b) { return a - b; });
    var err = anchors.map(function (k) { return arr[k]; }), q = 0, n = arr.length;
    for (var k = 0; k < n; k++) {
      while (q < anchors.length - 1 && k >= anchors[q + 1]) q++;
      var e;
      if (k <= anchors[0]) e = err[0];
      else if (q >= anchors.length - 1) e = err[anchors.length - 1];
      else { var f = (k - anchors[q]) / (anchors[q + 1] - anchors[q]); e = err[q] + (err[q + 1] - err[q]) * f; }
      arr[k] -= e;
    }
  }
  /* Which way is "up", worked out once per recording.
     1. Find every still stretch in the whole recording (total acceleration steady at 1 g).
        Where the gyroscope is quiet too, its reading there is its own offset.
     2. Track how the sensor turns from the first sample on, with the gyroscope alone.
     3. Turn every still sample back to the sensor's orientation at the first sample and average
        them: that is gravity, so it gives "up" exactly, wherever in the recording you stood still.
        Only if the recording has no still stretch at all, average all of it (up to a minute)
        instead: over whole steps of steady running the average push is "up", but while speeding
        up or slowing down it leans, so a still moment in the recording is always better. */
  function recOrient(barMode) {
    var key = barMode ? 'b' : 'r';
    DS._ori = DS._ori || {};
    if (DS._ori[key]) return DS._ori[key];
    var N = DS.N, t = DS.t, fs = DS.fs, D = Math.PI / 180, brk = 1.5 / fs;
    var A = grp('Acceleration').series, W = grp('Angular velocity').series;
    var ax = A[0].data, ay = A[1].data, az = A[2].data, gx = W[0].data, gy = W[1].data, gz = W[2].data;
    var m = Math.max(3, Math.round((barMode ? 0.3 : 0.25) * fs)), mask = new Uint8Array(N), k, q, any = false;
    var gb = [0, 0, 0], gbn = 0, B1 = [], B2 = [], B3 = [], hm = m >> 1;
    for (k = 0; k + m <= N; k += m) {
      var s1 = 0, s2 = 0, gr = 0, g1 = 0, g2 = 0, g3 = 0, h1 = 0, h2 = 0, h3 = 0;
      for (q = k; q < k + m; q++) { var mg = Math.sqrt(ax[q] * ax[q] + ay[q] * ay[q] + az[q] * az[q]); s1 += mg; s2 += mg * mg; gr += gx[q] * gx[q] + gy[q] * gy[q] + gz[q] * gz[q]; g1 += gx[q]; g2 += gy[q]; g3 += gz[q];
        var sg = q < k + hm ? 1 / hm : -1 / (m - hm); h1 += ax[q] * sg; h2 += ay[q] * sg; h3 += az[q] * sg; }
      s1 /= m; s2 = Math.sqrt(Math.max(0, s2 / m - s1 * s1)); gr /= m;
      var gsd = Math.sqrt(Math.max(0, gr - (g1 * g1 + g2 * g2 + g3 * g3) / (m * m))); gr = Math.sqrt(gr);
      var quiet = barMode ? (s2 < 0.02 && gsd < 3) : (s2 < 0.03 && gr < 25);
      if (quiet && Math.abs(s1 - 1) < 0.08 && t[k + m - 1] - t[k] < (m + 2) / fs) {
        any = true; for (q = k; q < k + m; q++) mask[q] = 1;
        // The gyroscope's own offset is read only where gravity keeps pointing the same way in the
        // sensor: a bar rolling slowly, or a body swaying, also gives a steady total of 1 g.
        if (gsd < 3 && Math.max(Math.abs(h1), Math.abs(h2), Math.abs(h3)) < 0.004) { B1.push(g1 / m); B2.push(g2 / m); B3.push(g3 / m); }
      }
    }
    if (B1.length) {
      var med = function (a) { a.sort(function (x, y) { return x - y; }); var c = a.length >> 1; return a.length % 2 ? a[c] : (a[c - 1] + a[c]) / 2; };
      gb = [med(B1), med(B2), med(B3)]; gbn = B1.length;
      if (Math.max(Math.abs(gb[0]), Math.abs(gb[1]), Math.abs(gb[2])) > 2) { gb = [0, 0, 0]; gbn = 0; }
    }
    var PW = new Float64Array(N), PX = new Float64Array(N), PY = new Float64Array(N), PZ = new Float64Array(N);
    var pw = 1, px = 0, py = 0, pz = 0, u = [0, 0, 0], lim = any ? N : Math.min(N, Math.round(60 * fs));
    for (k = 0; k < N; k++) {
      if (k > 0) {
        var dt = t[k] - t[k - 1]; if (dt > brk) dt = 0;
        var o1 = ((gx[k] + gx[k - 1]) / 2 - gb[0]) * D, o2 = ((gy[k] + gy[k - 1]) / 2 - gb[1]) * D, o3 = ((gz[k] + gz[k - 1]) / 2 - gb[2]) * D;
        var on = Math.sqrt(o1 * o1 + o2 * o2 + o3 * o3), h = on * dt;
        if (h > 1e-12 && h === h) {
          var sh = Math.sin(h / 2) / on, cw = Math.cos(h / 2), cx = o1 * sh, cy = o2 * sh, cz = o3 * sh;
          var tw = pw * cw - px * cx - py * cy - pz * cz, tx = pw * cx + px * cw + py * cz - pz * cy, ty = pw * cy - px * cz + py * cw + pz * cx, tz = pw * cz + px * cy - py * cx + pz * cw;
          var tn = Math.sqrt(tw * tw + tx * tx + ty * ty + tz * tz); pw = tw / tn; px = tx / tn; py = ty / tn; pz = tz / tn;
        }
      }
      PW[k] = pw; PX[k] = px; PY[k] = py; PZ[k] = pz;
      if (any ? !mask[k] : k >= lim) continue;
      var b1 = ax[k], b2 = ay[k], b3 = az[k]; if (b1 !== b1) continue;
      u[0] += (1 - 2 * (py * py + pz * pz)) * b1 + 2 * (px * py - pw * pz) * b2 + 2 * (px * pz + pw * py) * b3;
      u[1] += 2 * (px * py + pw * pz) * b1 + (1 - 2 * (px * px + pz * pz)) * b2 + 2 * (py * pz - pw * px) * b3;
      u[2] += 2 * (px * pz - pw * py) * b1 + 2 * (py * pz + pw * px) * b2 + (1 - 2 * (px * px + py * py)) * b3;
    }
    var un = Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]) || 1;
    return (DS._ori[key] = { pw: PW, px: PX, py: PY, pz: PZ, up0: [u[0] / un, u[1] / un, u[2] / un], gb: gb, hasBias: gbn > 0, hasStill: any });
  }

  /* ---------- lower back: Benson et al. 2019 ---------- */
  /* Zero-phase 4th-order Butterworth low-pass (two second-order sections, forward then backward). */
  function lowpass4(x, fc, fs) {
    var n = x.length, y = Float64Array.from(x), K = Math.tan(Math.PI * Math.min(fc, fs * 0.45) / fs), pass, sec, i;
    for (i = 0; i < n; i++) if (y[i] !== y[i]) y[i] = 0;
    for (pass = 0; pass < 2; pass++) {
      for (sec = 0; sec < 2; sec++) {
        var Q = sec ? 1.3065630 : 0.5411961, nm = 1 / (1 + K / Q + K * K);
        var b0 = K * K * nm, b1 = 2 * b0, b2 = b0, a1 = 2 * (K * K - 1) * nm, a2 = (1 - K / Q + K * K) * nm;
        var first = pass ? y[n - 1] : y[0], z1 = first * (1 - b0), z2 = first * (b2 - a2);
        for (i = 0; i < n; i++) {
          var idx = pass ? n - 1 - i : i, v = y[idx], o = b0 * v + z1;
          z1 = b1 * v - a1 * o + z2; z2 = b2 * v - a2 * o; y[idx] = o;
        }
      }
    }
    return y;
  }
  function peaksApart(x, dist, minH) {
    var c = [], i, keep = [];
    for (i = 1; i < x.length - 1; i++) if (x[i] > x[i - 1] && x[i] >= x[i + 1] && (minH == null || x[i] >= minH)) c.push(i);
    c.sort(function (a, b) { return x[b] - x[a]; });
    c.forEach(function (p) { for (var q = 0; q < keep.length; q++) if (Math.abs(keep[q] - p) < dist) return; keep.push(p); });
    return keep.sort(function (a, b) { return a - b; });
  }
  /* The algorithm itself, ported from the open MATLAB adaptation in Kiernan et al.'s REID package of
     the code published with Benson, Clermont, Watari, Exley and Ferber, Sensors 19 (2019) 1483.
     ap: fore-aft acceleration, forwards positive; vt: vertical; both low-passed at 10 Hz.
     P: peaks of the vertical signal, one per step. Between two such peaks, touchdown is the
     braking peak (most backward fore-aft acceleration), and the toe-off of the step before
     is an earlier braking-side peak or, failing that, the peak of fore-aft jerk. */
  function bensonCore(ap, vt, P, fs) {
    var IC = {}, TC = {}, k, i;
    function tcFromJerk(lo, ic, sig) {
      var mx = lo, J = [], best = -1;
      for (i = lo; i <= ic; i++) if (ap[i] > ap[mx]) mx = i;
      for (i = mx; i < ic; i++) J.push((sig[i + 1] - sig[i]) * fs);
      if (J.length < 3) return mx;
      for (i = 1; i < J.length - 1; i++) if (J[i] > J[i - 1] && J[i] >= J[i + 1] && (best < 0 || J[i] > J[best])) best = i;
      if (best < 0) {
        var ig = Math.ceil(J.length / 10), a0 = 0, b0 = J.length;
        if (J.length > 2 * ig) { a0 = ig; b0 = J.length - ig; }
        best = a0; for (i = a0; i < b0; i++) if (J[i] > J[best]) best = i;
      }
      return mx + best;
    }
    for (k = 1; k < P.length; k++) {
      var a = P[k - 1], b = P[k], locs = [], ic;
      for (i = a + 1; i < b; i++) if (ap[i] < ap[i - 1] && ap[i] <= ap[i + 1]) locs.push(i);
      if (!locs.length) { ic = a; for (i = a; i <= b; i++) if (ap[i] < ap[ic]) ic = i; IC[k] = ic; TC[k - 1] = tcFromJerk(a, ic, ap); }
      else if (locs.length === 1) { ic = locs[0]; IC[k] = ic; TC[k - 1] = tcFromJerk(a, ic, ap); }
      else {
        locs.reverse();
        var order = locs.map(function (q, r) { return r; }).sort(function (x, y) { return ap[locs[x]] - ap[locs[y]] || x - y; });
        var low = 0, lowRank = Infinity, rank = [];
        order.forEach(function (r, pos) { rank[r] = pos + 1; });
        for (i = 0; i < locs.length; i++) { var mr = (rank[i] + i + 1) / 2; if (mr < lowRank) { lowRank = mr; low = i; } }
        ic = locs[low]; IC[k] = ic;
        var prevIc = IC[k - 1] || 0, rest = locs.slice(low + 1).filter(function (q) { return Math.abs(q - prevIc) / fs >= 0.1; });
        TC[k - 1] = rest.length ? Math.max.apply(null, rest) : tcFromJerk(a, ic, vt);
      }
    }
    var ics = [], tcs = [];
    Object.keys(IC).map(Number).sort(function (x, y) { return x - y; }).forEach(function (q) { ics.push({ i: IC[q], p: P[q] }); });
    Object.keys(TC).map(Number).sort(function (x, y) { return x - y; }).forEach(function (q) { tcs.push(TC[q]); });
    while (tcs.length && ics.length && tcs[0] < ics[0].i) tcs.shift();
    while (ics.length && tcs.length && ics[ics.length - 1].i > tcs[tcs.length - 1]) ics.pop();
    var out = [];
    for (k = 0; k < Math.min(ics.length, tcs.length); k++) out.push({ ic: ics[k].i, tc: tcs[k], p: ics[k].p });
    return out;
  }
  /* Preparing the signals as Benson does (sensor axes lined up with gravity, 10 Hz low-pass), plus two
     things the paper takes from a known mounting and this page has to find from the data:
     - the fore-aft axis: the horizontal direction whose pattern repeats on every step
       (side-to-side motion mirrors on alternate steps instead);
     - which way is forwards: the direction of travel when the window contains a still moment,
       otherwise the direction in which the trunk is braked before mid-stance and pushed after. */
  function bensonContacts(i0, n, ax, ay, az, ub, Q, vx, vy, anchored) {
    var fs = DS.fs, t = DS.t, k, i;
    var un = Math.sqrt(ub[0] * ub[0] + ub[1] * ub[1] + ub[2] * ub[2]); if (!un) return null;
    var u = [ub[0] / un, ub[1] / un, ub[2] / un], tt = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], d = tt[0] * u[0] + tt[1] * u[1] + tt[2] * u[2];
    var e1 = [tt[0] - d * u[0], tt[1] - d * u[1], tt[2] - d * u[2]], en = Math.sqrt(e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2]);
    e1 = [e1[0] / en, e1[1] / en, e1[2] / en];
    var e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
    var vt = new Float64Array(n), h1 = new Float64Array(n), h2 = new Float64Array(n);
    for (k = 0; k < n; k++) {
      i = i0 + k; var a = ax[i], b = ay[i], c = az[i]; if (a !== a) { a = 0; b = 0; c = 0; }
      vt[k] = a * u[0] + b * u[1] + c * u[2]; h1[k] = a * e1[0] + b * e1[1] + c * e1[2]; h2[k] = a * e2[0] + b * e2[1] + c * e2[2];
    }
    vt = lowpass4(vt, 10, fs); h1 = lowpass4(h1, 10, fs); h2 = lowpass4(h2, 10, fs);
    var P = peaksApart(vt, Math.max(1, Math.round(0.25 * fs)), 1.5);
    if (P.length < 3) return null;
    var gaps = [], q; for (k = 1; k < P.length; k++) gaps.push(P[k] - P[k - 1]);
    gaps.sort(function (x, y) { return x - y; });
    var L = gaps[gaps.length >> 1], half = L >> 1, best = null, th, c1, s1;
    for (var deg = 0; deg < 180; deg += 5) {
      th = deg * Math.PI / 180; c1 = Math.cos(th); s1 = Math.sin(th);
      var sum = 0, cnt = 0;
      for (k = 1; k < P.length; k++) {
        var pa = P[k - 1], pb = P[k];
        if (pa - half < 0 || pb + half > n || pb - pa > 2 * L) continue;
        var m0 = 0, m1 = 0, len = 2 * half;
        for (q = 0; q < len; q++) { m0 += c1 * h1[pa - half + q] + s1 * h2[pa - half + q]; m1 += c1 * h1[pb - half + q] + s1 * h2[pb - half + q]; }
        m0 /= len; m1 /= len;
        var s00 = 0, s11 = 0, s01 = 0;
        for (q = 0; q < len; q++) { var x0 = c1 * h1[pa - half + q] + s1 * h2[pa - half + q] - m0, x1 = c1 * h1[pb - half + q] + s1 * h2[pb - half + q] - m1; s00 += x0 * x0; s11 += x1 * x1; s01 += x0 * x1; }
        if (s00 > 0 && s11 > 0) { sum += s01 / Math.sqrt(s00 * s11); cnt++; }
      }
      if (cnt && (best == null || sum / cnt > best.score)) best = { score: sum / cnt, th: th };
    }
    if (!best) return null;
    c1 = Math.cos(best.th); s1 = Math.sin(best.th);
    var ap = new Float64Array(n); for (k = 0; k < n; k++) ap[k] = c1 * h1[k] + s1 * h2[k];
    // which way is forwards
    var sgn = 0, db = [c1 * e1[0] + s1 * e2[0], c1 * e1[1] + s1 * e2[1], c1 * e1[2] + s1 * e2[2]], vmax = 0, how = 'travel';
    if (anchored) {
      for (k = 0; k < n; k++) {
        var qw = Q.w[k], qx = Q.x[k], qy = Q.y[k], qz = Q.z[k];
        var dwx = (1 - 2 * (qy * qy + qz * qz)) * db[0] + 2 * (qx * qy - qw * qz) * db[1] + 2 * (qx * qz + qw * qy) * db[2];
        var dwy = 2 * (qx * qy + qw * qz) * db[0] + (1 - 2 * (qx * qx + qz * qz)) * db[1] + 2 * (qy * qz - qw * qx) * db[2];
        sgn += vx[k] * dwx + vy[k] * dwy; var sp = Math.sqrt(vx[k] * vx[k] + vy[k] * vy[k]); if (sp > vmax) vmax = sp;
      }
      if (vmax < 1) sgn = 0;
    }
    if (!sgn) {
      how = 'braking'; var w = Math.round(0.06 * fs);
      P.forEach(function (p) { var m0 = 0, m1 = 0, n0 = 0, n1 = 0; for (q = Math.max(0, p - w); q < p; q++) { m0 += ap[q]; n0++; } for (q = p; q < Math.min(n, p + w); q++) { m1 += ap[q]; n1++; } if (n0 && n1) sgn += m1 / n1 - m0 / n0; });
    }
    if (sgn < 0) for (k = 0; k < n; k++) ap[k] = -ap[k];
    var res = bensonCore(ap, vt, P, fs), out = [];
    res.forEach(function (r) {
      var c = { p: i0 + r.p, td: t[i0 + r.ic], to: t[i0 + r.tc] }, ct = c.to - c.td;
      if (!(ct >= 0.05 && ct <= 0.6)) c.to = null;
      out.push(c);
    });
    bensonContacts.info = { steps: P.length, axisScore: best.score, sign: how };
    return out;
  }

  function computeVelocity() {
    VEL.info = null; VEL.contacts = null; VEL.flights = null; VEL.win = null; VEL.bar = null; VEL.sag = null;
    var vg = grp('Velocity'); if (!vg) return;
    var A = grp('Acceleration').series, W = grp('Angular velocity').series, w = windowIdx(), i0 = w[0], i1 = w[1];
    var t = DS.t, D = Math.PI / 180, G = 9.80665, KP = 0.05, n = i1 - i0 + 1, brk = 1.5 / DS.fs;
    var up = vg.series[0].data, fwV = vg.series[1].data, sdV = vg.series[2].data, hz = vg.series[3].data;
    var dg = grp('Displacement'), dup = dg.series[0].data, fwD = dg.series[1].data, sdD = dg.series[2].data, dhz = dg.series[3].data;
    [up, fwV, sdV, hz, dup, fwD, sdD, dhz].forEach(function (a) { a.fill(NaN); });
    VEL.p3 = null;
    if (n < 4) return;
    VEL.sag = sagittalGyro(i0, i1);
    var ax = A[0].data, ay = A[1].data, az = A[2].data, gxs = W[0].data, gys = W[1].data, gzs = W[2].data, k, i;

    // Which way is "up" at the start of the window, and the gyroscope's own offset.
    // Neither is read from the first instants alone, because a start that is not truly still
    // (or sits in the middle of a run) would tip the whole vertical axis.
    var barMode = AN.mode === 'bar';
    var m = Math.max(3, Math.min(Math.round((barMode ? 0.3 : 0.25) * DS.fs), Math.floor(n / 5))), clipped = false, q;
    var mgs = new Float64Array(n);
    for (k = 0; k < n; k++) { i = i0 + k; mgs[k] = Math.sqrt(ax[i] * ax[i] + ay[i] * ay[i] + az[i] * az[i]); }
    // 1. still stretches anywhere in the window: total acceleration steady at 1 g for a quarter second
    var stillK = [], stillMask = new Uint8Array(n), gbx = 0, gby = 0, gbz = 0, gbn = 0;
    for (k = 0; k + m <= n; k += m) {
      var s1 = 0, s2 = 0, gr = 0, g1 = 0, g2 = 0, g3 = 0;
      for (q = k; q < k + m; q++) { s1 += mgs[q]; s2 += mgs[q] * mgs[q]; i = i0 + q; gr += gxs[i] * gxs[i] + gys[i] * gys[i] + gzs[i] * gzs[i]; g1 += gxs[i]; g2 += gys[i]; g3 += gzs[i]; }
      s1 /= m; s2 = Math.sqrt(Math.max(0, s2 / m - s1 * s1)); gr /= m;
      var gsd = Math.sqrt(Math.max(0, gr - (g1 * g1 + g2 * g2 + g3 * g3) / (m * m))); gr = Math.sqrt(gr);
      // a bar moving at steady speed also reads 1 g, so bar mode asks for a much quieter signal
      var quiet = barMode ? (s2 < 0.02 && gsd < 3) : (s2 < 0.03 && gr < 25);
      if (quiet && Math.abs(s1 - 1) < 0.08 && t[i0 + k + m - 1] - t[i0 + k] < (m + 2) / DS.fs) {
        stillK.push(k);
        for (q = k; q < k + m; q++) stillMask[q] = 1;
        // where the gyroscope is quiet too, what it reads is its own offset
        if (gsd < 3) { gbx += g1; gby += g2; gbz += g3; gbn += m; }
      }
    }
    if (gbn) { gbx /= gbn; gby /= gbn; gbz /= gbn; }
    var atRest = stillK.length > 0 && stillK[0] === 0;
    // 2. "up" comes from the whole recording, not from this window: recOrient() finds it from every
    //    still stretch in the recording and tracks how the sensor has turned since the first sample.
    var RO = recOrient(barMode);
    gbx = RO.gb[0]; gby = RO.gb[1]; gbz = RO.gb[2];
    var pw = RO.pw[i0], px0 = RO.px[i0], py0 = RO.py[i0], pz0 = RO.pz[i0], U0 = RO.up0;
    var ux = (1 - 2 * (py0 * py0 + pz0 * pz0)) * U0[0] + 2 * (px0 * py0 + pw * pz0) * U0[1] + 2 * (px0 * pz0 - pw * py0) * U0[2];
    var uy = 2 * (px0 * py0 - pw * pz0) * U0[0] + (1 - 2 * (px0 * px0 + pz0 * pz0)) * U0[1] + 2 * (py0 * pz0 + pw * px0) * U0[2];
    var uz = 2 * (px0 * pz0 + pw * py0) * U0[0] + 2 * (py0 * pz0 - pw * px0) * U0[1] + (1 - 2 * (px0 * px0 + py0 * py0)) * U0[2];
    var un = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= un; uy /= un; uz /= un;
    var sn = Math.sqrt(ux * ux + uy * uy), ang = Math.atan2(sn, uz), qw, qx, qy, qz;
    if (sn < 1e-9) { qw = uz > 0 ? 1 : 0; qx = uz > 0 ? 0 : 1; qy = 0; qz = 0; }
    else { qw = Math.cos(ang / 2); qx = uy / sn * Math.sin(ang / 2); qy = -ux / sn * Math.sin(ang / 2); qz = 0; }

    var wx = new Float64Array(n), wy = new Float64Array(n), wz = new Float64Array(n), tilt = new Float64Array(n);
    var QW = new Float64Array(n), QX = new Float64Array(n), QY = new Float64Array(n), QZ = new Float64Array(n), ub = [0, 0, 0];
    for (k = 0; k < n; k++) {
      i = i0 + k;
      var a1 = ax[i], a2 = ay[i], a3 = az[i];
      if (a1 !== a1) { a1 = 0; a2 = 0; a3 = 0; }
      if (Math.abs(a1) > 15.9 || Math.abs(a2) > 15.9 || Math.abs(a3) > 15.9) clipped = true;
      if (k > 0) {
        var dt = t[i] - t[i - 1]; if (dt > brk) dt = 0;
        var vx0 = 2 * (qx * qz - qw * qy), vy0 = 2 * (qy * qz + qw * qx), vz0 = 1 - 2 * (qx * qx + qy * qy);
        var ex = a2 * vz0 - a3 * vy0, ey = a3 * vx0 - a1 * vz0, ez = a1 * vy0 - a2 * vx0;
        var r1 = ((gxs[i] + gxs[i - 1]) / 2 - gbx) * D + KP * ex, r2 = ((gys[i] + gys[i - 1]) / 2 - gby) * D + KP * ey, r3 = ((gzs[i] + gzs[i - 1]) / 2 - gbz) * D + KP * ez;
        var rn = Math.sqrt(r1 * r1 + r2 * r2 + r3 * r3), th = rn * dt;
        if (th > 1e-12 && th === th) {
          var sh = Math.sin(th / 2) / rn, dw = Math.cos(th / 2), dx = r1 * sh, dy = r2 * sh, dz = r3 * sh;
          var nw = qw * dw - qx * dx - qy * dy - qz * dz, nx = qw * dx + qx * dw + qy * dz - qz * dy, ny = qw * dy - qx * dz + qy * dw + qz * dx, nz = qw * dz + qx * dy - qy * dx + qz * dw;
          var nn = Math.sqrt(nw * nw + nx * nx + ny * ny + nz * nz); qw = nw / nn; qx = nx / nn; qy = ny / nn; qz = nz / nn;
        }
      }
      wx[k] = (1 - 2 * (qy * qy + qz * qz)) * a1 + 2 * (qx * qy - qw * qz) * a2 + 2 * (qx * qz + qw * qy) * a3;
      wy[k] = 2 * (qx * qy + qw * qz) * a1 + (1 - 2 * (qx * qx + qz * qz)) * a2 + 2 * (qy * qz - qw * qx) * a3;
      wz[k] = 2 * (qx * qz - qw * qy) * a1 + 2 * (qy * qz + qw * qx) * a2 + (1 - 2 * (qx * qx + qy * qy)) * a3;
      // how far the sensor has tipped away from its orientation at the start of the window
      var cu = 2 * (qx * qz - qw * qy) * ux + 2 * (qy * qz + qw * qx) * uy + (1 - 2 * (qx * qx + qy * qy)) * uz;
      tilt[k] = Math.acos(Math.max(-1, Math.min(1, cu))) * 180 / Math.PI;
      QW[k] = qw; QX[k] = qx; QY[k] = qy; QZ[k] = qz;
      ub[0] += 2 * (qx * qz - qw * qy); ub[1] += 2 * (qy * qz + qw * qx); ub[2] += 1 - 2 * (qx * qx + qy * qy);
    }
    if (VEL.sag) {
      // sagittal angle: the main-axis rotation summed over time, with slow drift removed
      var SG = VEL.sag, th = new Float64Array(n);
      for (k = 1; k < n; k++) { var dts = t[i0 + k] - t[i0 + k - 1]; if (dts > brk) dts = 0; th[k] = th[k - 1] + (SG.s[k] + SG.s[k - 1]) / 2 * dts; }
      var base = lowpass(th, 0.3, DS.fs), mt = 0, cr = 0;
      for (k = 0; k < n; k++) { th[k] -= base[k]; mt += tilt[k]; }
      mt /= n;
      // on the thigh, make "knee up" positive: lifting the knee is what tips the sensor most
      if (AN.place === 'thigh') {
        for (k = 0; k < n; k++) cr += th[k] * (tilt[k] - mt);
        if (cr < 0) for (k = 0; k < n; k++) { th[k] = -th[k]; SG.s[k] = -SG.s[k]; SG.s5[k] = -SG.s5[k]; }
      }
      SG.theta = th; SG.tilt = tilt;
      var sg = W.filter(function (q) { return q.label === 'Sagittal'; })[0];
      if (sg) { sg.data.fill(NaN); for (k = 0; k < n; k++) sg.data[i0 + k] = SG.s[k]; }
      var agG = grp('Angle'), sa = agG && agG.series.filter(function (q) { return q.label === 'Sagittal'; })[0];
      if (sa) { sa.data.fill(NaN); for (k = 0; k < n; k++) sa.data[i0 + k] = th[k]; }
    }
    // gravity as actually measured: the mean ground-frame acceleration over the still stretches
    var still = [], bx = 0, by = 0, bz = 0, bn = 0;
    stillK.forEach(function (k0) {
      still.push(k0 + (m >> 1));
      for (var q2 = k0; q2 < k0 + m; q2++) { bx += wx[q2]; by += wy[q2]; bz += wz[q2]; bn++; }
    });
    if (bn) { bx /= bn; by /= bn; bz /= bn; } else { bx = 0; by = 0; bz = 1; }

    var vx = new Float64Array(n), vy = new Float64Array(n), vz = new Float64Array(n);
    for (k = 1; k < n; k++) {
      var d2 = t[i0 + k] - t[i0 + k - 1]; if (d2 > brk) d2 = 0;
      var f = G * d2 / 2;
      vx[k] = vx[k - 1] + (wx[k] + wx[k - 1] - 2 * bx) * f;
      vy[k] = vy[k - 1] + (wy[k] + wy[k - 1] - 2 * by) * f;
      vz[k] = vz[k - 1] + (wz[k] + wz[k - 1] - 2 * bz) * f;
    }

    // corrections: zero velocity wherever the sensor is still, and (vertical only) at the top of each flight
    VEL.contacts = findContacts(i0, wz, n); VEL.flights = flightsFrom(VEL.contacts); VEL.win = [i0, i1];
    var vs = A.filter(function (q) { return q.label === 'Vertical'; })[0];
    if (vs) { vs.data.fill(NaN); for (k = 0; k < n; k++) vs.data[i0 + k] = wz[k]; }
    var vf = A.filter(function (q) { return q.label === 'Vertical 10 Hz'; })[0];
    if (vf) { vf.data.fill(NaN); for (k = 0; k < n; k++) vf.data[i0 + k] = findContacts.af[k]; }
    VEL.level10 = findContacts.TH;
    var fl = barMode ? [] : VEL.flights, level = VEL.level && fl.length > 0;
    var T = t[i1] - t[i0], ha = still.slice(), va = still.slice(), BA = null;
    if (barMode) {
      BA = barAnchors(n, wz, bn && bz > 0.5 ? bz : 1, mgs, stillK, m, vz, gxs, gys, gzs, i0);
      if (VEL.rest && BA.anchors.indexOf(n - 1) < 0) BA.anchors.push(n - 1);
      barCorrect(vx, BA); barCorrect(vy, BA); barCorrect(vz, BA);
      still = BA.anchors;
    } else {
      if (VEL.rest) { ha.push(n - 1); va.push(n - 1); }
      if (level) fl.forEach(function (j) { va.push(Math.round((j.i0 + j.i1 + 1) / 2) - i0); });
      pinned(vx, ha.slice()); pinned(vy, ha.slice()); pinned(vz, va);
    }

    var px = new Float64Array(n), py = new Float64Array(n), pz = new Float64Array(n);
    for (k = 1; k < n; k++) {
      var d3 = t[i0 + k] - t[i0 + k - 1]; if (d3 > brk) d3 = 0;
      px[k] = px[k - 1] + (vx[k] + vx[k - 1]) * d3 / 2; py[k] = py[k - 1] + (vy[k] + vy[k - 1]) * d3 / 2; pz[k] = pz[k - 1] + (vz[k] + vz[k - 1]) * d3 / 2;
    }
    if (level) pinned(pz, fl.map(function (j) { return Math.min(n - 1, j.i1 + 1 - i0); }));
    // outside the pinned span the vertical values are unanchored, so they are not shown
    var k0 = 0, k1 = n - 1;
    if (level && va.length >= 2) { k0 = va[0]; k1 = va[va.length - 1]; }

    var info = { atRest: atRest, clipped: clipped, dur: T, rest: VEL.rest, level: level, flights: fl.length, still: still.length,
      takeoff: fl.map(function (j) { return vz[j.i0 - i0]; }),
      peakUp: 0, peakDown: 0, peakH: 0, endUp: vz[k1], endH: 0, dUp: -Infinity, dDown: Infinity, dH: 0, dEndUp: pz[k1], dEndH: 0 };
    // Forward and Side: horizontal axes fixed for the whole window. "Motion" turns them so that
    // Forward is the direction along which the sensor moves most; "Sensor" keeps the direction
    // the sensor's X axis pointed at the start of the window.
    var phi = 0;
    if (VEL.axes !== 'sensor') {
      var cxx = 0, cyy = 0, cxy = 0, sx0 = 0, sy0 = 0;
      for (k = 0; k < n; k++) { cxx += vx[k] * vx[k]; cyy += vy[k] * vy[k]; cxy += vx[k] * vy[k]; sx0 += vx[k]; sy0 += vy[k]; }
      phi = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
      if (sx0 * Math.cos(phi) + sy0 * Math.sin(phi) < 0) phi += Math.PI;
    }
    var cph = Math.cos(phi), sph = Math.sin(phi);
    var P3 = { i0: i0, n: n, vf: new Float64Array(n), vs: new Float64Array(n), vu: vz, pf: new Float64Array(n), ps: new Float64Array(n), pu: pz };
    for (k = 0; k < n; k++) {
      P3.vf[k] = cph * vx[k] + sph * vy[k]; P3.vs[k] = -sph * vx[k] + cph * vy[k];
      P3.pf[k] = cph * px[k] + sph * py[k]; P3.ps[k] = -sph * px[k] + cph * py[k];
      fwV[i0 + k] = P3.vf[k]; sdV[i0 + k] = P3.vs[k]; fwD[i0 + k] = P3.pf[k]; sdD[i0 + k] = P3.ps[k];
    }
    VEL.p3 = P3;
    for (k = 0; k < n; k++) {
      var h = Math.sqrt(vx[k] * vx[k] + vy[k] * vy[k]), ph = Math.sqrt(px[k] * px[k] + py[k] * py[k]);
      hz[i0 + k] = h; dhz[i0 + k] = ph;
      if (h > info.peakH) info.peakH = h; if (ph > info.dH) info.dH = ph;
      if (k === n - 1) { info.endH = h; info.dEndH = ph; }
      if (k < k0 || k > k1) continue;
      up[i0 + k] = vz[k]; dup[i0 + k] = pz[k];
      if (vz[k] > info.peakUp) info.peakUp = vz[k]; if (vz[k] < info.peakDown) info.peakDown = vz[k];
      if (pz[k] > info.dUp) info.dUp = pz[k]; if (pz[k] < info.dDown) info.dDown = pz[k];
    }
    // lower-back running: Benson's published rule replaces the free-fall contacts when it can run
    VEL.method = 'fall';
    if (!barMode && AN.mode === 'steps' && AN.place === 'trunk' && AN.method === 'benson') {
      var bc = bensonContacts(i0, n, ax, ay, az, ub, { w: QW, x: QX, y: QY, z: QZ }, vx, vy, still.length > 0 || VEL.rest);
      if (bc && bc.filter(function (c) { return c.to != null; }).length >= 2) { VEL.contacts = bc; VEL.flights = flightsFrom(bc); VEL.method = 'benson'; }
    }
    if (!barMode && AN.mode === 'steps' && AN.place === 'trunk' && AN.method === 'cal' && VEL.contacts) {
      var cc = calibrated(VEL.contacts);
      if (cc) { VEL.contacts = cc; VEL.flights = flightsFrom(cc); VEL.method = 'cal'; }
    }
    VEL.info = info;
    VEL.bar = { i0: i0, n: n, vz: vz, pz: pz, wx: wx, wy: wy, wz: wz, gv: bn ? [bx, by, bz] : [0, 0, 1], bz: bn && bz > 0.5 ? bz : 1, falls: BA ? BA.falls : [], anchors: BA ? BA.anchors : [] };
  }
  /* ---------- barbell: where velocity can be set to zero ----------
     Two kinds of zero-velocity moments are looked for:
       strict  total acceleration steady at 1 g and hardly any rotation (a third of a second);
       loose   vertical acceleration, smoothed at 1.5 Hz so that bar whip and tremor cancel,
               within 0.025 g of gravity for half a second (a lifter standing with the bar).
     A bar moving at constant speed also reads 1 g, so each candidate is checked against the
     velocity summed since the last accepted one: if that says the bar is still moving, the
     candidate is dropped. Long quiet stretches are always accepted, and so is the first
     candidate after an impact, because impacts are where the sum goes wrong.
     Free fall (total acceleration near zero for at least 0.12 s) is noted too: the landing
     that ends it is too sharp for the sensor, so the error found at the next zero-velocity
     moment is put at that landing instead of being spread evenly. */
  function barAnchors(n, wz, g, mgs, stillK, m, v, gx, gy, gz, i0) {
    var fs = DS.fs, k, q, falls = [], cand = [];
    var mg = new Float64Array(n), vn = new Float64Array(n), gm = new Float64Array(n);
    for (k = 0; k < n; k++) { mg[k] = mgs[k] === mgs[k] ? mgs[k] : 1; vn[k] = wz[k] / g; var a = gx[i0 + k], b = gy[i0 + k], c = gz[i0 + k]; gm[k] = a === a ? Math.sqrt(a * a + b * b + c * c) : 0; }
    var lp = lowpass(mg, 10, fs), sv = lowpass(vn, 1.5, fs), sg = lowpass(gm, 1.5, fs);
    for (k = 0; k < n;) {
      if (lp[k] < 0.45) { var s = k; while (k < n && lp[k] < 0.45) k++; if ((k - s) / fs >= 0.12) falls.push({ s: s, e: k - 1 }); } else k++;
    }
    var strict = new Uint8Array(n);
    for (q = 0; q < stillK.length; q++) {
      var run = 1, j = q; while (j + 1 < stillK.length && stillK[j + 1] - stillK[j] === m) j++;
      run = j - q + 1;
      for (var r = q; r <= j; r++) { cand.push({ k: stillK[r] + (m >> 1), sure: run >= 3 }); for (k = stillK[r]; k < stillK[r] + m; k++) strict[k] = 1; }
      q = j;
    }
    for (k = 0; k < n;) {
      if (Math.abs(sv[k] - 1) < 0.025 && sg[k] < 15) {
        var s2 = k; while (k < n && Math.abs(sv[k] - 1) < 0.025 && sg[k] < 15) k++;
        if ((k - s2) / fs >= 0.5) for (q = s2 + (m >> 1); q < k; q += m) if (!strict[q]) cand.push({ k: q, sure: (k - s2) / fs >= 2 });
      } else k++;
    }
    cand.sort(function (a, b) { return a.k - b.k; });
    var acc = [], rej = [];
    cand.forEach(function (c) {
      if (!acc.length || c.sure) { acc.push(c.k); rej = []; return; }
      var k0 = acc[acc.length - 1], dt = (c.k - k0) / fs, hit = falls.some(function (f) { return f.e >= k0 && f.e < c.k; });
      if (hit || Math.abs(v[c.k] - v[k0]) < Math.min(0.35, 0.08 + 0.03 * dt)) { acc.push(c.k); rej = []; return; }
      // dropped candidates that agree with each other for two seconds are a bar at rest after all
      // (the sum went wrong somewhere, for instance when the bar was put back on the rack)
      rej.push(c.k);
      while (rej.length && Math.abs(v[c.k] - v[rej[0]]) > 0.06) rej.shift();
      if (rej.length >= 4 && (c.k - rej[0]) / fs >= 2) { rej.forEach(function (k2) { acc.push(k2); }); rej = []; }
    });
    return { anchors: acc, falls: falls, fs: fs };
  }
  function barCorrect(arr, BA) {
    var A = BA.anchors.slice().sort(function (a, b) { return a - b; }), n = arr.length, k, q;
    if (!A.length) return;
    var err = A.map(function (a) { return arr[a]; }), hold = Math.round(0.25 * BA.fs);
    for (k = 0; k <= A[0]; k++) arr[k] -= err[0];
    for (k = A[A.length - 1] + 1; k < n; k++) arr[k] -= err[A.length - 1];
    for (q = 0; q + 1 < A.length; q++) {
      var a0 = A[q], a1 = A[q + 1], hits = BA.falls.filter(function (f) { return f.e >= a0 && f.e < a1; }), d = err[q + 1] - err[q];
      if (!hits.length) { for (k = a0 + 1; k <= a1; k++) arr[k] -= err[q] + d * (k - a0) / (a1 - a0); continue; }
      var w = new Float64Array(a1 - a0 + 1), tot = 0;
      hits.forEach(function (f) { for (var j = f.e; j <= Math.min(a1, f.e + hold); j++) { w[j - a0] += f.e - f.s; tot += f.e - f.s; } });
      var c = 0;
      for (k = a0 + 1; k <= a1; k++) { c += w[k - a0]; arr[k] -= err[q] + d * c / tot; }
    }
  }
  function velocityHtml() {
    var v = VEL.info; if (!v) return '';
    var h = '<table class="tbl"><thead><tr><th>Integrated</th><th>Peak up</th><th>Peak down</th><th>Peak horiz.</th><th>End, up</th><th>End, horiz.</th></tr></thead><tbody>' +
      '<tr><td>Velocity, m/s</td><td>' + v.peakUp.toFixed(2) + '</td><td>' + minus(v.peakDown.toFixed(2)) + '</td><td>' + v.peakH.toFixed(2) + '</td><td>' + minus(v.endUp.toFixed(2)) + '</td><td>' + v.endH.toFixed(2) + '</td></tr>' +
      '<tr><td>Displacement, m</td><td>' + v.dUp.toFixed(2) + '</td><td>' + minus(v.dDown.toFixed(2)) + '</td><td>' + v.dH.toFixed(2) + '</td><td>' + minus(v.dEndUp.toFixed(2)) + '</td><td>' + v.dEndH.toFixed(2) + '</td></tr></tbody></table>';
    var warn = [];
    if (!v.still && !v.level) warn.push('Velocity starts from zero at the beginning of the window, and the sensor is never still in it. Include a still moment, or place marker A at one.');
    if (v.clipped) warn.push('The accelerometer reached its ±16 g limit in this window, so velocity after that point is unreliable.');
    if (v.level) warn.push('Vertical values are pinned at ' + v.flights + ' flight' + (v.flights === 1 ? '' : 's') + ', so they hold across them. Horizontal speed is only pinned where the sensor stands still, and stays rough in between.');
    else if (v.dur > 2 && !v.rest) warn.push('Integrated velocity drifts, and displacement drifts faster still. Keep the window to a second or two, or switch on “End at rest” if the sensor is still at the end.');
    if (warn.length) h += '<p class="empty">' + warn.join(' ') + '</p>';
    return h;
  }


  /* ---------- barbell: velocity-based stats per lift ---------- */
  function barReps() {
    var B = VEL.bar; if (!B) return null;
    var t = DS.t, i0 = B.i0, n = B.n, v = B.vz, p = B.pz, a = B.wz, G = 9.80665, fs = DS.fs, reps = [], k = 0, q;
    var load = parseFloat($('barLoad').value); if (!(load > 0)) load = null;
    var lift = AN.lift, ups = [], out = { reps: reps, load: load, lift: lift, still: VEL.info ? VEL.info.still : 0, skipped: 0, depthThr: null };
    if (lift === 'lpss') return legPress(B, load, out);
    // every upward phase of the bar
    while (k < n) {
      if (!(v[k] > 0.03)) { k++; continue; }
      var s0 = k; while (k < n && v[k] > 0.03) k++;
      var e = k - 1;
      while (s0 > 0 && v[s0 - 1] > 0.01) s0--;
      while (e < n - 1 && v[e + 1] > 0.01) e++;
      k = e + 1;
      var pv = 0, ipv = s0;
      for (q = s0; q <= e; q++) if (v[q] > pv) { pv = v[q]; ipv = q; }
      ups.push({ s: s0, e: e, T: t[i0 + e] - t[i0 + s0], rom: p[e] - p[s0], pv: pv, ipv: ipv });
    }
    // velocity, force and power over one upward stretch s..e
    function phase(s, e, ipv, pv) {
      var T = t[i0 + e] - t[i0 + s], rom = p[e] - p[s], pe = e, q2;
      // propulsive part: until the bar first slows faster than gravity alone would slow it
      for (q2 = ipv; q2 <= e; q2++) if (a[q2] / B.bz < 0) { pe = q2; break; }
      var sv = 0, pa = -Infinity, sp = 0, pp = -Infinity, pf = -Infinity, pprof = [];
      for (q2 = s; q2 <= pe; q2++) sv += v[q2];
      for (q2 = s; q2 <= e; q2++) {
        var ac = (a[q2] / B.bz - 1) * G; if (ac > pa) pa = ac;
        // power per kilogram of load, W/kg: (force / load) x velocity; its time profile is drawn by powerSvg
        pprof.push(G * a[q2] / B.bz * v[q2]);
        if (load) { var F = load * G * a[q2] / B.bz, P = F * v[q2]; sp += P; if (P > pp) pp = P; if (F > pf) pf = F; }
      }
      return { t0: t[i0 + s], t1: t[i0 + e], time: T, rom: rom, mean: T > 0 ? rom / T : 0, peak: pv, tPeak: t[i0 + ipv] - t[i0 + s], prop: sv / (pe - s + 1), acc: pa,
        mp: load ? sp / (e - s + 1) : null, pp: load ? pp : null, pf: load ? pf : null, pprof: pprof, pre: 0 };
    }
    if (lift === 'up') {
      ups.forEach(function (u) {
        if (u.T < 0.15 || u.rom < 0.08 || u.pv < 0.2) return;
        var r = phase(u.s, u.e, u.ipv, u.pv); r.bands = [[r.t0, r.t1, 0.1]]; reps.push(r);
      });
      return out;
    }
    if (lift === 'snatch') {
      var from = 0;
      ups.forEach(function (u) {
        if (u.s < from || u.rom < 0.45 || u.pv < 0.9) { if (u.rom >= 0.08 && u.pv >= 0.2 && u.s >= from) out.skipped++; return; }
        var hp = u.rom, f = n - 1, q2, b = -1, mn = u.e;
        // the lift is over when the bar is back near the floor
        for (q2 = u.e; q2 < n; q2++) if (p[q2] - p[u.s] < 0.3 * hp) { f = q2; break; }
        // the catch: the first low point after the top that the bar then rises from
        for (q2 = u.e; q2 <= f; q2++) { if (p[q2] < p[mn]) mn = q2; if (p[q2] - p[mn] >= 0.04) { b = mn; break; } }
        var r = phase(u.s, u.e, u.ipv, u.pv);
        r.height = hp; r.pull = r.time; r.caught = b >= 0;
        r.bands = [[r.t0, r.t1, 0.1]];
        if (b >= 0) {
          var top = b, pm = -Infinity, rv = 0;
          for (q2 = b; q2 <= f; q2++) if (p[q2] > pm) pm = p[q2];
          for (q2 = b; q2 <= f; q2++) if (p[q2] >= pm - 0.02) { top = q2; break; }
          for (q2 = b; q2 <= top; q2++) if (v[q2] > rv) rv = v[q2];
          // a pause at the bottom belongs to neither the drop nor the stand
          var b0 = b, b1 = b;
          for (q2 = u.e; q2 <= b; q2++) if (p[q2] <= p[b] + 0.01) { b0 = q2; break; }
          for (q2 = top; q2 >= b; q2--) if (p[q2] <= p[b] + 0.01) { b1 = q2; break; }
          r.drop = p[u.e] - p[b]; r.catchH = p[b] - p[u.s]; r.finishH = pm - p[u.s];
          r.under = t[i0 + b0] - t[i0 + u.e];
          r.recRom = pm - p[b]; r.recTime = t[i0 + top] - t[i0 + b1]; r.recMean = r.recTime > 0 ? r.recRom / r.recTime : 0; r.recPeak = rv;
          r.total = t[i0 + top] - t[i0 + u.s]; r.tb = t[i0 + b]; r.tTop = t[i0 + top];
          r.bands.push([r.t1, r.tTop, 0.05]);
        }
        reps.push(r); from = f;
      });
      return out;
    }
    /* jump squat: a countermovement (descent) and a push that ends in a flight. With the bar held
       tight on the shoulders, bar and athlete fly together, so the sensor is in free fall (about
       0 g) from take-off to landing. B.falls finds those stretches on a 10 Hz copy of the signal;
       the edges are then timed on the unfiltered vertical acceleration:
         take-off = where the falling edge (the samples between flight level + 0.5 g and + 0.15 g),
                    extended as a straight line, reaches the flight level (median of the middle
                    half of the flight);
         landing  = the same on the rising edge of the impact.
       Flight time = landing − take-off. Heights: g·t²/8 from the flight time (true only if the
       athlete lands in the take-off position) and v²/2g from the take-off velocity.
       Velocity is summed again for each rep from the last still moment before it (velocity zero
       there), with gravity measured at that moment: the recording-wide level and the correction
       between still moments (which, across a landing, puts all the drift at the landing) would
       leave any small error in gravity growing until take-off.
       Depth = drop from standing to the bottom. When the descent starts from a landing (straight
       into the next jump), the recording-wide velocity is used, and standing height is the bar's
       height at the last still moment before that landing's flight.
       Rises with no flight at the end (standing up after a landing, unracking) are left out.
       Validation: simulation only (tests/fixtures/sim-jumpsquat.txt). */
    if (lift === 'jump') {
      var flj = B.falls || [], jc = [], pauseJ = Math.round(1.5 * fs), hb = Math.round(0.15 * fs);
      var anc = (B.anchors || []).slice().sort(function (x, y) { return x - y; });
      var ya = function (k) { return a[k] / B.bz; };
      var tAt = function (k) { return t[i0] + k / fs; };
      // straight line through samples i..j of the vertical acceleration: index where it reaches lev
      var cross = function (i, j, lev) {
        var m2 = j - i + 1, sx = 0, sy = 0, sxx = 0, sxy = 0, q3;
        for (q3 = i; q3 <= j; q3++) { var x = q3 - i, y = ya(q3); sx += x; sy += y; sxx += x * x; sxy += x * y; }
        var den = m2 * sxx - sx * sx, sl = den ? (m2 * sxy - sx * sy) / den : 0, ic = (sy - sl * sx) / m2;
        return sl ? i + (lev - ic) / sl : i;
      };
      var edges = function (f) {
        var lv = [], q3, m0 = f.s + ((f.e - f.s) >> 2), m1 = f.e - ((f.e - f.s) >> 2), mid = (f.s + f.e) >> 1;
        for (q3 = m0; q3 <= m1; q3++) lv.push(ya(q3));
        lv.sort(function (x, y) { return x - y; });
        var fl0 = lv[lv.length >> 1], hi = mid, lo, to, ld = null;
        while (hi > 0 && ya(hi) < fl0 + 0.5) hi--;
        lo = hi + 1; while (lo < mid && ya(lo) > fl0 + 0.15) lo++;
        to = Math.max(hi, Math.min(lo + 1, cross(hi, Math.max(lo, hi + 1), fl0)));
        if (f.e < n - 2) {
          var h2 = mid; while (h2 < n - 1 && ya(h2) < fl0 + 0.5) h2++;
          var l2 = h2 - 1; while (l2 > mid && ya(l2) > fl0 + 0.15) l2--;
          if (h2 < n - 1) ld = Math.max(l2 - 1, Math.min(h2, cross(Math.min(l2, h2 - 1), h2, fl0)));
        }
        return { to: to, land: ld };
      };
      // the numbers of one jump from velocity V and height P (index k is V[k - off]), gravity gl
      var jumpRep = function (V, P, off, gl, from, ce, to, ds0) {
        var vv = function (k) { return V[k - off]; }, pp = function (k) { return P[k - off]; };
        var at = function (f, k) { var k0 = Math.floor(k), fr = k - k0; return f(k0) + (f(k0 + 1) - f(k0)) * fr; };
        var b = -1, q3;
        for (q3 = ce; q3 >= from; q3--) if (vv(q3) <= 0) { b = q3; break; }      // bottom: last moment not rising
        if (b < 0 || b >= ce - 1) return null;
        var ds = ds0 != null ? ds0 : b;
        if (ds0 == null) {                                                     // through a pause at the bottom, then the descent
          var lmt = Math.max(from, b - pauseJ); while (ds > lmt && vv(ds - 1) > -0.03 && vv(ds - 1) < 0.03) ds--;
          var bt = ds; while (ds > from && vv(ds - 1) < -0.01) ds--;
          if (ds === bt) ds = b;
        }
        var pv = 0, ipv = b, dv = 0;
        for (q3 = b; q3 <= ce; q3++) if (vv(q3) > pv) { pv = vv(q3); ipv = q3; }
        for (q3 = ds; q3 <= b; q3++) if (vv(q3) < dv) dv = vv(q3);
        var pe = ce, sv = 0, pa = -Infinity, sp = 0, pP = -Infinity, pf = -Infinity, pprof = [];
        for (q3 = ipv; q3 <= ce; q3++) if (a[q3] / gl < 0) { pe = q3; break; }
        for (q3 = b; q3 <= pe; q3++) sv += vv(q3);
        for (q3 = b; q3 <= ce; q3++) {
          var ac = (a[q3] / gl - 1) * G; if (ac > pa) pa = ac;
          pprof.push(G * a[q3] / gl * vv(q3));                                 // power per kg of load, drawn by powerSvg
          if (load) { var Fq = load * G * a[q3] / gl, Pq = Fq * vv(q3); sp += Pq; if (Pq > pP) pP = Pq; if (Fq > pf) pf = Fq; }
        }
        var r = { t0: t[i0 + b], tTO: tAt(to), vto: at(vv, to), peak: pv, tPeak: t[i0 + ipv] - t[i0 + b], prop: sv / (pe - b + 1), acc: pa,
          mp: load ? sp / (ce - b + 1) : null, pp: load ? pP : null, pf: load ? pf : null, td: t[i0 + ds], downPeak: -dv, b: b, ds: ds, pprof: pprof, pre: 0 };
        r.t1 = r.tTO; r.time = r.tTO - r.t0; r.rom = at(pp, to) - pp(b); r.mean = r.time > 0 ? r.rom / r.time : 0; r.down = r.t0 - r.td;
        return r;
      };
      ups.forEach(function (u) {
        if (u.T < 0.1 || u.pv < 0.2) return;
        var f = null, q2;
        flj.forEach(function (x) { if (!f && x.s >= u.s && x.s <= u.e + 2) f = x; });
        if (!f) { out.skipped++; return; }                                   // no flight: not a jump
        var E = edges(f), ce = Math.floor(E.to);
        if (ce <= u.s + 1 || ce >= n - 2) { out.skipped++; return; }
        var d = u.s, lim = Math.max(0, u.s - pauseJ);
        while (d > lim && v[d - 1] > -0.03 && v[d - 1] < 0.03) d--;           // a pause at the bottom
        var bot = d; while (d > 0 && v[d - 1] < -0.01) d--;                    // the descent
        if (d === bot) d = u.s;
        // a landing in the descent: a flight (rising when the fall began) that ends in it
        var land = null;
        flj.forEach(function (x) { if (x !== f && v[x.s] > 0.2 && (x.e >= d - 0.05 * fs && x.e <= u.s || (x.s <= d && x.e >= d))) land = x; });
        var r = null, how = 'stand', a0 = -1;
        anc.forEach(function (k2) { if (k2 <= d) a0 = k2; });
        if (!land && a0 >= hb && d - a0 <= 3 * fs && !flj.some(function (x) { return x.s >= a0 && x.s < d; })) {
          // sum velocity again from the still moment a0, with gravity measured around it
          var gl = 0, cnt = 0, L = ce + 3 - a0, VL = new Float64Array(L), PL = new Float64Array(L), cf = G / (2 * fs);
          for (q2 = a0 - hb; q2 <= Math.min(n - 1, a0 + hb); q2++) { gl += a[q2]; cnt++; }
          gl /= cnt;
          for (q2 = 1; q2 < L && a0 + q2 < n; q2++) { VL[q2] = VL[q2 - 1] + (a[a0 + q2] + a[a0 + q2 - 1] - 2 * gl) * cf; PL[q2] = PL[q2 - 1] + (VL[q2] + VL[q2 - 1]) / (2 * fs); }
          r = jumpRep(VL, PL, a0, gl, a0, ce, E.to, null);
          if (r) r.depth = PL[r.ds - a0] - PL[r.b - a0];
        } else {
          var ds0 = null, ref = d;
          if (land) {
            var EL = edges(land); ds0 = EL.land != null ? Math.min(u.s, Math.ceil(EL.land)) : Math.min(u.s, land.e + 1);
            ref = -1; anc.forEach(function (k2) { if (k2 < land.s) ref = k2; });
            if (ref < 0) { ref = ds0; how = 'landing'; } else how = 'still';
          }
          r = jumpRep(v, p, 0, B.bz, Math.max(0, (ds0 != null ? ds0 : d) - 1), ce, E.to, ds0);
          if (r) r.depth = p[land ? ref : r.ds] - p[r.b];
        }
        if (!r) { out.skipped++; return; }
        r.depthFrom = how;
        r.tLand = E.land != null ? tAt(E.land) : null;
        r.flight = r.tLand != null ? r.tLand - r.tTO : null;
        r.hF = r.flight != null ? G * r.flight * r.flight / 8 : null;
        r.hV = r.vto > 0 ? r.vto * r.vto / (2 * G) : 0;
        if (r.hF != null) { var dh = Math.abs(r.hF - r.hV); r.hDiff = dh > 0.03 || dh > 0.2 * Math.max(r.hF, r.hV); }
        r.bands = [[r.td, r.t0, 0.05], [r.t0, r.tTO, 0.12]];
        if (r.tLand != null) r.bands.push([r.tTO, r.tLand, 0.03]);
        delete r.b; delete r.ds;
        jc.push(r);
      });
      var dmj = 0; jc.forEach(function (r) { if (r.depth > dmj) dmj = r.depth; });
      var autoJ = AN.depth == null, thrJ = autoJ ? Math.max(0.1, Math.round(50 * dmj) / 100) : AN.depth;
      out.depthThr = thrJ;
      jc.forEach(function (r) { if (r.depth >= thrJ) reps.push(r); else out.skipped++; });
      return out;
    }
    // squat (or any lift that goes down, then up): each upward phase with the descent before it
    var falls = B.falls || [], cands = [], pause = Math.round(1.5 * fs);
    ups.forEach(function (u) {
      if (u.T < 0.15 || u.rom < 0.08 || u.pv < 0.2) return;
      var d = u.s, lim = Math.max(0, u.s - pause), q2;
      while (d > lim && v[d - 1] > -0.03 && v[d - 1] < 0.03) d--;           // a pause at the bottom
      var bot = d; while (d > 0 && v[d - 1] < -0.01) d--;                    // the descent
      if (d === bot) d = u.s;
      var land = null, jump = null;
      falls.forEach(function (f) { if (f.e >= d - 0.05 * fs && f.e <= u.s || (f.s <= d && f.e >= d)) land = f; if (f.s >= u.ipv && f.s <= u.e + 2) jump = jump || f; });
      var top = land ? Math.min(u.s, land.e) : d, depth = p[top] - p[u.s], dv = 0;
      for (q2 = d; q2 <= u.s; q2++) if (v[q2] < dv) dv = v[q2];
      cands.push({ u: u, d: d, depth: depth, land: !!land, jump: jump, dv: dv });
    });
    var dmax = 0, pmax = 0;
    cands.forEach(function (c) { if (!c.land && c.depth > dmax) dmax = c.depth; });
    if (!dmax) cands.forEach(function (c) { if (c.depth > dmax) dmax = c.depth; });
    var auto = AN.depth == null, thr = auto ? Math.max(0.1, Math.round(50 * dmax) / 100) : AN.depth;
    out.depthThr = thr;
    cands.forEach(function (c) { if (c.depth >= thr && c.u.pv > pmax) pmax = c.u.pv; });
    cands.forEach(function (c) {
      // automatic: also leave out slow movements and the sink-and-stand after a landing
      var keep = c.depth >= thr && (!auto || (c.u.pv >= 0.35 * pmax && (!c.land || c.u.pv >= 0.5 * pmax)));
      if (!keep) { out.skipped++; return; }
      var u = c.u, ce = c.jump ? Math.max(u.ipv, Math.min(u.e, c.jump.s)) : u.e;
      var r = phase(u.s, ce, u.ipv, u.pv);
      r.depth = c.depth; r.down = t[i0 + u.s] - t[i0 + c.d]; r.downPeak = -c.dv; r.td = t[i0 + c.d];
      r.bands = [[r.td, r.t0, 0.05], [r.t0, r.t1, 0.12]];
      // the bar can leave the shoulders at the top because of its speed: the rise ends there
      if (c.jump) { r.off = t[i0 + c.jump.e] - t[i0 + c.jump.s] + 1 / fs; r.offV = v[c.jump.s]; }
      reps.push(r);
    });
    return out;
  }
  /* ---------- leg press, push and release ("LPSS") ----------
     Meant for a sensor fixed to the moving pad. The pad runs on rails, so its acceleration has
     one direction: found as the direction holding most of the motion (principal axis of the
     gravity-free acceleration, low-passed at 20 Hz), signed so that a push is positive.
     The rail's incline comes from the angle between that axis and gravity.
     While the foot pushes, the force on the pad is  F = m × g × (a + sin(incline)),  with a the
     acceleration along the rail in g and m the moving mass (sled plus plates); friction is ignored.
     A push starts at the foot of the rise in a, and ends (release) when F falls to zero, that is
     when the pad decelerates as fast as gravity alone would slow it. Before the pad moves
     (while the push only builds up against the stops) the sensor feels nothing.
     The pad's return to the stops shows as a second sharp positive peak; the time from release to
     return gives a second, independent estimate of the release speed. */
  function legPress(B, load, out) {
    var t = DS.t, i0 = B.i0, n = B.n, fs = DS.fs, G = 9.80665, k, q;
    // Frame: the sensor's orientation at the first sample, tracked with the gyroscope alone. The
    // usual tilt correction is left out here: it would lean the frame during a long push.
    var RO = recOrient(true), A3 = grp('Acceleration').series, gn = B.bz || 1, gu = RO.up0;
    var dx = new Float64Array(n), dy = new Float64Array(n), dz = new Float64Array(n);
    for (k = 0; k < n; k++) {
      var ii = i0 + k, pw = RO.pw[ii], px = RO.px[ii], py = RO.py[ii], pz = RO.pz[ii], b1 = A3[0].data[ii], b2 = A3[1].data[ii], b3 = A3[2].data[ii];
      if (b1 !== b1) { b1 = gu[0] * gn; b2 = gu[1] * gn; b3 = gu[2] * gn; }
      dx[k] = ((1 - 2 * (py * py + pz * pz)) * b1 + 2 * (px * py - pw * pz) * b2 + 2 * (px * pz + pw * py) * b3) / gn - gu[0];
      dy[k] = (2 * (px * py + pw * pz) * b1 + (1 - 2 * (px * px + pz * pz)) * b2 + 2 * (py * pz - pw * px) * b3) / gn - gu[1];
      dz[k] = (2 * (px * pz - pw * py) * b1 + 2 * (py * pz + pw * px) * b2 + (1 - 2 * (px * px + py * py)) * b3) / gn - gu[2];
    }
    dx = lowpass(dx, 20, fs); dy = lowpass(dy, 20, fs); dz = lowpass(dz, 20, fs);
    var C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], tr = 0, cnt = 0;
    for (k = 0; k < n; k++) {
      var m2 = dx[k] * dx[k] + dy[k] * dy[k] + dz[k] * dz[k]; if (m2 < 0.01) continue;
      var d = [dx[k], dy[k], dz[k]]; cnt++;
      for (var r = 0; r < 3; r++) for (var c2 = 0; c2 < 3; c2++) C[r][c2] += d[r] * d[c2];
    }
    out.lpss = { share: 0, incline: null, rot: 0, sin: 0 };
    if (cnt < 5) return out;
    tr = C[0][0] + C[1][1] + C[2][2];
    var u = [1, 0.7, 0.4];                                          // power iteration for the main axis
    for (q = 0; q < 60; q++) { var w2 = [0, 0, 0]; for (r = 0; r < 3; r++) w2[r] = C[r][0] * u[0] + C[r][1] * u[1] + C[r][2] * u[2]; var nn = Math.hypot(w2[0], w2[1], w2[2]) || 1; u = [w2[0] / nn, w2[1] / nn, w2[2] / nn]; }
    var lam = 0; for (r = 0; r < 3; r++) lam += u[r] * (C[r][0] * u[0] + C[r][1] * u[1] + C[r][2] * u[2]);
    var a = new Float64Array(n);
    for (k = 0; k < n; k++) a[k] = dx[k] * u[0] + dy[k] * u[1] + dz[k] * u[2];
    for (k = 0; k < n; k++) if (Math.abs(a[k]) > 0.1) { if (a[k] < 0) { for (q = 0; q < n; q++) a[q] = -a[q]; u = [-u[0], -u[1], -u[2]]; } break; }
    var sn = u[0] * gu[0] + u[1] * gu[1] + u[2] * gu[2];
    out.lpss = { share: lam / tr, sin: Math.max(0, sn), incline: Math.asin(Math.min(1, Math.abs(sn))) * 180 / Math.PI, rot: 0, axisA: a, i0: i0 };
    sn = Math.max(0, sn);
    var gx = grp('Angular velocity').series, from = 0, pre = 0, post = Math.round(0.06 * fs), wR = Math.max(1, Math.round(0.01 * fs));
    for (k = 1; k < n - 1; k++) {
      if (k < from || !(a[k] > 0.1 && a[k - 1] <= 0.1)) continue;
      var pk = k; while (pk + 1 < n && a[pk + 1] >= a[pk]) pk++;
      var on = k; while (on > 0 && a[on - 1] > 0.02 && a[on - 1] <= a[on]) on--;
      var rel = -1, lim = Math.min(n - 1, pk + Math.round(0.8 * fs));
      for (q = pk; q <= lim; q++) if (a[q] + sn <= 0.03) { rel = q; break; }
      if (rel < 0) for (q = pk; q <= lim; q++) if (a[q] <= 0) { rel = q; break; }
      if (rel < 0) { from = pk + 1; continue; }
      // the pad's return: the next sharp positive peak (the stops halting it), within 1.5 s
      var ret = -1, rlim = Math.min(n - 1, rel + Math.round(1.5 * fs)), pkA = a[pk];
      for (q = rel + 1; q <= rlim; q++) if (a[q] > Math.max(0.15, 0.4 * pkA) && a[q - 1] <= Math.max(0.15, 0.4 * pkA)) { ret = q; break; }
      var v = 0, xp = 0, vmax = 0, imp = 0, fpk = -Infinity, fsum = 0, rfd = 0, ppow = 0, rot = 0, prof = [];
      for (q = on; q <= rel; q++) {
        if (q > on) { var v0 = v; v += (a[q] + a[q - 1]) / 2 * G / fs; xp += (v + v0) / 2 / fs; }
        if (v > vmax) vmax = v;
        var f = a[q] + sn; fsum += f; if (f > fpk) fpk = f;
        if (q + wR <= rel) { var dr = (a[q + wR] - a[q]) * fs / wR; if (dr > rfd) rfd = dr; }
        if (f * v > ppow) ppow = f * v;
        var ii = i0 + q, gm = Math.sqrt(gx[0].data[ii] * gx[0].data[ii] + gx[1].data[ii] * gx[1].data[ii] + gx[2].data[ii] * gx[2].data[ii]); if (gm > rot) rot = gm;
      }
      for (q = Math.max(0, on - pre); q <= Math.min(n - 1, rel + post); q++) prof.push(a[q] + sn);
      var T = t[i0 + rel] - t[i0 + on], fmean = fsum / (rel - on + 1);
      if (pkA < 0.1 || T < 0.02) { from = rel + 1; continue; }
      var rep = { t0: t[i0 + on], tPk: t[i0 + pk], t1: t[i0 + rel], push: T, tpk: t[i0 + pk] - t[i0 + on], apk: pkA, fpk: fpk, fmean: fmean, v: v, vmax: vmax, rfd: rfd, rot: rot,
        air: ret >= 0 ? t[i0 + ret] - t[i0 + rel] : null, prof: prof, pre: pre / fs, imp: fmean * T, ppow: ppow };
      // from release the pad rises, stops and slides back past the release point to the stops:
      // xp + v·t − ½·g·sin·t² = 0 at t = air time
      if (rep.air != null && sn > 0.2) rep.vAir = (G * sn * rep.air * rep.air / 2 - xp) / rep.air;
      rep.xPush = xp;
      if (sn > 0.2) rep.travel = v * v / (2 * G * sn);
      if (load) { rep.Fpk = load * G * fpk; rep.Fmean = load * G * fmean; rep.Imp = load * G * rep.imp; rep.RFD = load * G * rfd; rep.Ppk = load * G * ppow; }
      rep.bands = [[rep.t0, rep.t1, 0.14]]; if (ret >= 0) rep.bands.push([rep.t1, t[i0 + ret], 0.05]);
      out.reps.push(rep); if (rot > out.lpss.rot) out.lpss.rot = rot;
      from = (ret >= 0 ? ret : rel) + Math.round(0.1 * fs);
    }
    return out;
  }
  /* ---------- time profile of one quantity for every rep, as an SVG ----------
     R: reps, each with an array r[key] sampled at DS.fs and r.pre (seconds of the array before
     the rep's own start, so the rep starts at 0 ms). Values are multiplied by scale; negative
     values are drawn as zero. One line per rep, numbered in the top right. */
  function profSvg(R, key, scale, label, whole) {
    if (!R.length) return '';
    var W = 360, H = 170, L = 44, Rr = 8, T = 10, Bm = 26, x1 = 0, y1 = 0, toks = ['ink', 'sx', 'sy', 'sz', 'sv', 'sf'];
    R.forEach(function (r) { x1 = Math.max(x1, r[key].length / DS.fs - r.pre); r[key].forEach(function (f) { y1 = Math.max(y1, f * scale); }); });
    var y0 = 0, xs = 0, X = function (x) { return L + (x - xs) / (x1 - xs || 1) * (W - L - Rr); }, Y = function (y) { return T + (1 - (y - y0) / (y1 - y0 || 1)) * (H - T - Bm); };
    var h = '<svg class="fprof" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + label + '">';
    var ys = niceStep((y1 || 1) / 4), xsT = niceStep((x1 - xs || 1) / 5), v;
    for (v = 0; v <= y1 + 1e-9; v += ys) h += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" style="stroke:var(--grid)"/><text x="' + (L - 4) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" style="fill:var(--muted);font-size:11px">' + (whole ? Math.round(v) : v.toFixed(v < 1 ? 2 : 1)) + '</text>';
    for (v = 0; v <= x1 + 1e-9; v += xsT) h += '<text x="' + X(v).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" style="fill:var(--muted);font-size:11px">' + Math.round(v * 1000) + '</text>';
    h += '<line x1="' + X(0).toFixed(1) + '" x2="' + X(0).toFixed(1) + '" y1="' + T + '" y2="' + (H - Bm) + '" style="stroke:var(--line)"/>';
    R.forEach(function (r, i) {
      var pts = r[key].map(function (f, j) { return X(j / DS.fs - r.pre).toFixed(1) + ',' + Y(Math.max(0, f * scale)).toFixed(1); }).join(' ');
      h += '<polyline points="' + pts + '" fill="none" style="stroke:var(--' + toks[i % toks.length] + ');stroke-width:1.6"/>';
      // rep numbers in the top right, each in the colour of its line
      h += '<text x="' + (W - Rr - 2 - 14 * (R.length - 1 - i)) + '" y="' + (T + 10) + '" text-anchor="end" style="fill:var(--' + toks[i % toks.length] + ');font-size:11px;font-weight:600">' + (i + 1) + '</text>';
    });
    h += '<text x="' + L + '" y="' + (H - 8) + '" style="fill:var(--muted);font-size:11px" text-anchor="start" dx="-40">ms</text></svg>';
    return h;
  }
  // force on the leg-press pad against time, one line per push
  function forceSvg(R, load) { return profSvg(R, 'prof', load ? load * 9.80665 : 1, 'Force against time for each push, from the start of the push', !!load); }
  // power against time for each lift, one line per rep: the load times (force per kilogram x velocity), or per kilogram of load when no load is entered
  function powerSvg(R, load) { return profSvg(R.filter(function (r) { return r.pprof; }), 'pprof', load || 1, 'Power against time for each rep, from the start of the rise', !!load); }
  function lpssHtml(B) {
    var R = B.reps, P = B.lpss, h = '', ld = B.load;
    if (!R.length) return '<p class="empty">No push found. A push is counted when the pad accelerates by at least 0.1 g along its rail. Fix the sensor to the moving pad, and hold still for a moment before the set.</p>';
    var tbl = function (head, row) { return '<table class="tbl"><thead><tr><th>Push</th>' + head.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + R.map(function (r, i) { return '<tr><td>' + (i + 1) + '</td>' + row(r).map(function (x) { return '<td>' + x + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'; };
    var bi = 0, k; for (k = 0; k < R.length; k++) if (R[k].v > R[bi].v) bi = k;
    var mp = 0; R.forEach(function (r) { mp += r.push; }); mp /= R.length;
    h += '<div class="stats">' + stat(R.length, '', R.length === 1 ? 'push' : 'pushes') + stat(R[bi].v.toFixed(2), 'm/s', 'best release speed, push ' + (bi + 1)) + stat(ms(mp), 'ms', 'mean push time');
    if (ld) { var bf = 0; for (k = 0; k < R.length; k++) if (R[k].Fpk > R[bf].Fpk) bf = k; h += stat(Math.round(R[bf].Fpk), 'N', 'best peak force, push ' + (bf + 1)); }
    else { var ba = 0; for (k = 0; k < R.length; k++) if (R[k].fpk > R[ba].fpk) ba = k; h += stat(R[ba].fpk.toFixed(2), '×', 'best peak force, in sled weights'); }
    if (P.incline != null) h += stat(Math.round(P.incline), '°', 'rail incline, from the data');
    h += '</div>';
    h += '<p class="empty" style="margin:10px 0 0">Force profile of each push, from its start (0 ms) to release, ' + (ld ? 'in newtons' : 'in multiples of the sled’s weight (enter the moving mass for newtons)') + ':</p>' + forceSvg(R, ld);
    h += tbl(['Push time', 'To peak', 'Release speed', 'Air time'].concat(R.some(function (r) { return r.vAir != null; }) ? ['Speed from air'] : []), function (r) {
      return [ms(r.push) + ' ms', ms(r.tpk) + ' ms', r.v.toFixed(2) + ' m/s', r.air == null ? '–' : ms(r.air) + ' ms'].concat(R.some(function (q) { return q.vAir != null; }) ? [r.vAir == null ? '–' : r.vAir.toFixed(2) + ' m/s'] : []); });
    if (ld) h += tbl(['Peak force', 'Mean force', 'Impulse', 'Peak RFD', 'Peak power'], function (r) { return [Math.round(r.Fpk) + ' N', Math.round(r.Fmean) + ' N', r.Imp.toFixed(0) + ' N·s', (r.RFD / 1000).toFixed(1) + ' kN/s', Math.round(r.Ppk) + ' W']; });
    else h += tbl(['Peak accel.', 'Peak force', 'Mean force'], function (r) { return [r.apk.toFixed(2) + ' g', r.fpk.toFixed(2) + ' ×', r.fmean.toFixed(2) + ' ×']; });
    var notes = ['Each push runs from the moment the pad starts to move to the release, where the force on it drops to zero; it is shaded strongly on the Velocity trace, and the pad’s flight back to the stops lightly. Force is the moving mass × (acceleration along the rail + g × sine of the incline); friction is ignored, so it reads a little low. The force you build up before the pad leaves the stops does not show: the sensor only feels the pad once it moves.'];
    if (!ld) notes.push('Enter the moving mass (sled plus plates) to get force, impulse, rate of force development and power.');
    else notes.push('Peak RFD (rate of force development) is the steepest rise in force over any 10 ms of the push, two samples at 200 Hz; over so short a span it follows the sharpest part of the rise, and is more sensitive to noise than a longer window.');
    notes.push('This setting is for a push and release, where the pad leaves the feet. It does not measure a normal, full-range leg press with the feet on the pad: there the force never drops to zero, so the push would be cut where the pad is fastest.');
    notes.push('“Air time” is from release to the pad’s return to the stops; with the incline, it gives an independent release speed (“Speed from air”). The two speeds should agree when the sensor is on the pad.');
    if (P.share < 0.8 || P.rot > 60) notes.unshift('The sensor is not moving along one line: only ' + Math.round(P.share * 100) + '% of its motion lies along the main axis, and it turned at up to ' + Math.round(P.rot) + ' °/s during the pushes. On a leg or foot it follows the limb, not the pad, so force and speed here are approximate. Fix it to the pad for force.');
    return h + '<p class="empty">' + notes.join(' ') + '</p>';
  }
  function barHtml(res) {
    var B = res.bar, h = '';
    if (!B) return '<p class="empty">This mode needs both acceleration and rotation data.</p>';
    var R = B.reps, sq = B.lift === 'squat', sn = B.lift === 'snatch', cm = function (x) { return (x * 100).toFixed(0) + ' cm'; };
    if (B.lift === 'lpss') return lpssHtml(B);
    if (B.lift === 'jump') return jumpHtml(B);
    if (!R.length) {
      if (sq) return '<p class="empty">No squat found. A rep is a descent of at least ' + cm(B.depthThr) + ' followed by a rise. Lower the depth with the − button, or stand still for a moment before the set so the velocity can be set to zero.</p>';
      if (sn) return '<p class="empty">No snatch found. A lift is counted when the bar rises at least 45 cm from rest and reaches 0.9 m/s. Start the recording with the bar motionless on the floor.</p>';
      return '<p class="empty">No lift found. A lift is counted when the bar rises at least 8 cm and reaches 0.2 m/s. Keep the bar motionless for a moment before and after each rep, so its velocity can be reset to zero.</p>';
    }
    var best = 0, bp = 0, k, offs = R.filter(function (r) { return r.off != null; });
    for (k = 0; k < R.length; k++) { if (R[k].mean > R[best].mean) best = k; if (R[k].peak > R[bp].peak) bp = k; }
    var avg = function (f) { var x = 0, c = 0; R.forEach(function (r) { var y = f(r); if (y != null) { x += y; c++; } }); return c ? x / c : null; };
    h += '<div class="stats">';
    h += stat(R.length, '', R.length === 1 ? 'lift' : 'lifts');
    if (sn) {
      h += stat(R[bp].peak.toFixed(2), 'm/s', 'best peak velocity, rep ' + (bp + 1));
      h += stat(avg(function (r) { return r.peak; }).toFixed(2), 'm/s', 'average peak velocity');
      h += stat((avg(function (r) { return r.height; }) * 100).toFixed(0), 'cm', 'mean peak height');
      var ad = avg(function (r) { return r.drop; }); if (ad != null) h += stat((ad * 100).toFixed(0), 'cm', 'mean drop under the bar');
    } else {
      h += stat(R[best].mean.toFixed(2), 'm/s', 'best mean velocity, rep ' + (best + 1));
      h += stat(avg(function (r) { return r.mean; }).toFixed(2), 'm/s', 'average mean velocity');
      if (R.length > 1) h += stat(Math.max(0, (R[best].mean - R[R.length - 1].mean) / R[best].mean * 100).toFixed(0), '%', 'velocity loss, best to last');
      h += stat(R[bp].peak.toFixed(2), 'm/s', 'best peak velocity, rep ' + (bp + 1));
      if (sq) h += stat((avg(function (r) { return r.depth; }) * 100).toFixed(0), 'cm', 'mean depth');
      else h += stat((avg(function (r) { return r.rom; }) * 100).toFixed(0), 'cm', 'mean range of motion');

    }
    if (B.load) {
      var bm = 0, bpk = 0; for (k = 0; k < R.length; k++) { if (R[k].mp > R[bm].mp) bm = k; if (R[k].pp > R[bpk].pp) bpk = k; }
      h += stat(Math.round(R[bm].mp), 'W', 'best mean power, rep ' + (bm + 1));
      h += stat(Math.round(R[bpk].pp), 'W', 'best peak power, rep ' + (bpk + 1));
    }
    h += '</div>';
    h += '<p class="empty" style="margin:10px 0 0">Power profile of each rep, from the start of the ' + (sn ? 'pull' : 'rise') + ' (0 ms), ' + (B.load ? 'in watts' : 'in watts per kilogram of load (enter the load for watts)') + ':</p>' + powerSvg(R, B.load);
    var tbl = function (head, row) { return '<table class="tbl"><thead><tr><th>Rep</th>' + head.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + R.map(function (r, i) { return '<tr><td>' + (i + 1) + '</td>' + row(r).map(function (x) { return '<td>' + x + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'; };
    var mps = function (x) { return x == null ? '–' : x.toFixed(2) + ' m/s'; }, sec = function (x) { return x == null ? '–' : x.toFixed(2) + ' s'; }, cmn = function (x) { return x == null ? '–' : cm(x); };
    if (sn) {
      h += tbl(['Peak vel.', 'Peak height', 'Drop', 'Catch', 'Finish'], function (r) { return [mps(r.peak), cm(r.height), cmn(r.drop), cmn(r.catchH), cmn(r.finishH)]; });
      h += tbl(['To peak vel.', 'Pull', 'Under', 'Recovery', 'Rec. mean'], function (r) { return [ms(r.tPeak) + ' ms', sec(r.pull), r.under == null ? '–' : ms(r.under) + ' ms', sec(r.recTime), mps(r.recMean)]; });
    } else {
      h += tbl(['Mean', 'Propulsive', 'Peak', 'Range', 'Time'], function (r) { return [mps(r.mean), mps(r.prop), mps(r.peak), cm(r.rom), sec(r.time)]; });
      if (sq) h += tbl(['Depth', 'Descent', 'Peak down'].concat(offs.length ? ['Off shoulders'] : []), function (r) { return [cm(r.depth), sec(r.down), mps(r.downPeak)].concat(offs.length ? [r.off == null ? '–' : ms(r.off) + ' ms'] : []); });
    }
    h += tbl(['Peak accel.', sn ? 'Total time' : 'To peak velocity'].concat(B.load ? ['Peak force', 'Mean power', 'Peak power'] : []), function (r) { return [r.acc.toFixed(1) + ' m/s²', sn ? sec(r.total) : ms(r.tPeak) + ' ms'].concat(B.load ? [Math.round(r.pf) + ' N', Math.round(r.mp) + ' W', Math.round(r.pp) + ' W'] : []); });
    var notes = [];
    if (sq) {
      notes.push('Each rep is a descent and the rise that follows it; the descent is shaded lightly on the Velocity trace and the rise more strongly. The velocity figures are for the rise only.');
      notes.push((AN.depth == null ? 'Reps are descents of at least ' + cm(B.depthThr) + ', half the deepest one found' : 'Reps are descents of at least ' + cm(B.depthThr)) + '; the − and + buttons change that depth.' + (B.skipped ? ' ' + B.skipped + ' smaller movement' + (B.skipped === 1 ? ' was' : 's were') + ' left out (taking the bar from the rack, steps, sinking after a landing).' : ''));
      if (offs.length) notes.push('In ' + (offs.length === R.length ? 'every rep' : offs.length + ' of the reps') + ' the bar left the shoulders at the top, carried by its own speed: the sensor felt free fall for the time shown. The rise ends where the bar left the shoulders, so its velocities are the ones the lifter gave it.');
    } else if (sn) {
      notes.push('Each lift runs from the floor to the highest point after the catch. Peak height is where the bar stops rising after the pull; Drop is how far it falls from there to its lowest point in the catch; Finish is the height where you stand up with it. Heights are measured from the bar’s resting position on the floor. This mode was built on a simulated lift and has not yet been checked on a real one.');
      if (B.skipped) notes.push(B.skipped + ' smaller movement' + (B.skipped === 1 ? ' was' : 's were') + ' left out.');
    } else notes.push('Each lift is the upward phase only, shaded on the Velocity trace.');
    notes.push('Velocity is set to zero wherever the bar is motionless or the lifter stands with it for half a second, so pause briefly before each rep.');
    notes.push('The power profile is force × velocity sample by sample along the ' + (sn ? 'pull' : 'rise') + ', so it shows when in the lift the power is applied; moments where the bar slows faster than gravity alone would slow it (no force on it) are drawn as zero.');
    if (!B.load) notes.push('Enter the load to get force and power in newtons and watts.'); else notes.push('Force and power are for the bar and plates only, not the lifter’s body.');
    if (!B.still) notes.push('The bar is never motionless in this window, so the velocities here are not anchored and may drift.');
    return h + '<p class="empty">' + notes.join(' ') + '</p>';
  }

  /* jump squat output: stats, tables and notes (rule in barReps, lift === 'jump') */
  function jumpHtml(B) {
    var R = B.reps, h = '', k, cm = function (x) { return x == null ? '–' : (x * 100).toFixed(0) + ' cm'; }, cm1 = function (x) { return x == null ? '–' : (x * 100).toFixed(1) + ' cm'; };
    var mps = function (x) { return x == null ? '–' : x.toFixed(2) + ' m/s'; }, sec = function (x) { return x == null ? '–' : x.toFixed(2) + ' s'; };
    if (!R.length) return '<p class="empty">No jump squat found. A rep is a descent of at least ' + cm(B.depthThr) + ' and a push that ends in a flight, where the bar falls freely for at least 0.12 s. Hold the bar tight on the shoulders, stand still for a moment before the set, or lower the depth with the − button.</p>';
    var best = function (f) { var b = -1; R.forEach(function (r, i) { var y = f(r); if (y != null && (b < 0 || y > f(R[b]))) b = i; }); return b; };
    var avg = function (f) { var x = 0, c = 0; R.forEach(function (r) { var y = f(r); if (y != null) { x += y; c++; } }); return c ? x / c : null; };
    var bF = best(function (r) { return r.hF; }), bV = best(function (r) { return r.hV; }), bM = best(function (r) { return r.mean; });
    h += '<div class="stats">';
    h += stat(R.length, '', R.length === 1 ? 'jump' : 'jumps');
    if (bF >= 0) h += stat((R[bF].hF * 100).toFixed(1), 'cm', 'best height from flight time, rep ' + (bF + 1));
    h += stat((R[bV].hV * 100).toFixed(1), 'cm', 'best height from take-off velocity, rep ' + (bV + 1));
    h += stat(R[bV].vto.toFixed(2), 'm/s', 'best take-off velocity, rep ' + (bV + 1));
    h += stat(avg(function (r) { return r.mean; }).toFixed(2), 'm/s', 'average mean velocity of the push');
    if (R.length > 1) h += stat(Math.max(0, (R[bM].mean - R[R.length - 1].mean) / R[bM].mean * 100).toFixed(0), '%', 'velocity loss, best to last');
    h += stat((avg(function (r) { return r.depth; }) * 100).toFixed(0), 'cm', 'mean depth');
    if (B.load) {
      var bm = 0, bpk = 0; for (k = 0; k < R.length; k++) { if (R[k].mp > R[bm].mp) bm = k; if (R[k].pp > R[bpk].pp) bpk = k; }
      h += stat(Math.round(R[bm].mp), 'W', 'best mean power, rep ' + (bm + 1));
      h += stat(Math.round(R[bpk].pp), 'W', 'best peak power, rep ' + (bpk + 1));
    }
    h += '</div>';
    h += '<p class="empty" style="margin:10px 0 0">Power profile of each rep, from the start of the push (0 ms) to take-off, ' + (B.load ? 'in watts' : 'in watts per kilogram of load (enter the load for watts)') + ':</p>' + powerSvg(R, B.load);
    var tbl = function (head, row) { return '<table class="tbl"><thead><tr><th>Rep</th>' + head.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' + R.map(function (r, i) { return '<tr><td>' + (i + 1) + '</td>' + row(r).map(function (x) { return '<td>' + x + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'; };
    h += tbl(['Height, flight', 'Height, velocity', 'Take-off vel.', 'Flight'], function (r) { return [cm1(r.hF) + (r.hDiff ? ' *' : ''), cm1(r.hV), mps(r.vto), r.flight == null ? '–' : ms(r.flight) + ' ms']; });
    h += tbl(['Mean', 'Propulsive', 'Peak', 'Push time'], function (r) { return [mps(r.mean), mps(r.prop), mps(r.peak), sec(r.time)]; });
    h += tbl(['Depth', 'Descent', 'Peak down'], function (r) { return [cm(r.depth) + (r.depthFrom !== 'stand' ? ' †' : ''), sec(r.down), mps(r.downPeak)]; });
    h += tbl(['Peak accel.', 'To peak velocity'].concat(B.load ? ['Peak force', 'Mean power', 'Peak power'] : []), function (r) { return [r.acc.toFixed(1) + ' m/s²', ms(r.tPeak) + ' ms'].concat(B.load ? [Math.round(r.pf) + ' N', Math.round(r.mp) + ' W', Math.round(r.pp) + ' W'] : []); });
    var notes = [];
    notes.push('Each rep is a countermovement and the push that follows it, up to take-off. On the Velocity trace the descent is shaded lightly, the push more strongly, and the flight faintly. The velocity, force and power figures are for the push only.');
    notes.push('Take-off is where the bar starts to fall freely with the athlete (the sensor reads about 0 g); landing is the start of the impact. Both are timed on the unfiltered signal. This needs the bar held tight on the shoulders through the flight.');
    notes.push('Jump height is given two ways. From the flight time it is g × t² / 8, which assumes you land in the same position you took off in. From the take-off velocity it is v² / 2g, which assumes the summed velocity has not drifted.');
    var bad = R.map(function (r, i) { return r.hDiff ? i + 1 : 0; }).filter(function (x) { return x; });
    if (bad.length) {
      var hi = R.filter(function (r) { return r.hDiff && r.hF > r.hV; }).length;
      notes.push('* In ' + (bad.length === 1 ? 'rep ' + bad[0] : 'reps ' + bad.join(', ')) + ' the two heights differ by more than 3 cm or 20%, so treat both with care. ' +
        (hi ? 'When the flight-time height is the higher one, the usual cause is landing with more knee bend (or the heels lower) than at take-off: the flight lasts longer than the jump itself. ' : '') +
        'If the bar bounces on the shoulders, it is not in free fall with the athlete and the flight time is wrong. If the take-off velocity drifted, for instance with no still moment before the rep, the velocity height is wrong. Standing still for a second before each rep and landing on straight legs make the two agree.');
    }
    notes.push((AN.depth == null ? 'Reps are descents of at least ' + cm(B.depthThr) + ', half the deepest one found' : 'Reps are descents of at least ' + cm(B.depthThr)) + '; the − and + buttons change that depth. Depth is measured from standing height, not from where you land.' +
      (R.some(function (r) { return r.depthFrom !== 'stand'; }) ? ' † This descent started straight from a landing, so its depth is measured from the bar’s height at the last still moment before that jump, and is less certain.' : '') +
      (B.skipped ? ' ' + B.skipped + ' movement' + (B.skipped === 1 ? ' was' : 's were') + ' left out: rises that end without a flight (standing up after a landing, taking the bar from the rack) or shallower descents.' : ''));
    notes.push('Velocity is set to zero wherever the bar is motionless or the lifter stands with it for half a second, so pause briefly before each rep.');
    notes.push('The power profile is force × velocity sample by sample along the push, so it shows when before take-off the power is applied.');
    if (!B.load) notes.push('Enter the load to get force and power in newtons and watts.');
    notes.push('Which load to enter: the bar and plates give the bar’s power, comparable with velocity-based-training devices. The bar plus body mass gives the “system” power used in jump-squat research; it reads slightly high, because the bar on the shoulders travels a little more than the body’s centre of mass.');
    notes.push('This setting was built and checked on a simulated recording and has not yet been checked on a real jump squat.');
    if (!B.still) notes.push('The bar is never motionless in this window, so the velocities here are not anchored and may drift.');
    return h + '<p class="empty">' + notes.join(' ') + '</p>';
  }

  /* ---------- building the page for a recording ---------- */
  function shortName(n) {
    var m = /^(.*?)\s*\(((?:[0-9A-F]{2}:){5}[0-9A-F]{2})\)$/i.exec(n);
    return m ? m[1] + ' (…' + m[2].slice(-5) + ')' : n;
  }

  function buildPanels() {
    var host = $('panels'); host.innerHTML = ''; panels = [];
    DS.groups.forEach(function (g) {
      var sec = document.createElement('section'); sec.className = 'panel';
      var head = document.createElement('div'); head.className = 'panel-head';
      var h = document.createElement('h2'); h.innerHTML = esc(g.name) + (g.unit ? ' <small>' + esc(g.unit) + '</small>' : '');
      var chips = document.createElement('div'); chips.className = 'chips';
      var p = { group: g, chips: [], minRange: g.unit === 'g' ? 0.1 : g.unit === '°/s' ? 10 : g.unit === '°' ? 2 : g.unit === 'm/s' ? 0.5 : g.unit === 'm' ? 0.2 : 0.02 };
      g.series.forEach(function (s, si) {
        s.token = tokenFor(s.label, si);
        var b = document.createElement('button'); b.type = 'button'; b.className = 'chip';
        b.innerHTML = '<i style="color:var(--' + s.token + ')"></i><b>' + esc(s.label) + '</b><span></span>';
        b.addEventListener('click', function () {
          if (s.on && g.series.filter(function (q) { return q.on; }).length === 1) return;
          s.on = !s.on; updateChips(); draw();
        });
        chips.appendChild(b);
        p.chips.push({ el: b, val: b.lastChild, series: s });
      });
      if (g.name === 'Velocity') {
        [['level', 'Level ground', 'Pin vertical velocity to zero at the top of each flight, and height to zero at each landing'],
         ['rest', 'End at rest', 'Remove drift by assuming the sensor is still at the end of the window']].forEach(function (o) {
          var tb = document.createElement('button'); tb.type = 'button'; tb.className = 'chip';
          tb.setAttribute('aria-pressed', VEL[o[0]] ? 'true' : 'false');
          tb.setAttribute('title', o[2]);
          tb.innerHTML = '<b>' + o[1] + '</b>';
          tb.addEventListener('click', function () { VEL[o[0]] = !VEL[o[0]]; tb.setAttribute('aria-pressed', VEL[o[0]] ? 'true' : 'false'); changed(); });
          chips.appendChild(tb);
        });
        var axb = document.createElement('button'); axb.type = 'button'; axb.className = 'chip';
        axb.setAttribute('title', 'Forward and Side: along the main direction of motion, or along the direction the sensor’s X axis pointed at the start');
        var axl = function () { axb.innerHTML = '<b>Axes: ' + (VEL.axes === 'sensor' ? 'sensor' : 'motion') + '</b>'; };
        axl(); axb.addEventListener('click', function () { VEL.axes = VEL.axes === 'sensor' ? 'motion' : 'sensor'; axl(); changed(); });
        chips.appendChild(axb);
      }
      head.appendChild(h); head.appendChild(hideButton(sec, g.name)); head.appendChild(chips);
      var cv = document.createElement('canvas');
      cv.setAttribute('role', 'img');
      cv.setAttribute('aria-label', g.name + ' against time. Tap to place a marker, drag to pan, pinch to zoom.');
      sec.appendChild(head); sec.appendChild(cv); host.appendChild(sec);
      p.canvas = cv; p.ctx = cv.getContext('2d'); p.sec = sec;
      panels.push(p); attach(p);
    });
    if (grp('Velocity')) build3d(host);
  }
  /* ---------- show or hide each panel; the choice is remembered on this device ---------- */
  function hiddenSet() { try { return JSON.parse(localStorage.getItem('wtv-hidden') || '[]'); } catch (e) { return []; } }
  function hideButton(sec, name) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'hide';
    var set = function (hid) {
      sec.classList.toggle('collapsed', hid); b.textContent = hid ? 'Show' : 'Hide';
      b.setAttribute('aria-expanded', hid ? 'false' : 'true'); b.setAttribute('aria-label', (hid ? 'Show the ' : 'Hide the ') + name + ' panel');
    };
    set(hiddenSet().indexOf(name) >= 0);
    b.addEventListener('click', function () {
      var hs = hiddenSet(), i = hs.indexOf(name), hid = i < 0;
      if (hid) hs.push(name); else hs.splice(i, 1);
      try { localStorage.setItem('wtv-hidden', JSON.stringify(hs)); } catch (e) {}
      set(hid); resizeAll(); draw();
    });
    return b;
  }

  /* ---------- 3D view of the displacement, with the velocity as an arrow ----------
     Axes: Forward, Side and Up, as in the Velocity and Displacement panels. Drag sideways to turn
     the view, drag up and down with a mouse to tilt it; the buttons give the standard views.
     The arrow shows the velocity at the selected marker, or at the play head while playing. */
  var V3 = { yaw: -0.6, pitch: 0.45, view: '3d', zoom: 1, panX: 0, panY: 0, play: false, t: null, speed: 1, last: 0, raf: 0 };
  var V3VIEWS = { '3d': ['3D', -0.6, 0.45], side: ['Side', 0, 0], front: ['Front', -Math.PI / 2, 0], top: ['Top', 0, Math.PI / 2 - 0.001] };
  function build3d(host) {
    var sec = document.createElement('section'); sec.className = 'panel p3';
    var head = document.createElement('div'); head.className = 'panel-head';
    var h = document.createElement('h2'); h.innerHTML = '3D path <small>m</small>';
    var chips = document.createElement('div'); chips.className = 'chips';
    var mk = function (label, title, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.innerHTML = '<b>' + label + '</b>'; b.title = title; b.setAttribute('aria-label', title); b.addEventListener('click', fn); chips.appendChild(b); return b; };
    V3.playB = mk('Play', 'Play the window in time', function () { togglePlay(); });
    V3.spB = mk('1×', 'Playback speed', function () { V3.speed = V3.speed === 1 ? 0.25 : V3.speed === 0.25 ? 0.1 : 1; V3.spB.innerHTML = '<b>' + (V3.speed === 1 ? '1×' : V3.speed === 0.25 ? '¼×' : '⅒×') + '</b>'; });
    V3.viewB = {};
    Object.keys(V3VIEWS).forEach(function (key) {
      var v = V3VIEWS[key];
      V3.viewB[key] = mk(v[0], 'View from ' + (key === '3d' ? 'an angle' : v[0].toLowerCase()), function () { setView3d(key); });
    });
    mk('−', 'Zoom out', function () { zoom3d(1 / 1.5); });
    mk('+', 'Zoom in', function () { zoom3d(1.5); });
    mk('Reset', 'Reset zoom and position', function () { V3.zoom = 1; V3.panX = 0; V3.panY = 0; draw3d(); });
    head.appendChild(h); head.appendChild(hideButton(sec, '3D path')); head.appendChild(chips);
    var cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Path of the sensor in metres, with an arrow for its velocity. In the 3D view drag to turn it; in the flat views drag to move it. Pinch or use the mouse wheel to zoom.');
    var rd = document.createElement('div'); rd.className = 'p3-read'; rd.setAttribute('aria-live', 'off');
    sec.appendChild(head); sec.appendChild(cv); sec.appendChild(rd); host.appendChild(sec);
    V3.canvas = cv; V3.ctx = cv.getContext('2d'); V3.read = rd; V3.sec = sec; V3.play = false; V3.t = null;
    pressView3d();
    /* One finger or the mouse: turns the 3D view, moves the flat views (a vertical swipe still
       scrolls the page on a phone). Two fingers: pinch to zoom, drag to move. Wheel: zoom at the pointer. */
    var pts = {}, drag = null, pinch = null;
    var local = function (ev) { var r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
    var startPinch = function () {
      var ids = Object.keys(pts); if (ids.length < 2) { pinch = null; return; }
      var p = pts[ids[0]], q = pts[ids[1]];
      pinch = { d: Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, m: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], zoom: V3.zoom, panX: V3.panX, panY: V3.panY };
      drag = null;
    };
    cv.addEventListener('pointerdown', function (ev) {
      pts[ev.pointerId] = local(ev);
      if (Object.keys(pts).length >= 2) { try { cv.setPointerCapture(ev.pointerId); } catch (e) {} startPinch(); return; }
      drag = { x: ev.clientX, y: ev.clientY, yaw: V3.yaw, pitch: V3.pitch, panX: V3.panX, panY: V3.panY, mouse: ev.pointerType === 'mouse', id: ev.pointerId };
    });
    cv.addEventListener('pointermove', function (ev) {
      if (pts[ev.pointerId]) pts[ev.pointerId] = local(ev);
      if (pinch) {
        var ids = Object.keys(pts); if (ids.length < 2) return;
        var p = pts[ids[0]], q = pts[ids[1]], d = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        V3.zoom = pinch.zoom; V3.panX = pinch.panX; V3.panY = pinch.panY;
        zoomAt3d(d / pinch.d, pinch.m[0], pinch.m[1], true);
        V3.panX += m[0] - pinch.m[0]; V3.panY += m[1] - pinch.m[1];
        draw3d(); ev.preventDefault(); return;
      }
      if (!drag || ev.pointerId !== drag.id) return;
      var dxp = ev.clientX - drag.x, dyp = ev.clientY - drag.y;
      if (!drag.mouse && Math.abs(dyp) > Math.abs(dxp) * 1.5 && !drag.cap) return;   // vertical swipe scrolls the page
      if (!drag.cap) { drag.cap = true; try { cv.setPointerCapture(ev.pointerId); } catch (e) {} }
      if (V3.view === '3d') {
        V3.yaw = drag.yaw + dxp * 0.01;
        if (drag.mouse) V3.pitch = Math.max(-1.5, Math.min(1.5, drag.pitch + dyp * 0.01));
      } else { V3.panX = drag.panX + dxp; V3.panY = drag.panY + dyp; }
      draw3d();
    });
    ['pointerup', 'pointercancel'].forEach(function (e) { cv.addEventListener(e, function (ev) {
      delete pts[ev.pointerId];
      if (pinch) { pinch = null; drag = null; return; }
      drag = null;
    }); });
    cv.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var p = local(ev); zoomAt3d(Math.exp(-ev.deltaY * 0.0015), p[0], p[1]);
    }, { passive: false });
  }
  function pressView3d() { Object.keys(V3.viewB || {}).forEach(function (k) { V3.viewB[k].setAttribute('aria-pressed', V3.view === k ? 'true' : 'false'); }); }
  function setView3d(key) { var v = V3VIEWS[key]; V3.view = key; V3.yaw = v[1]; V3.pitch = v[2]; V3.panX = 0; V3.panY = 0; pressView3d(); draw3d(); }
  // zoom by k keeping the point under (sx, sy) in place
  function zoomAt3d(k, sx, sy, quiet) {
    var z = Math.max(0.25, Math.min(200, V3.zoom * k)); k = z / V3.zoom;
    var W = V3.canvas._w || V3.canvas.clientWidth, H = V3.canvas._h || V3.canvas.clientHeight;
    V3.panX = sx - W / 2 - (sx - W / 2 - V3.panX) * k; V3.panY = sy - H / 2 - (sy - H / 2 - V3.panY) * k; V3.zoom = z;
    if (!quiet) draw3d();
  }
  function zoom3d(k) { var W = V3.canvas._w || V3.canvas.clientWidth, H = V3.canvas._h || V3.canvas.clientHeight; zoomAt3d(k, W / 2, H / 2); }
  function togglePlay() {
    if (!VEL.p3) return;
    V3.play = !V3.play; V3.playB.innerHTML = '<b>' + (V3.play ? 'Pause' : 'Play') + '</b>';
    if (V3.play) {
      var P = VEL.p3, ta = DS.t[P.i0], tb = DS.t[P.i0 + P.n - 1];
      if (V3.t == null || V3.t >= tb) V3.t = ta;
      V3.last = performance.now();
      var step = function (now) {
        if (!V3.play) return;
        V3.t += (now - V3.last) / 1000 * V3.speed; V3.last = now;
        if (V3.t >= tb) { V3.t = tb; V3.play = false; V3.playB.innerHTML = '<b>Play</b>'; }
        draw(); draw3d();
        if (V3.play) V3.raf = requestAnimationFrame(step);
      };
      V3.raf = requestAnimationFrame(step);
    }
  }
  function cursor3d() {
    var P = VEL.p3; if (!P) return null;
    var tt = V3.t;
    if (tt == null) {
      var key = active || (marks.A != null ? 'A' : null);
      if (key && marks[key] != null) tt = DS.t[marks[key]];
    }
    if (tt == null) tt = DS.t[P.i0];
    var k = lowerBound(DS.t, tt) - P.i0; return Math.max(0, Math.min(P.n - 1, k));
  }
  function draw3d() {
    if (!V3.canvas || !DS || V3.sec.classList.contains('collapsed')) return;
    var c = V3.canvas, ctx = V3.ctx; sizeCanvas(c);
    var W = c._w, H = c._h; ctx.setTransform(c._dpr, 0, 0, c._dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    var P = VEL.p3; if (!P) { V3.read.textContent = 'Needs acceleration and rotation data.'; return; }
    var n = P.n, k, step = Math.max(1, Math.floor(n / 1500));
    var lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (k = 0; k < n; k += step) { var p = [P.pf[k], P.ps[k], P.pu[k]]; for (var j = 0; j < 3; j++) if (p[j] === p[j]) { if (p[j] < lo[j]) lo[j] = p[j]; if (p[j] > hi[j]) hi[j] = p[j]; } }
    var ext = Math.max(0.2, hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), cen = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    var cy = Math.cos(V3.yaw), sy = Math.sin(V3.yaw), cp = Math.cos(V3.pitch), sp = Math.sin(V3.pitch), sc = Math.min(W, H) * 0.62 / ext * V3.zoom;
    var ox = W / 2 + V3.panX, oy = H / 2 + V3.panY, flat = V3.view !== '3d';
    // orthographic: turn about Up by yaw, then tilt by pitch; screen x to the right, y up
    var proj = function (f, s, u) {
      var x = f - cen[0], y = s - cen[1], z = u - cen[2];
      var xr = cy * x - sy * y, yr = sy * x + cy * y;          // yr points away from the viewer
      return [ox + xr * sc, oy - (z * cp - yr * sp) * sc];
    };
    var fmtM = function (v, st) { var d = st >= 1 ? 0 : st >= 0.1 ? 1 : st >= 0.01 ? 2 : 3; return minus((Math.abs(v) < st / 1e3 ? 0 : v).toFixed(d)); };
    var gz = lo[2], q;
    ctx.font = FONT; ctx.textBaseline = 'alphabetic';
    if (flat) {
      /* Flat views: a metre grid with labelled ticks. Horizontal and vertical world axes:
         Side view: Forward → right, Up ↑; Front: Side → right, Up ↑; Top: Forward → right, Side ↓. */
      var A = { side: [0, 1, 2, 1, 'Forward', 'Up'], front: [1, 1, 2, 1, 'Side', 'Up'], top: [0, 1, 1, -1, 'Forward', 'Side'] }[V3.view];
      var hi_ = A[0], hs = A[1], vi = A[2], vsg = A[3];
      var sX = function (w) { return ox + hs * (w - cen[hi_]) * sc; }, sY = function (w) { return oy - vsg * (w - cen[vi]) * sc; };
      var wX = function (x) { return cen[hi_] + (x - ox) / (hs * sc); }, wY = function (y) { return cen[vi] - (y - oy) / (vsg * sc); };
      var st = niceStep(Math.max(W, H) / sc / 6), x0 = Math.min(wX(0), wX(W)), x1 = Math.max(wX(0), wX(W)), y0 = Math.min(wY(0), wY(H)), y1 = Math.max(wY(0), wY(H));
      ctx.lineWidth = 1; ctx.strokeStyle = TH.grid; ctx.beginPath();
      for (q = Math.ceil(x0 / st) * st; q <= x1; q += st) { var xx = Math.round(sX(q)) + 0.5; ctx.moveTo(xx, 0); ctx.lineTo(xx, H); }
      for (q = Math.ceil(y0 / st) * st; q <= y1; q += st) { var yy = Math.round(sY(q)) + 0.5; ctx.moveTo(0, yy); ctx.lineTo(W, yy); }
      ctx.stroke();
      // zero lines a little stronger
      ctx.strokeStyle = TH.muted; ctx.globalAlpha = 0.45; ctx.beginPath();
      if (x0 <= 0 && x1 >= 0) { var zx = Math.round(sX(0)) + 0.5; ctx.moveTo(zx, 0); ctx.lineTo(zx, H); }
      if (y0 <= 0 && y1 >= 0) { var zy = Math.round(sY(0)) + 0.5; ctx.moveTo(0, zy); ctx.lineTo(W, zy); }
      ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = TH.muted; var lastX = -1e9;
      ctx.textAlign = 'center';
      for (q = Math.ceil(x0 / st) * st; q <= x1; q += st) { var lx = sX(q); if (lx < 34 || lx > W - 14 || Math.abs(lx - lastX) < 34) continue; ctx.fillText(fmtM(q, st), lx, H - 6); lastX = lx; }
      ctx.textAlign = 'left'; var lastY = -1e9;
      for (q = Math.ceil(y0 / st) * st; q <= y1; q += st) { var ly = sY(q); if (ly < 14 || ly > H - 22 || Math.abs(ly - lastY) < 18) continue; ctx.fillText(fmtM(q, st), 4, ly + 4); lastY = ly; }
      ctx.fillStyle = TH.ink; ctx.textAlign = 'right';
      ctx.fillText(A[4] + ', m ' + (hs > 0 ? '→' : '←'), W - 6, H - 20);
      ctx.textAlign = 'left';
      ctx.fillText(A[5] + ', m ' + (vsg > 0 ? '↑' : '↓'), 40, 14);
      ctx.fillStyle = TH.muted; ctx.textAlign = 'right'; ctx.fillText('grid ' + (st < 1 ? Math.round(st * 100) + ' cm' : st + ' m'), W - 6, 14); ctx.textAlign = 'left';
    } else {
      // 3D: floor grid at the lowest point, labelled in metres along two edges, and an Up scale
      var gs = niceStep(ext / 4), g0 = [Math.floor((cen[0] - ext / 2) / gs) * gs, Math.floor((cen[1] - ext / 2) / gs) * gs], g1 = [cen[0] + ext / 2, cen[1] + ext / 2];
      ctx.lineWidth = 1; ctx.strokeStyle = TH.grid; ctx.beginPath();
      for (q = g0[0]; q <= g1[0] + 1e-9; q += gs) { var a1 = proj(q, g0[1], gz), b1 = proj(q, g1[1], gz); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(b1[0], b1[1]); }
      for (q = g0[1]; q <= g1[1] + 1e-9; q += gs) { var a2 = proj(g0[0], q, gz), b2 = proj(g1[0], q, gz); ctx.moveTo(a2[0], a2[1]); ctx.lineTo(b2[0], b2[1]); }
      ctx.stroke();
      ctx.fillStyle = TH.muted; ctx.textAlign = 'center';
      var lastL = null;
      for (q = g0[0]; q <= g1[0] + 1e-9; q += gs) { var la = proj(q, g0[1], gz); if (lastL && Math.hypot(la[0] - lastL[0], la[1] - lastL[1]) < 30) continue; ctx.fillStyle = TH.sx; ctx.fillText(fmtM(q, gs), la[0], la[1] + 14); lastL = la; }
      lastL = null;
      for (q = g0[1] + gs; q <= g1[1] + 1e-9; q += gs) { var lb = proj(g0[0], q, gz); if (lastL && Math.hypot(lb[0] - lastL[0], lb[1] - lastL[1]) < 30) continue; ctx.fillStyle = TH.sy; ctx.fillText(fmtM(q, gs), lb[0] - 14, lb[1] + 4); lastL = lb; }
      // Up scale from the floor to the top of the path, at the grid corner
      var o = [g0[0], g0[1], gz], us = niceStep(Math.max(0.05, hi[2] - lo[2]) / 3), utop = gz + Math.max(us, Math.ceil((hi[2] - gz) / us - 1e-9) * us);
      var u0 = proj(o[0], o[1], gz), u1 = proj(o[0], o[1], utop);
      ctx.strokeStyle = TH.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(u0[0], u0[1]); ctx.lineTo(u1[0], u1[1]); ctx.stroke();
      ctx.fillStyle = TH.ink; ctx.textAlign = 'right'; lastL = null;
      for (q = 0; gz + q <= utop + 1e-9; q += us) { var ut = proj(o[0], o[1], gz + q); ctx.beginPath(); ctx.moveTo(ut[0] - 4, ut[1]); ctx.lineTo(ut[0], ut[1]); ctx.stroke(); if (lastL && Math.abs(ut[1] - lastL) < 16) continue; ctx.fillText(fmtM(q, us), ut[0] - 6, ut[1] + 4); lastL = ut[1]; }
      ctx.textAlign = 'left';
      // axis names
      var ax = [['Forward', [gs, 0, 0], TH.sx], ['Side', [0, gs, 0], TH.sy]];
      ax.forEach(function (a) {
        var p0 = proj(o[0], o[1], o[2]), p1 = proj(o[0] + a[1][0], o[1] + a[1][1], o[2] + a[1][2]);
        ctx.strokeStyle = a[2]; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
      });
      // names at the far end of each labelled edge, clear of the tick numbers
      var fe = proj(g1[0] + gs * 0.15, g0[1], gz), se = proj(g0[0], g1[1] + gs * 0.15, gz);
      ctx.font = FONT_FLAG; ctx.fillStyle = TH.sx; ctx.fillText('Forward, m', fe[0] + 2, fe[1] + 14);
      ctx.fillStyle = TH.sy; ctx.textAlign = 'right'; ctx.fillText('Side, m', se[0] - 4, se[1] + 14); ctx.textAlign = 'left';
      ctx.fillStyle = TH.ink; ctx.fillText('Up, m', u1[0] + 4, u1[1] + 4); ctx.font = FONT;
      ctx.fillStyle = TH.muted; ctx.textAlign = 'right'; ctx.fillText('grid ' + (gs < 1 ? Math.round(gs * 100) + ' cm' : gs + ' m') + ' · Up from the lowest point', W - 6, 14); ctx.textAlign = 'left';
    }
    // path: shadow on the floor, then the path, darker up to the cursor
    var cur = cursor3d(), first = true;
    if (!flat) {
      ctx.strokeStyle = TH.grid; ctx.lineWidth = 1.5; ctx.beginPath();
      for (k = 0; k < n; k += step) { var f0 = proj(P.pf[k], P.ps[k], gz); if (first) { ctx.moveTo(f0[0], f0[1]); first = false; } else ctx.lineTo(f0[0], f0[1]); }
      ctx.stroke();
    }
    var seg = function (from, to, col, wd) {
      ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.beginPath(); var st = false;
      var idx = []; for (k = from; k < to; k += step) idx.push(k); idx.push(to);
      idx.forEach(function (i) {
        if (P.pu[i] !== P.pu[i]) { st = false; return; }
        var pp = proj(P.pf[i], P.ps[i], P.pu[i]); if (!st) { ctx.moveTo(pp[0], pp[1]); st = true; } else ctx.lineTo(pp[0], pp[1]);
      });
      ctx.stroke();
    };
    ctx.globalAlpha = 0.35; seg(0, n - 1, TH.sv, 1.6); ctx.globalAlpha = 1; seg(0, cur, TH.sv, 2.2);
    // the point and the velocity arrow
    var pc = proj(P.pf[cur], P.ps[cur], P.pu[cur]);
    var vmax = 0; for (k = 0; k < n; k += step) { var vv = Math.hypot(P.vf[k], P.vs[k], P.vu[k]); if (vv > vmax) vmax = vv; }
    var vf = P.vf[cur], vs = P.vs[cur], vu = P.vu[cur], vm = Math.hypot(vf, vs, vu), al = vmax > 0 ? ext * 0.45 / vmax : 0;
    if (pc[0] === pc[0]) {
      if (vm > 0.01) {
        var pe = proj(P.pf[cur] + vf * al, P.ps[cur] + vs * al, P.pu[cur] + vu * al), ang = Math.atan2(pe[1] - pc[1], pe[0] - pc[0]), hl = Math.min(12, Math.hypot(pe[0] - pc[0], pe[1] - pc[1]) * 0.4);
        ctx.strokeStyle = TH.mark; ctx.fillStyle = TH.mark; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(pc[0], pc[1]); ctx.lineTo(pe[0], pe[1]); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(pe[0], pe[1]); ctx.lineTo(pe[0] - hl * Math.cos(ang - 0.4), pe[1] - hl * Math.sin(ang - 0.4)); ctx.lineTo(pe[0] - hl * Math.cos(ang + 0.4), pe[1] - hl * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = TH.ink; ctx.beginPath(); ctx.arc(pc[0], pc[1], 4, 0, 2 * Math.PI); ctx.fill();
    }
    var f2 = function (x) { return minus(x.toFixed(2)); };
    V3.read.innerHTML = '<b>' + DS.t[P.i0 + cur].toFixed(2) + ' s</b> · speed <b>' + vm.toFixed(2) + ' m/s</b> (up ' + f2(vu) + ', forward ' + f2(vf) + ', side ' + f2(vs) + ') · arrow at full length = ' + vmax.toFixed(2) + ' m/s · position (forward ' + f2(P.pf[cur]) + ', side ' + f2(P.ps[cur]) + ', up ' + f2(P.pu[cur]) + ') m from the start' + (V3.zoom !== 1 ? ' · zoom ' + (V3.zoom < 10 ? V3.zoom.toFixed(1) : Math.round(V3.zoom)) + '×' : '');
  }


  function show(index) {
    DS = buildDataset(DEVICES[index], FILE);
    addVelocity();
    marks = { A: null, B: null }; active = null; AN.thr = null; AN.depth = null; AN.res = null;
    view = { t0: 0, t1: full() };
    var acc = DS.groups.filter(function (g) { return g.name === 'Acceleration'; })[0] || DS.groups[0];
    mini.series = (acc.series.filter(function (s) { return s.label === 'Total'; })[0] || acc.series[0]).data;
    mini.cols = null;

    var when = '';
    if (DS.startMs === DS.startMs) {
      try { when = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: DS.naiveTime ? 'UTC' : undefined }).format(new Date(DS.startMs)); } catch (e) {}
    }
    var whole = Math.round(DS.dur);
    var dur = DS.dur < 60 ? DS.dur.toFixed(2) + ' s long' : Math.floor(whole / 60) + ' min ' + (whole % 60) + ' s long';
    $('meta').innerHTML = (DS.file && DS.file !== 'Live recording' && !IS_SAMPLE ? '<span>' + esc(DS.file) + '</span>' : '') + '<b>' + esc(shortName(DS.device)) + '</b>' + (when ? '<span>' + esc(when) + '</span>' : '') + '<span>' + dur + '</span><span>' + fmtRate(DS.fs) + '</span>';

    var dv = $('devices');
    if (DEVICES.length > 1) {
      dv.hidden = false; dv.innerHTML = '';
      DEVICES.forEach(function (d, i) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'chip';
        b.setAttribute('aria-pressed', i === index ? 'true' : 'false');
        b.innerHTML = '<b>' + esc(shortName(d.name)) + '</b>';
        b.addEventListener('click', function () { show(i); });
        dv.appendChild(b);
      });
    } else dv.hidden = true;

    var msgs = [], step = fmtMs(1 / DS.fs);
    if (DS.assumed) msgs.push('This file has no usable time stamps, so the time scale assumes 200 Hz.');
    else if (DS.fs < 100) msgs.push('This recording is at ' + fmtRate(DS.fs) + ', one sample every ' + step + '. For contact and flight times, set the output rate to 200 Hz in the WitMotion app.');
    if (DS.gaps.length) msgs.push('Bluetooth dropped out ' + (DS.gaps.length === 1 ? 'once' : DS.gaps.length + ' times') + ' during this recording. The missing ' + (DS.gaps.length === 1 ? 'stretch is' : 'stretches are') + ' shaded.');
    notice(msgs.join(' '));

    $('note').innerHTML =
      (IS_SAMPLE ? '<p>This is a sample recording, taken with the sensor at rest. “Open file” takes the .txt file the WitMotion app saves, or the .wplay file.</p>' : '') +
      '<p>“Connect USB” reads the sensor through WitMotion’s USB dongle, where the browser can open serial ports (Chrome or Edge on a computer). The dongle has to be paired with the sensor already, and no other program may be using it.</p>' +
      '<p>“Connect sensor” records straight from the sensor, in Chrome on Android. Close the WitMotion app first, because the sensor accepts one connection at a time, and keep the phone within range of the sensor while recording. WitMotion advertises about 50 metres in open air; with the sensor strapped to a moving body, expect less. Dropouts show as shaded gaps in the recording.</p>' +
      '<p>Pinch to zoom, drag to pan, and drag a marker to move it. The arrow buttons move the selected marker one sample at a time. With both markers placed, the analysis covers only the span between them.</p>' +
      '<p>Velocity and Displacement are shown along three fixed directions of the outside world: Up, and two horizontal ones. With “Axes: motion”, Forward is the horizontal direction in which the sensor moved most, and Side is across it (positive to the left); with “Axes: sensor”, Forward is where the sensor’s X axis pointed at the start of the window. Without a compass in the sensor, the horizontal directions slowly drift over long recordings. The 3D path draws the displacement with the velocity as an arrow, at the selected marker or, with Play, moving through the window; drag sideways to turn it. Every panel has a Hide button, and the page remembers which panels you hid.</p>' +
      '<p>Velocity: the page rebuilds the sensor’s orientation from the gyroscope, turns acceleration into the ground frame, removes gravity, and sums from the start of the window, where velocity is taken as zero. Wherever the sensor stands still (steady 1 g and hardly any rotation for a quarter of a second), velocity is reset to zero. With “Level ground” on, vertical velocity is also set to zero at the top of every flight and height to zero at every landing, which removes vertical drift in hops and running. Horizontal speed has no such reference while you move, because a steady lean and a steady acceleration look the same to the sensor. “Up” is vertical; “Horizontal” is speed along the ground in any direction. Displacement is that velocity summed once more: “Up” is height above the starting point, “Horizontal” is distance from it along the ground. Both drift, displacement fastest, so trust them over a second or two, not over a whole run.</p>' +
      '<p>Lifting mode is for a sensor fixed to a barbell. “Squat” counts each descent followed by a rise, and suits any lift that goes down first; “Jump squat” counts each countermovement and push that ends in a flight, and gives take-off velocity, flight time and jump height two ways (from the flight time and from the take-off velocity), with the bar held tight on the shoulders; “Snatch” follows the bar from the floor through the pull, the catch and the stand; “LPSS” (leg press, push and release) is for a sensor on the pad of a leg press that is pushed off and let fly, and draws the force profile of each push, but it does not measure a normal leg press where the feet stay on the pad; “Any lift” counts every upward movement. For the rise it reports mean velocity (range divided by time), mean propulsive velocity (up to the point where the bar slows faster than gravity alone would slow it), peak velocity, and velocity loss across the set. With the load entered, force is load × (acceleration + g) and power is force × velocity; the power profile of each rep is drawn against time, so you can see when in the rise the power is applied.</p>' +
      '<p>For running with the sensor on the lower back, contact can be read three ways. “Original” (the default) is this page’s own free-fall rule on vertical acceleration. “Linear formula” corrects it with the stride time: contact = −15 ms + 0.367 × original contact + 0.203 × stride time, fitted on published photocell data; on runners left out of the fit, 76% of steps were within 20 ms, against 46% for the original rule, but it shrinks differences between athletes and is less certain outside 15 to 25 km/h. “Benson 2019” is a published method (Sensors 19, 1483) that uses the fore-aft acceleration. Tested on published photocell data at 15 to 25 km/h, resampled to this sensor’s limits, Benson’s read contact about 14 ms long at the median with 62% of steps within 20 ms, and the free-fall rule about 17 ms short with 47% within 20 ms. Benson’s failed to give a usable result on more trials (about one in six, against one in seventy), and it is meant for steady running, not for the first and last steps of a run.</p>' +
      '<p>Steps are counted from peaks in total acceleration above the dashed threshold, marked with triangles. With the sensor on the lower back, the unshaded stretch around each triangle is that step’s contact, also marked by a magenta bar under the trace; with it on the ankle, the bar alone marks the estimated contact. Contact and flight are read from the “Vertical” trace: acceleration turned into the ground frame, with gravity still in it, so standing reads 1 g and a body in the air about 0. Touchdown is the foot of the steep rise at landing. Toe-off is the final fall of the trace to half a g above the flight floor, timed on the unfiltered signal; a low-pass copy is used only to tell that fall apart from the ripple after push-off. That copy is the “Vertical 10 Hz” trace, and the dotted line is the level it is compared with. Flights are shaded grey. Jump height comes from the flight time, and RSI is height divided by the contact time before it. Against published photocell data for running at 15 to 25 km/h (Lubrano et al., 2026), this lower-back rule read contact about 17 ms short at the median, with half of the steps within 21 ms; differences between steps, and between sessions with the same mounting, are more reliable than the absolute value.</p>' +
      '<p>The app stamps samples in bursts, as they arrive over Bluetooth. This page spaces them evenly at the sensor’s rate instead: ' + fmtRate(DS.fs) + ', one sample every ' + step + '. Markers snap to samples, so a time between two markers can be off by up to ' + step + '.</p>';

    buildPanels(); resizeAll(); changed();
  }

  function notice(msg) { var n = $('notice'); n.textContent = msg || ''; n.hidden = !msg; }

  function loadBuffer(buf, name, sample) {
    var devs;
    try { devs = parseFile(buf, name); }
    catch (e) {
      notice('“' + name + '” has no sensor rows this page can read. Open the .txt file the WitMotion app saves when you record.');
      return;
    }
    DEVICES = devs; FILE = name; IS_SAMPLE = !!sample;
    show(0);
    window.scrollTo(0, 0);
  }

  function handleFile(file) {
    if (!file) return;
    var r = new FileReader();
    r.onload = function () { loadBuffer(r.result, file.name, false); };
    r.onerror = function () { notice('“' + file.name + '” could not be read. Try opening it again.'); };
    r.readAsArrayBuffer(file);
  }

  /* ---------- wiring ---------- */
  $('open').addEventListener('click', function () { $('file').click(); });
  $('file').addEventListener('change', function (ev) { handleFile(ev.target.files[0]); ev.target.value = ''; });
  Array.prototype.forEach.call(document.querySelectorAll('[data-mode]'), function (b) {
    b.addEventListener('click', function () {
      AN.mode = b.getAttribute('data-mode');
      Array.prototype.forEach.call(document.querySelectorAll('[data-mode]'), function (q) { q.setAttribute('aria-pressed', q === b ? 'true' : 'false'); });
      changed();
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-place]'), function (b) {
    b.addEventListener('click', function () {
      AN.place = b.getAttribute('data-place'); AN.thr = null;
      Array.prototype.forEach.call(document.querySelectorAll('[data-place]'), function (q) { q.setAttribute('aria-pressed', q === b ? 'true' : 'false'); });
      changed();
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-method]'), function (b) {
    b.addEventListener('click', function () {
      AN.method = b.getAttribute('data-method');
      Array.prototype.forEach.call(document.querySelectorAll('[data-method]'), function (q) { q.setAttribute('aria-pressed', q === b ? 'true' : 'false'); });
      changed();
    });
  });
  /* Contact level: '0.5 g' = floor + 0.5 g clamped 0.2–0.8 (default, validated); −/+ = floor + margin
     in 0.05 g steps (manual); 'Flight p95' = 95th percentile of the flights, last 30 ms before
     touchdown excluded (tested worse on the dataset: −14.1 ms, IQR 45.1, 41% within 20 ms). */
  function lvlShow() {
    var v = $('lvlVal'), th = findContacts.TH;
    if (AN.thMode === 'manual') v.textContent = 'floor +' + AN.thMargin.toFixed(2);
    else if (AN.thMode === 'flight') { var lf = (findContacts.levels || []).slice().sort(function (a, b) { return a - b; }); v.textContent = lf.length ? lf[0].toFixed(2) + '–' + lf[lf.length - 1].toFixed(2) + ' g' : ''; }
    else v.textContent = th != null ? th.toFixed(2) + ' g' : '';
    $('lvlFixed').setAttribute('aria-pressed', AN.thMode === 'fixed' ? 'true' : 'false');
    $('lvlFlight').setAttribute('aria-pressed', AN.thMode === 'auto' ? 'true' : 'false');
    $('lvlEach').setAttribute('aria-pressed', AN.thMode === 'flight' ? 'true' : 'false');
  }
  function lvlStep(d) { AN.thMode = 'manual'; AN.thMargin = Math.min(1.5, Math.max(0, Math.round((AN.thMargin + d) * 20) / 20)); changed(); lvlShow(); }
  $('lvlDown').addEventListener('click', function () { lvlStep(-0.05); });
  $('lvlUp').addEventListener('click', function () { lvlStep(0.05); });
  $('lvlFixed').addEventListener('click', function () { AN.thMode = 'fixed'; AN.thMargin = 0.5; changed(); lvlShow(); });
  $('lvlFlight').addEventListener('click', function () { AN.thMode = 'auto'; changed(); lvlShow(); });
  $('lvlEach').addEventListener('click', function () { AN.thMode = 'flight'; changed(); lvlShow(); });
  function depthNow() { return AN.depth != null ? AN.depth : (AN.res && AN.res.bar && AN.res.bar.depthThr) || 0.2; }
  $('thrDown').addEventListener('click', function () {
    if (AN.mode === 'bar') AN.depth = Math.max(0.05, Math.round((depthNow() - 0.05) * 20) / 20);
    else AN.thr = Math.max(1.05, Math.round((AN.thr - 0.25) * 20) / 20);
    changed();
  });
  $('thrUp').addEventListener('click', function () {
    if (AN.mode === 'bar') AN.depth = Math.min(1.5, Math.round((depthNow() + 0.05) * 20) / 20);
    else AN.thr = Math.round((AN.thr + 0.25) * 20) / 20;
    changed();
  });
  $('thrAuto').addEventListener('click', function () { if (AN.mode === 'bar') AN.depth = null; else AN.thr = null; changed(); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-lift]'), function (b) {
    b.addEventListener('click', function () {
      AN.lift = b.getAttribute('data-lift');
      Array.prototype.forEach.call(document.querySelectorAll('[data-lift]'), function (q) { q.setAttribute('aria-pressed', q === b ? 'true' : 'false'); });
      if (DS) changed();
    });
  });
  $('share').addEventListener('click', share);
  $('barLoad').addEventListener('input', function () { if (DS) changed(); });
  $('nudgeL').addEventListener('click', function () { nudge(-1); });
  $('nudgeR').addEventListener('click', function () { nudge(1); });
  $('clear').addEventListener('click', function () { marks = { A: null, B: null }; active = null; changed(); });
  $('zoomIn').addEventListener('click', function () { zoom(0.5); });
  $('zoomOut').addEventListener('click', function () { zoom(2); });
  $('fitAll').addEventListener('click', function () { setView(0, full()); });
  $('fitAB').addEventListener('click', function () {
    if (marks.A == null || marks.B == null) return;
    var a = DS.t[marks.A], b = DS.t[marks.B], lo = Math.min(a, b), hi = Math.max(a, b), pad = Math.max((hi - lo) * 0.3, 4 / DS.fs);
    setView(lo - pad, hi - lo + 2 * pad);
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;
    if (ev.key === 'ArrowLeft') { nudge(-1); ev.preventDefault(); }
    else if (ev.key === 'ArrowRight') { nudge(1); ev.preventDefault(); }
  });
  document.addEventListener('dragover', function (ev) { ev.preventDefault(); document.body.classList.add('drop'); });
  document.addEventListener('dragleave', function () { document.body.classList.remove('drop'); });
  document.addEventListener('drop', function (ev) { ev.preventDefault(); document.body.classList.remove('drop'); if (ev.dataTransfer && ev.dataTransfer.files[0]) handleFile(ev.dataTransfer.files[0]); });

  function retheme() { readTheme(); draw(); }
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', retheme); else if (mq.addListener) mq.addListener(retheme);
  }
  new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
  if (window.ResizeObserver) new ResizeObserver(function () { if (DS) { resizeAll(); draw(); } }).observe($('panels'));
  window.addEventListener('resize', function () { if (DS) { resizeAll(); draw(); } });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { draw(); });

  /* ---------- live recording over Web Bluetooth ---------- */
  var BLE = { svc: '0000ffe5-0000-1000-8000-00805f9a34fb', notify: '0000ffe4-0000-1000-8000-00805f9a34fb' };
  var SCALE = [16, 16, 16, 2000, 2000, 2000, 180, 180, 180];
  var LIVE = { device: null, name: '', on: false, busy: false, rec: false, byUser: false, pend: new Uint8Array(0), ring: [], notes: [], rate: 0, data: null, batches: null, t0: 0, last: null, lock: null, raf: 0 };

  function nowMs() { return performance.timeOrigin + performance.now(); }
  function stdCols() {
    var cols = [];
    [['Acceleration', 'g'], ['Angular velocity', '°/s'], ['Angle', '°']].forEach(function (g) { ['X', 'Y', 'Z'].forEach(function (l) { cols.push({ group: g[0], unit: g[1], label: l }); }); });
    return cols;
  }
  function wake() {
    if (!navigator.wakeLock || LIVE.lock) return;
    navigator.wakeLock.request('screen').then(function (l) { LIVE.lock = l; l.addEventListener('release', function () { LIVE.lock = null; }); }).catch(function () {});
  }
  function liveMode(on) {
    document.body.classList.toggle('is-live', on);
    if (on) { sizeCanvas($('liveCanvas')); liveLoop(); window.scrollTo(0, 0); }
  }
  function updateLive() {
    $('live').hidden = !(LIVE.on || LIVE.busy || LIVE.last);
    $('connect').hidden = LIVE.on || LIVE.busy;
    $('connectUsb').hidden = LIVE.on || LIVE.busy || !navigator.serial;
    $('liveInfo').title = ''; $('liveName').textContent = LIVE.on ? LIVE.name + ' connected' : LIVE.busy ? 'Connecting to ' + LIVE.name + '…' : 'Sensor disconnected';
    if (!LIVE.on) $('liveInfo').textContent = '';
    $('liveDisc').hidden = !LIVE.on;
    var rb = $('recBtn'); rb.hidden = !LIVE.on;
    rb.textContent = LIVE.rec ? 'Stop' : LIVE.last ? 'Record again' : 'Start recording';
    rb.classList.toggle('on', LIVE.rec);
    var noSave = !LIVE.last || LIVE.rec;
    $('saveBtn').hidden = noSave; $('recName').hidden = noSave;
    $('saveBtn').textContent = DIR.handle ? 'Save to ' + DIR.label : 'Save to Downloads';
    $('dirBtn').hidden = noSave || !dirSupported(); $('dirBtn').textContent = DIR.handle ? 'Change folder' : 'Choose folder'; $('shareFileBtn').hidden = noSave || !canShareFiles();
    if (noSave) $('saveNote').hidden = true;
    if (!LIVE.rec) $('recClock').textContent = '';
  }

  function onData(ev) { var dv = ev.target.value; ingest(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength)); }
  /* Bytes from the sensor, whichever way they arrive (Bluetooth or a USB serial dongle). */
  function ingest(inc) {
    var now = nowMs();
    var buf = new Uint8Array(LIVE.pend.length + inc.length); buf.set(LIVE.pend); buf.set(inc, LIVE.pend.length);
    var view2 = new DataView(buf.buffer), p = 0, rows = [], k;
    while (p + 20 <= buf.length) {
      if (buf[p] === 0x55 && buf[p + 1] === 0x61) {
        var r = []; for (k = 0; k < 9; k++) r.push(view2.getInt16(p + 2 + 2 * k, true) / 32768 * SCALE[k]);
        rows.push(r); p += 20;
      } else if (buf[p] === 0x55 && buf[p + 1] === 0x71) p += 20;
      else p++;
    }
    LIVE.pend = buf.slice(p);
    var n = rows.length; if (!n) return;
    LIVE.notes.push([now, n]);
    while (LIVE.notes.length > 3 && now - LIVE.notes[0][0] > 2000) LIVE.notes.shift();
    if (LIVE.notes.length > 3) {
      var cnt = 0; for (k = 1; k < LIVE.notes.length; k++) cnt += LIVE.notes[k][1];
      LIVE.rate = cnt / ((now - LIVE.notes[0][0]) / 1000);
    }
    var fs = LIVE.rate > 5 ? LIVE.rate : 200;
    rows.forEach(function (r, i) {
      LIVE.ring.push({ t: now / 1000 - (n - 1 - i) / fs, a: Math.sqrt(r[0] * r[0] + r[1] * r[1] + r[2] * r[2]), g: Math.sqrt(r[3] * r[3] + r[4] * r[4] + r[5] * r[5]) });
      if (LIVE.rec) for (k = 0; k < 9; k++) LIVE.data[k].push(r[k]);
    });
    if (LIVE.rec) LIVE.batches.push({ ms: now, n: n });
    if (LIVE.ring.length > 4000) LIVE.ring.splice(0, LIVE.ring.length - 2400);
  }

  function connect() {
    if (!navigator.bluetooth) { notice('This browser cannot connect to Bluetooth sensors. Open this page in Chrome on Android.'); return; }
    notice('');
    navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'WT' }, { services: [BLE.svc] }], optionalServices: [BLE.svc] })
      .then(function (d) {
        LIVE.device = d; LIVE.name = d.name || 'Sensor'; LIVE.busy = true; LIVE.byUser = false; updateLive();
        d.addEventListener('gattserverdisconnected', onGone);
        return d.gatt.connect();
      })
      .then(function (srv) { return srv.getPrimaryService(BLE.svc); })
      .then(function (svc) { return svc.getCharacteristic(BLE.notify); })
      .then(function (c) { c.addEventListener('characteristicvaluechanged', onData); return c.startNotifications(); })
      .then(function () {
        LIVE.busy = false; LIVE.on = true; LIVE.ring = []; LIVE.notes = []; LIVE.rate = 0; LIVE.pend = new Uint8Array(0);
        updateLive(); liveMode(true); wake();
      })
      .catch(function (e) {
        var was = LIVE.busy; LIVE.busy = false; LIVE.on = false; updateLive();
        if (!was && e && e.name === 'NotFoundError') return;
        if (e && (e.name === 'SecurityError' || e.name === 'NotAllowedError')) notice('Bluetooth is blocked where this page is running. Open the copy of this page hosted at its own address, in Chrome on Android.');
        else notice('The sensor did not connect' + (e && e.message ? ' (' + e.message + ')' : '') + '. Close the WitMotion app, check the sensor is switched on, and try again.');
        try { if (LIVE.device && LIVE.device.gatt.connected) LIVE.device.gatt.disconnect(); } catch (x) {}
      });
  }
  function onGone() {
    var wasOn = LIVE.on, wasRec = LIVE.rec;
    LIVE.on = false; LIVE.busy = false;
    if (LIVE.lock) { try { LIVE.lock.release(); } catch (e) {} }
    if (wasRec) recStop();
    liveMode(false); updateLive();
    if (wasOn && !LIVE.byUser) notice('The sensor disconnected.' + (wasRec ? ' The recording up to that point is shown below.' : '') + ' Bring the phone closer and connect again.');
  }
  function recStart() {
    LIVE.data = [[], [], [], [], [], [], [], [], []]; LIVE.batches = []; LIVE.rec = true; LIVE.t0 = performance.now();
    notice(''); updateLive(); liveMode(true); wake();
  }
  function recStop() {
    LIVE.rec = false;
    var N = LIVE.data ? LIVE.data[0].length : 0;
    if (N < 20) { notice('No samples arrived during that recording. Check the sensor is switched on and close to the phone.'); updateLive(); return; }
    var dev = { name: LIVE.name, naiveTime: false, batches: LIVE.batches, cols: stdCols(), data: LIVE.data };
    LIVE.last = dev; DEVICES = [dev]; FILE = 'Live recording'; IS_SAMPLE = false;
    liveMode(false); updateLive(); show(0);
  }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function recFile() {
    var dev = LIVE.last; if (!dev) return null;
    var L = ['time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)'], i = 0;
    var dec = [4, 4, 4, 3, 3, 3, 3, 3, 3];
    dev.batches.forEach(function (b) {
      var d = new Date(b.ms), msr = d.getMilliseconds();
      var st = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + '.' + (msr < 10 ? '00' : msr < 100 ? '0' : '') + msr;
      for (var q = 0; q < b.n; q++, i++) {
        var row = st + '\t' + dev.name;
        for (var k = 0; k < 9; k++) row += '\t' + dev.data[k][i].toFixed(dec[k]);
        L.push(row);
      }
    });
    var d0 = new Date(dev.batches[0].ms);
    // a typed name is used as it is (minus characters a file name cannot hold); without one, the date and time
    var lab = $('recName').value.replace(/[\\\/:*?"<>|\u0000-\u001F]+/g, '-').replace(/\.txt$/i, '').replace(/^[\s.]+|[\s.]+$/g, '');
    var name = lab ? lab + '.txt' : 'WitMotion_' + d0.getFullYear() + '-' + p2(d0.getMonth() + 1) + '-' + p2(d0.getDate()) + '_' + p2(d0.getHours()) + '-' + p2(d0.getMinutes()) + '-' + p2(d0.getSeconds()) + '.txt';
    return { name: name, blob: new Blob([L.join('\r\n') + '\r\n'], { type: 'text/plain' }) };
  }
  /* A chosen folder (where the browser offers folder access): recordings are written
     straight into it. The choice is remembered between visits. */
  var DIR = { handle: null, label: '' };
  function dirSupported() { return typeof window.showDirectoryPicker === 'function'; }
  function dirStore(mode, value) {
    return new Promise(function (resolve) {
      try {
        var rq = indexedDB.open('witmotion-viewer', 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('kv'); };
        rq.onerror = function () { resolve(null); };
        rq.onsuccess = function () {
          try {
            var tx = rq.result.transaction('kv', mode), st = tx.objectStore('kv'), r = mode === 'readwrite' ? st.put(value, 'dir') : st.get('dir');
            r.onsuccess = function () { resolve(r.result || null); }; r.onerror = function () { resolve(null); };
          } catch (e) { resolve(null); }
        };
      } catch (e) { resolve(null); }
    });
  }
  function setDir(h, parentName) {
    DIR.handle = h; DIR.label = h ? (parentName && parentName !== h.name ? parentName + ' / ' + h.name : h.name) : '';
    updateLive();
  }
  function pickDir() {
    window.showDirectoryPicker({ mode: 'readwrite', startIn: 'documents' }).then(function (parent) {
      return { h: parent, p: '' };
    }).then(function (r) {
      setDir(r.h, r.p); dirStore('readwrite', { handle: r.h, parent: r.p });
      $('saveNote').textContent = 'Recordings will be saved in ' + DIR.label + '.'; $('saveNote').hidden = false;
    }).catch(function (e) {
      if (e && e.name === 'AbortError') return;
      $('saveNote').textContent = 'That folder could not be used' + (e && e.message ? ' (' + e.message + ')' : '') + '. Pick another one, such as Documents.'; $('saveNote').hidden = false;
    });
  }
  // never write over an earlier recording that has the same name: add (2), (3), ... instead
  function freeName(h, name, k) {
    var cand = k ? name.replace(/(\.txt)?$/i, ' (' + (k + 1) + ')$1') : name;
    return h.getFileHandle(cand).then(function () { return k > 98 ? cand : freeName(h, name, k + 1); }, function () { return cand; });
  }
  function saveToDir(f) {
    var h = DIR.handle;
    return Promise.resolve(h.queryPermission ? h.queryPermission({ mode: 'readwrite' }) : 'granted').then(function (p) {
      return p === 'granted' ? p : h.requestPermission({ mode: 'readwrite' });
    }).then(function (p) {
      if (p !== 'granted') throw new Error('permission was not given');
      return freeName(h, f.name, 0);
    }).then(function (nm) {
      f.name = nm;
      return h.getFileHandle(nm, { create: true });
    }).then(function (fh) { return fh.createWritable(); }).then(function (w) { return w.write(f.blob).then(function () { return w.close(); }); });
  }
  function saveRec() {
    var f = recFile(); if (!f) return;
    if (DIR.handle) {
      saveToDir(f).then(function () {
        $('saveNote').textContent = 'Saved in ' + DIR.label + ' as ' + f.name + '.'; $('saveNote').hidden = false;
      }).catch(function (e) {
        downloadRec(f, 'The folder could not be written to' + (e && e.message ? ' (' + e.message + ')' : '') + ', so the file went to Downloads instead, as ' + f.name + '.');
      });
      return;
    }
    downloadRec(f, 'Saved in the phone’s Downloads folder as ' + f.name + '. Open the Files app and choose Downloads to find it.');
  }
  function downloadRec(f, msg) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(f.blob); a.download = f.name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    $('saveNote').textContent = msg;
    $('saveNote').hidden = false;
  }
  function shareFile(f) {
    try { return new File([f.blob], f.name, { type: 'text/plain' }); } catch (e) { return null; }
  }
  function canShareFiles() {
    try { var probe = new File(['x'], 'x.txt', { type: 'text/plain' }); return !!(navigator.canShare && navigator.canShare({ files: [probe] })); } catch (e) { return false; }
  }
  function shareRec() {
    var f = recFile(); if (!f) return;
    var file = shareFile(f); if (!file) return;
    navigator.share({ files: [file], title: f.name }).catch(function () {});
  }

  function drawLive() {
    var c = $('liveCanvas'), ctx = c.getContext('2d'), W = c._w, H = c._h; if (!W) return;
    ctx.setTransform(c._dpr, 0, 0, c._dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    var now = nowMs() / 1000, SPAN = 6, ring = LIVE.ring, half = H / 2;
    var i0 = 0; while (i0 < ring.length && ring[i0].t < now - SPAN) i0++;
    [['a', 'Acceleration', 'g', 2, TH.ink], ['g', 'Rotation', '°/s', 200, TH.sy]].forEach(function (cfg, row) {
      var top = row * half + 18, h = half - 24, hi = cfg[3], i;
      for (i = i0; i < ring.length; i++) if (ring[i][cfg[0]] > hi) hi = ring[i][cfg[0]];
      hi *= 1.08;
      ctx.strokeStyle = TH.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, top + h + 0.5); ctx.lineTo(W, top + h + 0.5); ctx.stroke();
      ctx.strokeStyle = cfg[4]; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.beginPath();
      for (i = i0; i < ring.length; i++) {
        var x = (ring[i].t - (now - SPAN)) / SPAN * W, y = top + (1 - ring[i][cfg[0]] / hi) * h;
        if (i === i0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.font = FONT; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.fillStyle = TH.muted;
      ctx.fillText(cfg[1] + ', ' + cfg[2], 0, top - 5);
      ctx.textAlign = 'right';
      var cur = ring.length ? ring[ring.length - 1][cfg[0]] : 0;
      ctx.fillText('now ' + cur.toFixed(row ? 0 : 2) + ', top of scale ' + hi.toFixed(row ? 0 : 1), W, top - 5);
    });
  }
  function liveLoop() {
    if (LIVE.raf) return;
    var step = function () {
      LIVE.raf = 0;
      if (!document.body.classList.contains('is-live')) return;
      drawLive();
      if (LIVE.rec) $('recClock').textContent = ((performance.now() - LIVE.t0) / 1000).toFixed(1) + ' s';
      var stale = LIVE.notes.length && nowMs() - LIVE.notes[LIVE.notes.length - 1][0] > 1500;
      $('liveInfo').textContent = !LIVE.notes.length || stale ? 'waiting for data…' : LIVE.rate ? (LIVE.rate < 90 ? Math.round(LIVE.rate) + ' Hz: set the output rate to 200 Hz in the WitMotion app' : Math.round(LIVE.rate / 10) * 10 + ' Hz') : '';
      LIVE.raf = requestAnimationFrame(step);
    };
    LIVE.raf = requestAnimationFrame(step);
  }

  $('connect').addEventListener('click', connect);
  $('liveDisc').addEventListener('click', function () { LIVE.byUser = true; if (LIVE.port) { closeSerial(); return; } try { LIVE.device.gatt.disconnect(); } catch (e) { onGone(); } });

  /* USB route: WitMotion's dongle shows up as a serial port (115200 baud) and passes on the
     same packets the sensor sends over Bluetooth. */
  function pumpSerial() {
    var r = LIVE.reader; if (!r) return;
    r.read().then(function (res) {
      if (res.done) return;
      if (res.value && res.value.length) ingest(res.value);
      if (LIVE.port) pumpSerial();
    }).catch(function () { if (LIVE.port) { LIVE.port = null; LIVE.reader = null; onGone(); } });
  }
  function closeSerial() {
    var p = LIVE.port, r = LIVE.reader; LIVE.port = null; LIVE.reader = null;
    Promise.resolve(r ? r.cancel() : null).catch(function () {}).then(function () { try { if (r) r.releaseLock(); } catch (e) {} return p ? p.close() : null; }).catch(function () {}).then(onGone);
  }
  function connectSerial() {
    if (!navigator.serial) { notice('This browser cannot open USB serial ports. Use Chrome or Edge on a computer.'); return; }
    notice('');
    var port;
    navigator.serial.requestPort().then(function (p) {
      port = p; LIVE.name = 'USB dongle'; LIVE.busy = true; LIVE.byUser = false; updateLive();
      return p.open({ baudRate: 115200 });
    }).then(function () {
      LIVE.port = port; LIVE.reader = port.readable.getReader(); LIVE.device = null;
      LIVE.busy = false; LIVE.on = true; LIVE.ring = []; LIVE.notes = []; LIVE.rate = 0; LIVE.pend = new Uint8Array(0);
      updateLive(); liveMode(true); wake(); pumpSerial();
    }).catch(function (e) {
      var was = LIVE.busy; LIVE.busy = false; LIVE.on = false; updateLive();
      if (!was && e && e.name === 'NotFoundError') return;
      if (e && e.name === 'SecurityError') notice('USB access is blocked where this page is running. Open the page from its own address or as a local file in Chrome.');
      else notice('The USB port did not open' + (e && e.message ? ' (' + e.message + ')' : '') + '. Close any other program using the dongle, such as the WitMotion software, and try again.');
    });
  }
  $('connectUsb').addEventListener('click', connectSerial);
  $('connectUsb').hidden = !navigator.serial;
  if (navigator.serial && navigator.serial.addEventListener) navigator.serial.addEventListener('disconnect', function (ev) { if (LIVE.port && (ev.target === LIVE.port || ev.port === LIVE.port)) { LIVE.port = null; LIVE.reader = null; onGone(); } });
  $('recBtn').addEventListener('click', function () { if (LIVE.rec) recStop(); else recStart(); });
  $('saveBtn').addEventListener('click', saveRec);
  $('shareFileBtn').addEventListener('click', shareRec);
  $('dirBtn').addEventListener('click', pickDir);
  if (dirSupported()) dirStore('readonly').then(function (v) { if (v && v.handle) setDir(v.handle, v.parent); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && LIVE.on) wake(); });

  readTheme();
  (function start() {
    var bin = atob(SAMPLE_B64), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    loadBuffer(u.buffer, SAMPLE_NAME, true);
  })();

  window.__viewer = { set: function (ta, tb) { marks.A = ta == null ? null : nearestIndex(ta); marks.B = tb == null ? null : nearestIndex(tb); active = null; changed(); }, state: function () { return { view: view, marks: marks, active: active, fs: DS && DS.fs, N: DS && DS.N, file: FILE, live: { on: LIVE.on, rec: LIVE.rec, rate: LIVE.rate, ring: LIVE.ring.length }, dur: DS && DS.dur, groups: DS && DS.groups.length, gaps: DS && DS.gaps.length, vel: VEL.info, method: VEL.method, benson: bensonContacts.info, contacts: VEL.contacts, an: AN.res && { thigh: AN.res.thigh, events: AN.res.events, ankle: AN.res.ankle, bar: AN.res.bar, rows: AN.res.rows, thr: AN.res.thr, events: AN.res.events.length, jumps: AN.res.jumps.map(function (j) { return [Math.round(j.flight*1000), j.contact == null ? null : Math.round(j.contact*1000)]; }), rate: AN.res.rate, iv: AN.res.iv } }; } };
})();
