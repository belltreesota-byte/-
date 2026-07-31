/* =========================================================
   charts.js — 依存ライブラリなしの SVG チャート
   ・1本の軸のみ (二軸グラフは作らない)
   ・カテゴリ色はスロット順で固定 (使い回さない)
   ・ホバーで必ずツールチップを出す
   ========================================================= */
(function (global) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var tooltipEl = null;

  function el(name, attrs, parent) {
    var node = global.document.createElementNS(NS, name);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(node);
    return node;
  }

  function tooltip() {
    if (!tooltipEl) {
      tooltipEl = global.document.createElement('div');
      tooltipEl.className = 'chart-tooltip';
      tooltipEl.hidden = true;
      global.document.body.appendChild(tooltipEl);
    }
    return tooltipEl;
  }

  function showTip(evt, html) {
    var t = tooltip();
    t.innerHTML = html;
    t.hidden = false;
    var pad = 14;
    var w = t.offsetWidth, h = t.offsetHeight;
    var x = evt.clientX + pad, y = evt.clientY + pad;
    if (x + w > global.innerWidth - 8) x = evt.clientX - w - pad;
    if (y + h > global.innerHeight - 8) y = evt.clientY - h - pad;
    t.style.left = Math.max(8, x) + 'px';
    t.style.top = Math.max(8, y) + 'px';
  }
  function hideTip() { if (tooltipEl) tooltipEl.hidden = true; }

  function compactYen(v) {
    var n = Math.abs(v);
    if (n >= 100000000) return (v / 100000000).toFixed(1) + '億';
    if (n >= 10000) return Math.round(v / 1000) / 10 + '万';
    return String(Math.round(v));
  }

  /** 目盛りがきりの良い数字になるスケールを選ぶ */
  function niceScale(maxV, ticks) {
    ticks = ticks || 4;
    if (!(maxV > 0)) return { top: ticks, step: 1 };
    var raw = maxV / ticks;
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var norm = raw / mag;
    var mult = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    var step = mult * mag;
    return { top: step * Math.ceil(maxV / step), step: step };
  }

  /** 角丸を data-end 側だけに付けたパス */
  function barPath(x, y, w, h, r, dir) {
    r = Math.max(0, Math.min(r, w / 2, h));
    if (h <= 0.5) return 'M' + x + ',' + (y + h) + 'h' + w;
    if (dir === 'up') { // 縦棒: 上端だけ角丸
      return 'M' + x + ',' + (y + h) +
        'V' + (y + r) + 'a' + r + ',' + r + ' 0 0 1 ' + r + ',' + -r +
        'h' + (w - 2 * r) + 'a' + r + ',' + r + ' 0 0 1 ' + r + ',' + r +
        'V' + (y + h) + 'Z';
    }
    // 横棒: 右端だけ角丸
    r = Math.max(0, Math.min(r, h / 2, w));
    return 'M' + x + ',' + y +
      'H' + (x + w - r) + 'a' + r + ',' + r + ' 0 0 1 ' + r + ',' + r +
      'V' + (y + h - r) + 'a' + r + ',' + r + ' 0 0 1 ' + -r + ',' + r +
      'H' + x + 'Z';
  }

  /* ---------------------------------------------------------
     折れ線 (推移) + 参照線
     opts: { data:[{label, value, note}], valueFmt, referenceValue, referenceLabel, series1 }
     --------------------------------------------------------- */
  function lineChart(container, opts) {
    container.innerHTML = '';
    var data = opts.data || [];
    if (!data.length) { container.innerHTML = '<p class="empty-state">データがありません</p>'; return; }

    var W = 760, H = 230, m = { t: 18, r: 22, b: 30, l: 52 };
    var iw = W - m.l - m.r, ih = H - m.t - m.b;
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.ariaLabel || '推移グラフ' }, container);

    var maxV = Math.max.apply(null, data.map(function (d) { return d.value || 0; }).concat(opts.referenceValue || 0));
    var sc = niceScale(maxV * 1.1, 4);
    var top = sc.top;
    var y = function (v) { return m.t + ih - (v / top) * ih; };
    var x = function (i) { return data.length === 1 ? m.l + iw / 2 : m.l + (i / (data.length - 1)) * iw; };

    // グリッド (控えめ)
    for (var gv = 0; gv <= top + 1e-6; gv += sc.step) {
      el('line', { x1: m.l, x2: m.l + iw, y1: y(gv), y2: y(gv), class: 'grid-line' }, svg);
      el('text', { x: m.l - 8, y: y(gv) + 3.5, 'text-anchor': 'end', class: 'axis-text' }, svg)
        .textContent = opts.axisFmt ? opts.axisFmt(gv) : compactYen(gv);
    }
    el('line', { x1: m.l, x2: m.l + iw, y1: y(0), y2: y(0), class: 'axis-line' }, svg);

    // 参照線 (目標) — 第2の軸ではなく同一スケール上の基準線
    if (opts.referenceValue) {
      el('line', {
        x1: m.l, x2: m.l + iw, y1: y(opts.referenceValue), y2: y(opts.referenceValue),
        stroke: 'var(--text-muted)', 'stroke-width': 1.5, 'stroke-dasharray': '5 4'
      }, svg);
      el('text', {
        x: m.l + iw, y: y(opts.referenceValue) - 6, 'text-anchor': 'end', class: 'axis-text'
      }, svg).textContent = (opts.referenceLabel || '目標') + ' ' + compactYen(opts.referenceValue);
    }

    // 線
    var d = data.map(function (p, i) { return (i ? 'L' : 'M') + x(i) + ',' + y(p.value || 0); }).join(' ');
    el('path', {
      d: d, fill: 'none', stroke: opts.color || 'var(--series-1)',
      'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round'
    }, svg);

    // マーカー (8px) — 重なり回避のサーフェスリング付き
    data.forEach(function (p, i) {
      el('circle', {
        cx: x(i), cy: y(p.value || 0), r: 4,
        fill: opts.color || 'var(--series-1)', stroke: 'var(--surface-1)', 'stroke-width': 2
      }, svg);
      el('text', { x: x(i), y: H - 9, 'text-anchor': 'middle', class: 'axis-text' }, svg).textContent = p.label;

      var hit = el('rect', {
        x: x(i) - iw / (data.length * 2) - 2, y: m.t,
        width: iw / data.length + 4, height: ih, class: 'hit'
      }, svg);
      hit.addEventListener('mousemove', function (e) {
        showTip(e, '<strong>' + p.fullLabel + '</strong>' +
          '<div class="tt-row"><span class="legend-swatch" style="background:' + (opts.color || 'var(--series-1)') + '"></span>' +
          (opts.seriesName || '値') + ' ' + (opts.valueFmt ? opts.valueFmt(p.value) : p.value) + '</div>' +
          (p.note ? '<div class="tt-row">' + p.note + '</div>' : ''));
      });
      hit.addEventListener('mouseleave', hideTip);
    });

    // 直近の値のみ直接ラベル (全点には付けない)
    var last = data[data.length - 1];
    el('text', {
      x: x(data.length - 1), y: y(last.value || 0) - 11, 'text-anchor': 'end', class: 'mark-label'
    }, svg).textContent = opts.valueFmt ? opts.valueFmt(last.value) : last.value;
  }

  /* ---------------------------------------------------------
     縦棒 (月次比較)
     --------------------------------------------------------- */
  function columnChart(container, opts) {
    container.innerHTML = '';
    var data = opts.data || [];
    if (!data.length) { container.innerHTML = '<p class="empty-state">データがありません</p>'; return; }

    var W = 760, H = 210, m = { t: 18, r: 16, b: 30, l: 52 };
    var iw = W - m.l - m.r, ih = H - m.t - m.b;
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.ariaLabel || '棒グラフ' }, container);

    var maxV = Math.max.apply(null, data.map(function (d) { return d.value || 0; }).concat(opts.referenceValue || 0));
    var sc = niceScale(maxV * 1.1, 4);
    var top = sc.top;
    var y = function (v) { return m.t + ih - (v / top) * ih; };
    var slot = iw / data.length;
    var bw = Math.min(46, slot - 8); // 隣接バー間に 2px 以上のサーフェス隙間

    for (var gv = 0; gv <= top + 1e-6; gv += sc.step) {
      el('line', { x1: m.l, x2: m.l + iw, y1: y(gv), y2: y(gv), class: 'grid-line' }, svg);
      el('text', { x: m.l - 8, y: y(gv) + 3.5, 'text-anchor': 'end', class: 'axis-text' }, svg)
        .textContent = opts.axisFmt ? opts.axisFmt(gv) : compactYen(gv);
    }
    el('line', { x1: m.l, x2: m.l + iw, y1: y(0), y2: y(0), class: 'axis-line' }, svg);

    if (opts.referenceValue) {
      el('line', {
        x1: m.l, x2: m.l + iw, y1: y(opts.referenceValue), y2: y(opts.referenceValue),
        stroke: 'var(--text-muted)', 'stroke-width': 1.5, 'stroke-dasharray': '5 4'
      }, svg);
      el('text', { x: m.l + iw, y: y(opts.referenceValue) - 6, 'text-anchor': 'end', class: 'axis-text' }, svg)
        .textContent = (opts.referenceLabel || '目標');
    }

    data.forEach(function (p, i) {
      var cx = m.l + slot * i + slot / 2;
      var v = p.value || 0;
      var h = Math.max(0, y(0) - y(v));
      el('path', {
        d: barPath(cx - bw / 2, y(v), bw, h, 4, 'up'),
        fill: p.color || opts.color || 'var(--series-1)'
      }, svg);
      el('text', { x: cx, y: H - 9, 'text-anchor': 'middle', class: 'axis-text' }, svg).textContent = p.label;

      var hit = el('rect', { x: cx - slot / 2, y: m.t, width: slot, height: ih, class: 'hit' }, svg);
      hit.addEventListener('mousemove', function (e) {
        showTip(e, '<strong>' + (p.fullLabel || p.label) + '</strong>' +
          '<div class="tt-row"><span class="legend-swatch" style="background:' + (p.color || opts.color || 'var(--series-1)') + '"></span>' +
          (opts.seriesName || '値') + ' ' + (opts.valueFmt ? opts.valueFmt(v) : v) + '</div>' +
          (p.note ? '<div class="tt-row">' + p.note + '</div>' : ''));
      });
      hit.addEventListener('mouseleave', hideTip);
    });
  }

  /* ---------------------------------------------------------
     横棒 (構成比・ランキング)
     --------------------------------------------------------- */
  function barChart(container, opts) {
    container.innerHTML = '';
    var data = (opts.data || []).slice(0, opts.limit || 8);
    if (!data.length) { container.innerHTML = '<p class="empty-state">データがありません</p>'; return; }

    var labelW = opts.labelWidth || 150;
    var rowH = 30, gap = 8;
    var W = 760, H = data.length * (rowH + gap) + 8;
    var iw = W - labelW - 78;
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.ariaLabel || '構成比' }, container);

    var top = Math.max.apply(null, data.map(function (d) { return d.value || 0; })) || 1;

    data.forEach(function (p, i) {
      var yy = i * (rowH + gap) + 4;
      var w = Math.max(2, (p.value / top) * iw);

      var label = el('text', {
        x: 0, y: yy + rowH / 2 + 4, class: 'axis-text', fill: 'var(--text-secondary)'
      }, svg);
      label.textContent = p.label.length > 12 ? p.label.slice(0, 11) + '…' : p.label;

      el('path', {
        d: barPath(labelW, yy, w, rowH - 6, 4, 'right'),
        fill: p.color || opts.color || 'var(--series-1)'
      }, svg);

      el('text', {
        x: labelW + w + 8, y: yy + rowH / 2 + 4, class: 'mark-label'
      }, svg).textContent = opts.valueFmt ? opts.valueFmt(p.value) : p.value;

      var hit = el('rect', { x: 0, y: yy - gap / 2, width: W, height: rowH + gap, class: 'hit' }, svg);
      hit.addEventListener('mousemove', function (e) {
        showTip(e, '<strong>' + p.label + '</strong>' +
          '<div class="tt-row"><span class="legend-swatch" style="background:' + (p.color || opts.color || 'var(--series-1)') + '"></span>' +
          (opts.seriesName || '値') + ' ' + (opts.valueFmt ? opts.valueFmt(p.value) : p.value) + '</div>' +
          (p.note ? '<div class="tt-row">' + p.note + '</div>' : ''));
      });
      hit.addEventListener('mouseleave', hideTip);
    });
  }

  /* ---------------------------------------------------------
     ファネル (順序のあるステージ = 単一色相の順序ランプ)
     stages: [{label, value, unit}]
     --------------------------------------------------------- */
  var ORD = ['var(--ord-5)', 'var(--ord-4)', 'var(--ord-3)', 'var(--ord-2)', 'var(--ord-1)'];

  function funnelChart(container, stages) {
    container.innerHTML = '';
    if (!stages || !stages.length) { container.innerHTML = '<p class="empty-state">データがありません</p>'; return; }

    var labelW = 140, rowH = 34, gap = 10;
    var W = 760, H = stages.length * (rowH + gap);
    var iw = W - labelW - 190;
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'SNSファネル' }, container);
    var top = stages[0].value || 1;

    stages.forEach(function (s, i) {
      var yy = i * (rowH + gap);
      var w = Math.max(3, (s.value / top) * iw);
      var color = ORD[Math.min(i, ORD.length - 1)];

      el('text', { x: 0, y: yy + rowH / 2 + 4, class: 'axis-text', fill: 'var(--text-secondary)' }, svg)
        .textContent = s.label;
      el('path', { d: barPath(labelW, yy, w, rowH - 6, 4, 'right'), fill: color }, svg);
      el('text', { x: labelW + w + 8, y: yy + rowH / 2 + 4, class: 'mark-label' }, svg)
        .textContent = Number(s.value).toLocaleString('ja-JP') + (s.unit || '');

      if (i > 0) {
        var prevV = stages[i - 1].value;
        var rate = prevV ? s.value / prevV : 0;
        el('text', {
          x: W - 4, y: yy + rowH / 2 + 4, 'text-anchor': 'end', class: 'axis-text'
        }, svg).textContent = '↓ 移行率 ' + (rate * 100).toFixed(rate < 0.01 ? 2 : 1) + '%';
      }

      var hit = el('rect', { x: 0, y: yy - gap / 2, width: W, height: rowH + gap, class: 'hit' }, svg);
      hit.addEventListener('mousemove', function (e) {
        showTip(e, '<strong>' + s.label + '</strong>' +
          '<div class="tt-row"><span class="legend-swatch" style="background:' + color + '"></span>' +
          Number(s.value).toLocaleString('ja-JP') + (s.unit || '') + '</div>' +
          (s.note ? '<div class="tt-row">' + s.note + '</div>' : ''));
      });
      hit.addEventListener('mouseleave', hideTip);
    });
  }

  global.Charts = {
    lineChart: lineChart,
    columnChart: columnChart,
    barChart: barChart,
    funnelChart: funnelChart,
    compactYen: compactYen,
    hideTip: hideTip
  };
})(window);
