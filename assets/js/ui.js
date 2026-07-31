/* =========================================================
   ui.js — 画面描画
   ========================================================= */
(function (global) {
  'use strict';

  var doc = global.document;
  var S = global.Store;
  var A = global.Analytics;
  var Fmt = A.Fmt;
  var C = global.Charts;
  var Org = global.Org;

  var UI = { view: 'dashboard', month: S.currentMonth() };

  /* ---------------- 汎用ヘルパ ---------------- */
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function $(sel, root) { return (root || doc).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    global.clearTimeout(toastTimer);
    toastTimer = global.setTimeout(function () { t.hidden = true; }, 2600);
  }

  function openModal(title, bodyHtml, onMount) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = bodyHtml;
    $('#modalBackdrop').hidden = false;
    if (onMount) onMount($('#modalBody'));
    var first = $('#modalBody input, #modalBody select, #modalBody textarea');
    if (first) first.focus();
  }
  function closeModal() { $('#modalBackdrop').hidden = true; $('#modalBody').innerHTML = ''; }

  function severityBadge(sev) {
    var label = A.SEV_LABEL[sev] || sev;
    return '<span class="badge badge-' + sev + '"><span class="badge-dot dot-' + sev + '"></span>' + label + '</span>';
  }

  function deltaHtml(now, prev, fmt) {
    if (prev === null || prev === undefined || prev === 0) return '<span class="delta flat">前月比 —</span>';
    var d = now - prev;
    var cls = d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
    var arrow = d > 0 ? '▲' : d < 0 ? '▼' : '－';
    var rate = prev ? (d / prev) : 0;
    return '<span class="delta ' + cls + '">' + arrow + ' ' + (fmt ? fmt(Math.abs(d)) : Math.abs(d)) +
      '（' + (rate >= 0 ? '+' : '−') + Math.abs(rate * 100).toFixed(0) + '%）</span>';
  }

  function stat(label, value, unit, foot) {
    return '<div class="stat">' +
      '<div class="stat-label">' + label + '</div>' +
      '<div class="stat-value">' + value + (unit ? '<span class="unit">' + unit + '</span>' : '') + '</div>' +
      '<div class="stat-foot">' + (foot || '') + '</div>' +
      '</div>';
  }

  function memberChip(id) {
    var m = Org.get(id);
    if (!m) return '';
    return '<span class="badge"><span aria-hidden="true">' + m.avatar + '</span>' + esc(m.name) + '</span>';
  }

  function field(label, name, type, value, extra) {
    extra = extra || {};
    var attrs = 'name="' + name + '" value="' + esc(value === null || value === undefined ? '' : value) + '"';
    if (extra.step) attrs += ' step="' + extra.step + '"';
    if (extra.min !== undefined) attrs += ' min="' + extra.min + '"';
    if (extra.placeholder) attrs += ' placeholder="' + esc(extra.placeholder) + '"';
    if (extra.required) attrs += ' required';
    return '<label class="field"><span>' + label + '</span><input type="' + type + '" ' + attrs + '></label>';
  }

  function selectField(label, name, value, options) {
    var opts = options.map(function (o) {
      return '<option value="' + esc(o.value) + '"' + (o.value === value ? ' selected' : '') + '>' + esc(o.label) + '</option>';
    }).join('');
    return '<label class="field"><span>' + label + '</span><select name="' + name + '">' + opts + '</select></label>';
  }

  function readForm(root) {
    var out = {};
    $$('input,select,textarea', root).forEach(function (i) {
      if (!i.name) return;
      out[i.name] = i.type === 'number' ? (i.value === '' ? null : Number(i.value)) : i.value;
    });
    return out;
  }

  var STATUS_OPTIONS = [
    { value: 'lead', label: '見込み' },
    { value: 'progress', label: '進行中' },
    { value: 'delivered', label: '納品済' },
    { value: 'paid', label: '入金済' }
  ];
  var STATUS_LABEL = { lead: '見込み', progress: '進行中', delivered: '納品済', paid: '入金済' };
  var CHANNEL_OPTIONS = Object.keys(A.CHANNEL_LABEL)
    .filter(function (k) { return k !== ''; })
    .map(function (k) { return { value: k, label: A.CHANNEL_LABEL[k] }; });

  /* =========================================================
     ダッシュボード
     ========================================================= */
  function renderDashboard(root) {
    var co = S.state.company;
    var now = A.monthlySummary(UI.month);
    var prev = A.monthlySummary(S.shiftMonth(UI.month, -1));
    var series = A.summarySeries(UI.month, 6);
    var health = A.dataHealth(UI.month);
    var findings = A.diagnose(UI.month);
    var alerts = findings.filter(function (f) { return f.severity !== 'good'; });
    var top = alerts[0];

    var achieve = co.targetMonthlyRevenue ? now.revenue / co.targetMonthlyRevenue : null;

    root.innerHTML =
      '<div class="view-head view-head-row">' +
        '<div><h1>経営ダッシュボード</h1>' +
        '<p>' + esc(co.ceoName) + '、' + Fmt.month(UI.month) + 'の状況です。指摘は ' +
        '<strong>' + alerts.length + '件</strong>（うち重大 ' +
        findings.filter(function (f) { return f.severity === 'critical'; }).length + '件）。</p></div>' +
        '<div class="btn-row">' +
          '<button type="button" class="btn btn-primary" data-act="hold-meeting">🧑‍⚖️ 役員会議を開催</button>' +
        '</div>' +
      '</div>' +

      (top ? '<div class="callout" style="margin-bottom:16px">' +
        '<strong>今月、最優先で着手すべき一点</strong>' +
        esc(top.title) + ' — ' + esc(top.action) +
        '<div class="small muted" style="margin-top:6px">担当: ' +
        (Org.get(top.ownerId) ? esc(Org.get(top.ownerId).name) + '（' + esc(Org.get(top.ownerId).title) + '）' : '') + '</div>' +
        '</div>' : '') +

      '<div class="grid grid-4" style="margin-bottom:16px">' +
        stat('月商', Fmt.yen(now.revenue), '',
          deltaHtml(now.revenue, prev.revenue, Fmt.yen)) +
        stat('実質時給', now.hourlyRate === null ? '—' : Fmt.yen(now.hourlyRate), '',
          '目標 ' + Fmt.yen(co.targetHourlyRate) + ' / 稼働 ' + Fmt.hours(now.hours)) +
        stat('文字単価', now.charUnitPrice === null ? '—' : now.charUnitPrice.toFixed(2), '円/字',
          '案件 ' + now.jobCount + '件 / ' + Fmt.num(now.chars) + '字') +
        stat('目標達成率', achieve === null ? '—' : Fmt.pct(achieve, 0), '',
          '目標 ' + Fmt.yen(co.targetMonthlyRevenue)) +
      '</div>' +

      '<div class="grid grid-2">' +
        '<div class="card">' +
          '<div class="card-head"><h2>月商の推移</h2><span class="card-sub">直近6ヶ月・目標線つき</span></div>' +
          '<div class="legend">' +
            '<span class="legend-item"><span class="legend-swatch line" style="background:var(--series-1)"></span>月商</span>' +
            '<span class="legend-item"><span class="legend-swatch line" style="background:var(--text-muted)"></span>月商目標</span>' +
          '</div>' +
          '<figure class="chart-figure" id="chartRevenue"></figure>' +
          '<figcaption class="chart-caption">納品済・入金済の案件とその他売上の合計。</figcaption>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-head"><h2>実質時給の推移</h2><span class="card-sub">売上 ÷ 総稼働時間</span></div>' +
          '<figure class="chart-figure" id="chartHourly"></figure>' +
          '<figcaption class="chart-caption">点線は目標時給 ' + Fmt.yen(co.targetHourlyRate) + '。稼働時間が未記録だと過大に出ます。</figcaption>' +
        '</div>' +
      '</div>' +

      '<div class="grid grid-2" style="margin-top:16px">' +
        '<div class="card">' +
          '<div class="card-head"><h2>取引先別の売上構成</h2><span class="card-sub">直近3ヶ月</span></div>' +
          '<figure class="chart-figure" id="chartClients"></figure>' +
          '<figcaption class="chart-caption">1社への集中は、単価交渉力の弱さに直結します。</figcaption>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-head"><h2>データ健全性スコア</h2>' + severityBadge(health.level === 'good' ? 'good' : health.level === 'warn' ? 'warning' : 'critical') + '</div>' +
          '<div class="stat-value">' + health.score + '<span class="unit">/100</span></div>' +
          '<div class="meter ' + health.level + '"><span style="width:' + health.score + '%"></span></div>' +
          '<p class="small muted" style="margin-top:10px">' + esc(health.verdict) + '</p>' +
          (health.issues.length
            ? '<ul style="margin-top:10px;padding-left:18px;font-size:12.5px;color:var(--text-secondary)">' +
              health.issues.slice(0, 4).map(function (i) { return '<li>' + esc(i.label) + '</li>'; }).join('') + '</ul>'
            : '<p class="small" style="margin-top:10px">記録の欠損はありません。</p>') +
          '<div class="btn-row" style="margin-top:12px"><button type="button" class="btn btn-sm" data-act="goto" data-view="diagnosis">詳しく見る</button></div>' +
        '</div>' +
      '</div>' +

      '<div class="card" style="margin-top:16px">' +
        '<div class="card-head"><h2>役員からの指摘（上位3件）</h2>' +
          '<button type="button" class="btn btn-sm" data-act="goto" data-view="diagnosis">すべて見る</button></div>' +
        (alerts.length ? alerts.slice(0, 3).map(findingHtml).join('')
          : '<p class="empty-state">指摘はありません。</p>') +
      '</div>';

    C.lineChart($('#chartRevenue', root), {
      data: series.map(function (s) {
        return {
          label: Fmt.monthShort(s.month), fullLabel: Fmt.month(s.month), value: s.revenue,
          note: '案件 ' + s.jobCount + '件 / 稼働 ' + Fmt.hours(s.hours)
        };
      }),
      valueFmt: Fmt.yen, seriesName: '月商',
      referenceValue: co.targetMonthlyRevenue, referenceLabel: '目標',
      ariaLabel: '月商の推移'
    });

    C.columnChart($('#chartHourly', root), {
      data: series.map(function (s) {
        return {
          label: Fmt.monthShort(s.month), fullLabel: Fmt.month(s.month),
          value: s.hourlyRate || 0,
          note: '売上 ' + Fmt.yen(s.revenue) + ' / 稼働 ' + Fmt.hours(s.hours)
        };
      }),
      valueFmt: Fmt.yen, seriesName: '実質時給',
      axisFmt: function (v) { return C.compactYen(v); },
      referenceValue: co.targetHourlyRate, referenceLabel: '目標時給',
      ariaLabel: '実質時給の推移'
    });

    var clients = A.clientBreakdown(S.monthRange(UI.month, 3));
    C.barChart($('#chartClients', root), {
      data: clients.map(function (c) {
        return {
          label: c.client, value: c.revenue,
          note: c.jobs + '件 / 構成比 ' + Fmt.pct(c.share, 0) +
            (c.unitPrice ? ' / ' + c.unitPrice.toFixed(2) + '円字' : '')
        };
      }),
      valueFmt: Fmt.yen, seriesName: '売上', ariaLabel: '取引先別売上'
    });
  }

  function findingHtml(f) {
    var owner = Org.get(f.ownerId);
    return '<div class="finding sev-' + f.severity + '">' +
      '<div class="finding-head">' +
        '<div><div class="finding-title">' + esc(f.title) + '</div>' +
        '<div class="finding-meta">' + esc(Org.CATEGORY_LABEL[f.category] || f.category) +
        (owner ? ' ／ 担当: ' + esc(owner.name) + '（' + esc(owner.title) + '）' : '') + '</div></div>' +
        severityBadge(f.severity) +
      '</div>' +
      '<div class="finding-body">' +
        '<div class="evidence">' + esc(f.evidence) + '</div>' +
        '<dl style="display:grid;gap:6px">' +
          '<dt>原因の見立て</dt><dd>' + esc(f.cause) + '</dd>' +
          '<dt>打ち手</dt><dd><strong>' + esc(f.action) + '</strong></dd>' +
        '</dl>' +
      '</div></div>';
  }

  /* =========================================================
     組織図
     ========================================================= */
  function renderOrg(root) {
    var co = S.state.company;
    var findings = A.diagnose(UI.month);

    function memberCard(m) {
      var mine = findings.filter(function (f) { return f.ownerId === m.id; });
      var worst = mine.filter(function (f) { return f.severity !== 'good'; })[0];
      return '<button type="button" class="member-card" data-act="member" data-id="' + m.id + '">' +
        '<span class="avatar" aria-hidden="true">' + m.avatar + '</span>' +
        '<span style="min-width:0">' +
          '<span class="member-name">' + esc(m.name) + '</span>' +
          '<span class="member-title" style="display:block">' + esc(m.title) + '</span>' +
          '<span class="member-line">' + esc(m.specialty) + '</span>' +
          (worst ? '<span class="member-line">' + severityBadge(worst.severity) +
            ' <span>' + esc(worst.title) + '</span></span>'
            : '<span class="member-line muted">当月の指摘なし</span>') +
        '</span></button>';
    }

    var html = '<div class="view-head"><h1>組織図・役員名鑑</h1>' +
      '<p>あなたの副業を、ひとりの作業ではなく組織の事業として運営します。各メンバーは担当領域の数字にだけ責任を持ち、経営診断で自分の領域に問題が出たときに発言します。名前をクリックすると詳細と当月の見解を確認できます。</p></div>';

    html += '<div class="org-level"><div class="org-level-label">代表取締役社長</div>' +
      '<div class="grid grid-3" style="max-width:440px"><div class="member-card is-ceo">' +
        '<span class="avatar" aria-hidden="true">👑</span>' +
        '<span><span class="member-name">' + esc(co.ceoName) + '</span>' +
        '<span class="member-title" style="display:block">代表取締役社長</span>' +
        '<span class="member-line">最終意思決定者。役員会議の決議を受け取り、実行するかどうかを決めます。</span></span>' +
      '</div></div></div>';

    Org.LAYERS.filter(function (l) { return l.key !== 'ceo'; }).forEach(function (l) {
      var members = Org.byLayer(l.key);
      if (!members.length) return;
      html += '<div class="org-level">' +
        '<div class="org-level-label">' + esc(l.label) + ' — ' + esc(l.note) + '</div>' +
        '<div class="grid grid-3">' + members.map(memberCard).join('') + '</div></div>';
    });

    root.innerHTML = html;
  }

  function showMember(id) {
    var m = Org.get(id);
    if (!m) return;
    var findings = A.diagnose(UI.month).filter(function (f) { return f.ownerId === id; });
    var body =
      '<div style="display:flex;gap:14px;align-items:flex-start;margin-bottom:14px">' +
        '<span class="avatar" style="width:56px;height:56px;font-size:26px" aria-hidden="true">' + m.avatar + '</span>' +
        '<div><div style="font-weight:700;font-size:16px">' + esc(m.name) + '<span class="muted small" style="margin-left:8px">' + esc(m.reading) + '</span></div>' +
        '<div class="member-title">' + esc(m.title) + ' ／ ' + esc(m.dept) + '</div></div>' +
      '</div>' +
      '<dl class="finding-body" style="margin-bottom:16px">' +
        '<dt>ミッション</dt><dd>' + esc(m.mandate) + '</dd>' +
        '<dt>見ている指標</dt><dd>' + m.kpis.map(esc).join(' ／ ') + '</dd>' +
        '<dt>報告のスタイル</dt><dd>' + esc(m.style) + '</dd>' +
      '</dl>' +
      '<h3 style="font-size:14px;margin-bottom:8px">' + Fmt.month(UI.month) + ' の見解</h3>' +
      (findings.length
        ? findings.map(function (f) {
            return '<div class="speech"><span class="avatar" aria-hidden="true">' + m.avatar + '</span>' +
              '<div class="speech-body"><div class="speech-text">' +
              esc(pickOpener(m, 0) + '\n■ ' + f.title + '\n　根拠: ' + f.evidence + '\n　所見: ' + f.cause + '\n　提案: ' + f.action) +
              '</div></div></div>';
          }).join('')
        : '<p class="muted small">担当領域に指摘はありません。' + esc(m.name) + ' は今月、静観の構えです。</p>');
    openModal(m.name + ' ｜ ' + m.title, body);
  }

  function pickOpener(m, i) { return m.openers[i % m.openers.length]; }

  /* =========================================================
     ライティング事業部
     ========================================================= */
  function renderWriting(root) {
    var month = UI.month;
    var jobs = A.allJobs(month).slice().sort(function (a, b) {
      return (a.dueDate || '').localeCompare(b.dueDate || '');
    });
    var now = A.monthlySummary(month);
    var prev = A.monthlySummary(S.shiftMonth(month, -1));
    var months3 = S.monthRange(month, 3);
    var clients = A.clientBreakdown(months3);
    var channels = A.channelBreakdown(months3);
    var gm = Org.get('gm_writing');

    root.innerHTML =
      '<div class="view-head view-head-row">' +
        '<div><h1>ライティング事業部</h1>' +
        '<p>事業部長: ' + esc(gm.name) + '（' + esc(gm.title) + '）。' + esc(gm.mandate) + '</p></div>' +
        '<div class="btn-row"><button type="button" class="btn btn-primary" data-act="job-new">＋ 案件を追加</button></div>' +
      '</div>' +

      '<div class="grid grid-4" style="margin-bottom:16px">' +
        stat('計上売上', Fmt.yen(now.writingRevenue), '', deltaHtml(now.writingRevenue, prev.writingRevenue, Fmt.yen)) +
        stat('計上件数', String(now.jobCount), '件', '進行中・見込み ' + now.pipelineCount + '件（' + Fmt.yen(now.pipelineValue) + '）') +
        stat('文字単価', now.charUnitPrice === null ? '—' : now.charUnitPrice.toFixed(2), '円/字',
          '平均案件単価 ' + Fmt.yen(now.avgJobFee || 0)) +
        stat('執筆時給', now.writingHourlyRate === null ? '—' : Fmt.yen(now.writingHourlyRate), '',
          now.charsPerHour ? Fmt.num(now.charsPerHour) + '字/時' : '作業時間の記録が必要です') +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><h2>' + Fmt.month(month) + ' の案件</h2>' +
          '<span class="card-sub">' + jobs.length + '件（画面上部の対象月で切り替え）</span></div>' +
        (jobs.length ? jobTable(jobs) : '<p class="empty-state">この月の案件はまだ登録されていません。<br>「＋ 案件を追加」から登録してください。</p>') +
      '</div>' +

      '<div class="grid grid-2" style="margin-top:16px">' +
        '<div class="card">' +
          '<div class="card-head"><h2>取引先別</h2><span class="card-sub">直近3ヶ月の売上</span></div>' +
          '<figure class="chart-figure" id="chartWClients"></figure>' +
          (clients.length ? '<figcaption class="chart-caption">最大取引先の構成比 ' + Fmt.pct(clients[0].share, 0) +
            '。50%を超えると1社依存としてリスク判定されます。</figcaption>' : '') +
        '</div>' +
        '<div class="card">' +
          '<div class="card-head"><h2>受注経路別</h2><span class="card-sub">直近3ヶ月の売上と文字単価</span></div>' +
          '<figure class="chart-figure" id="chartWChannels"></figure>' +
          '<figcaption class="chart-caption">経路ごとに単価は大きく変わります。単価の高い経路に時間を寄せるのが基本方針です。</figcaption>' +
        '</div>' +
      '</div>' +

      (clients.length ? '<div class="card" style="margin-top:16px">' +
        '<div class="card-head"><h2>取引先の仕分け</h2><span class="card-sub">直近3ヶ月・単価順の評価</span></div>' +
        clientTable(clients) + '</div>' : '');

    C.barChart($('#chartWClients', root), {
      data: clients.map(function (c) {
        return { label: c.client, value: c.revenue, note: c.jobs + '件 / ' + (c.unitPrice ? c.unitPrice.toFixed(2) + '円字' : '単価不明') };
      }),
      valueFmt: Fmt.yen, seriesName: '売上', ariaLabel: '取引先別売上'
    });

    C.barChart($('#chartWChannels', root), {
      data: channels.map(function (c) {
        return {
          label: c.label, value: c.revenue,
          color: 'var(--series-2)',
          note: c.jobs + '件 / ' + (c.unitPrice ? c.unitPrice.toFixed(2) + '円字' : '単価不明')
        };
      }),
      valueFmt: Fmt.yen, seriesName: '売上', ariaLabel: '受注経路別売上'
    });
  }

  function jobTable(jobs) {
    return '<div class="table-wrap"><table>' +
      '<thead><tr><th>タイトル</th><th>クライアント</th><th>経路</th>' +
      '<th class="num">文字数</th><th class="num">報酬</th><th class="num">単価</th>' +
      '<th class="num">作業時間</th><th class="num">時給</th><th>納期</th><th>状態</th><th></th></tr></thead><tbody>' +
      jobs.map(function (j) {
        var up = j.chars ? j.fee / j.chars : null;
        var hr = j.hours ? j.fee / j.hours : null;
        var late = j.dueDate && j.deliveredDate && j.deliveredDate > j.dueDate;
        return '<tr>' +
          '<td>' + esc(j.title || '(無題)') + '</td>' +
          '<td>' + esc(j.client || '—') + '</td>' +
          '<td>' + esc(A.CHANNEL_LABEL[j.channel] || '<span class="muted">未記入</span>') + '</td>' +
          '<td class="num">' + (j.chars ? Fmt.num(j.chars) : '<span class="muted">未記入</span>') + '</td>' +
          '<td class="num">' + Fmt.yen(j.fee) + '</td>' +
          '<td class="num">' + (up ? up.toFixed(2) : '—') + '</td>' +
          '<td class="num">' + (j.hours ? Fmt.hours(j.hours) : '<span class="badge badge-warning">未記入</span>') + '</td>' +
          '<td class="num">' + (hr ? Fmt.yen(hr) : '—') + '</td>' +
          '<td>' + esc(j.dueDate || '—') + (late ? ' <span class="badge badge-serious">遅延</span>' : '') + '</td>' +
          '<td>' + esc(STATUS_LABEL[j.status] || j.status) + '</td>' +
          '<td class="num"><button type="button" class="btn btn-ghost btn-sm" data-act="job-edit" data-id="' + j.id + '">編集</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-act="job-del" data-id="' + j.id + '">削除</button></td>' +
          '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  function clientTable(clients) {
    return '<div class="table-wrap"><table>' +
      '<thead><tr><th>クライアント</th><th class="num">売上</th><th class="num">構成比</th>' +
      '<th class="num">件数</th><th class="num">文字単価</th><th class="num">時給</th><th>評価</th></tr></thead><tbody>' +
      clients.map(function (c) {
        var hr = c.hours ? c.revenue / c.hours : null;
        var verdict, cls;
        if (c.unitPrice === null) { verdict = '判定不能（文字数未記入）'; cls = 'warning'; }
        else if (c.unitPrice >= 2.0) { verdict = '主力にすべき'; cls = 'good'; }
        else if (c.unitPrice >= 1.2) { verdict = '継続可・単価交渉の余地'; cls = 'warning'; }
        else { verdict = '入れ替え候補'; cls = 'critical'; }
        return '<tr>' +
          '<td>' + esc(c.client) + '</td>' +
          '<td class="num">' + Fmt.yen(c.revenue) + '</td>' +
          '<td class="num">' + Fmt.pct(c.share, 0) + '</td>' +
          '<td class="num">' + c.jobs + '</td>' +
          '<td class="num">' + (c.unitPrice ? c.unitPrice.toFixed(2) : '—') + '</td>' +
          '<td class="num">' + (hr ? Fmt.yen(hr) : '—') + '</td>' +
          '<td>' + severityBadge(cls) + ' ' + esc(verdict) + '</td>' +
          '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  function jobForm(job) {
    job = job || { month: UI.month, status: 'delivered', channel: 'crowdworks' };
    return '<form id="entryForm" class="stack">' +
      '<div class="form-grid">' +
        field('タイトル', 'title', 'text', job.title, { placeholder: '例: 転職サイト向けSEO記事' }) +
        field('クライアント', 'client', 'text', job.client, { placeholder: '例: 株式会社◯◯' }) +
        selectField('受注経路', 'channel', job.channel || '', CHANNEL_OPTIONS) +
        field('計上月', 'month', 'month', job.month) +
        field('文字数', 'chars', 'number', job.chars, { min: 0, placeholder: '3000' }) +
        field('報酬（税抜・円）', 'fee', 'number', job.fee, { min: 0, placeholder: '3000' }) +
        field('作業時間（時間）', 'hours', 'number', job.hours, { min: 0, step: '0.25', placeholder: '4.5' }) +
        selectField('ステータス', 'status', job.status, STATUS_OPTIONS) +
        field('納期', 'dueDate', 'date', job.dueDate) +
        field('納品日', 'deliveredDate', 'date', job.deliveredDate) +
      '</div>' +
      '<p class="hint">作業時間はリサーチ・執筆・修正の合計です。15分単位のざっくりで構いません。ここが空欄だと時給が計算できず、CFO と COO が判断できなくなります。</p>' +
      '<div class="btn-row"><button type="submit" class="btn btn-primary">保存</button>' +
      '<button type="button" class="btn" data-act="modal-close">キャンセル</button></div>' +
      '</form>';
  }

  /* =========================================================
     SNS 事業部
     ========================================================= */
  function renderSns(root) {
    var month = UI.month;
    var accounts = S.list('snsAccounts');
    var totals = A.snsTotals(month);
    var gm = Org.get('gm_sns');
    var cmo = Org.get('cmo');
    var series = S.monthRange(month, 6);

    var html =
      '<div class="view-head view-head-row">' +
        '<div><h1>SNS事業部</h1>' +
        '<p>事業部長: ' + esc(gm.name) + '／ 統括: ' + esc(cmo.name) + '（CMO）。' + esc(cmo.mandate) + '</p></div>' +
        '<div class="btn-row">' +
          '<button type="button" class="btn" data-act="acc-new">＋ アカウント登録</button>' +
          '<button type="button" class="btn btn-primary" data-act="metric-new">＋ 月次実績を記録</button>' +
        '</div>' +
      '</div>';

    if (!accounts.length) {
      html += '<div class="card"><p class="empty-state">SNSアカウントが未登録です。<br>まず運用しているアカウントを登録してください。</p></div>';
      root.innerHTML = html;
      return;
    }

    if (totals) {
      html += '<div class="grid grid-4" style="margin-bottom:16px">' +
        stat('インプレッション', Fmt.num(totals.impressions), '', '投稿 ' + totals.posts + '本 / ' + Fmt.num(totals.impressionsPerPost) + 'imp per 本') +
        stat('エンゲージメント率', Fmt.pct(totals.engagementRate, 2), '', '反応 ' + Fmt.num(totals.engagements)) +
        stat('プロフィールクリック率', Fmt.pct(totals.profileClickRate, 2), '', Fmt.num(totals.profileClicks) + ' クリック') +
        stat('SNS経由の受注', String(totals.conversions), '件', 'SNS稼働 ' + Fmt.hours(totals.hours)) +
        '</div>';

      html += '<div class="card">' +
        '<div class="card-head"><h2>' + Fmt.month(month) + ' の受注ファネル</h2>' +
        '<span class="card-sub">全アカウント合計</span></div>' +
        '<figure class="chart-figure" id="chartFunnel"></figure>' +
        '<figcaption class="chart-caption">SNSの評価軸はフォロワー数ではなく、この移行率です。どの段で落ちているかが打ち手を決めます。</figcaption>' +
        '</div>';
    } else {
      html += '<div class="card"><p class="empty-state">' + Fmt.month(month) +
        ' の実績が未入力です。<br>「＋ 月次実績を記録」から入力してください。</p></div>';
    }

    html += '<div class="card" style="margin-top:16px">' +
      '<div class="card-head"><h2>アカウント別の状況</h2><span class="card-sub">' + Fmt.month(month) + '</span></div>' +
      '<div class="table-wrap"><table><thead><tr>' +
      '<th>アカウント</th><th>役割</th><th class="num">フォロワー</th><th class="num">投稿</th>' +
      '<th class="num">インプレッション</th><th class="num">反応率</th><th class="num">プロフCTR</th>' +
      '<th class="num">受注</th><th class="num">稼働</th><th></th></tr></thead><tbody>' +
      accounts.map(function (a) {
        var f = A.snsFunnel(A.snsMonth(a.id, month));
        var pv = A.snsFunnel(A.snsMonth(a.id, S.shiftMonth(month, -1)));
        var growth = (f && pv) ? f.followers - pv.followers : null;
        return '<tr>' +
          '<td><strong>' + esc(a.platform) + '</strong><br><span class="muted small">' + esc(a.handle) + '</span></td>' +
          '<td class="small">' + esc(a.purpose || '—') + '</td>' +
          '<td class="num">' + (f ? Fmt.num(f.followers) + (growth !== null ? '<br><span class="delta ' + (growth > 0 ? 'up' : growth < 0 ? 'down' : 'flat') + '">' + (growth >= 0 ? '+' : '') + growth + '</span>' : '') : '—') + '</td>' +
          '<td class="num">' + (f ? f.posts : '—') + '</td>' +
          '<td class="num">' + (f ? Fmt.num(f.impressions) : '—') + '</td>' +
          '<td class="num">' + (f ? Fmt.pct(f.engagementRate, 2) : '—') + '</td>' +
          '<td class="num">' + (f ? Fmt.pct(f.profileClickRate, 2) : '—') + '</td>' +
          '<td class="num">' + (f ? f.conversions : '—') + '</td>' +
          '<td class="num">' + (f ? Fmt.hours(f.hours) : '—') + '</td>' +
          '<td class="num">' +
            '<button type="button" class="btn btn-ghost btn-sm" data-act="metric-new" data-id="' + a.id + '">実績入力</button>' +
            '<button type="button" class="btn btn-ghost btn-sm" data-act="acc-edit" data-id="' + a.id + '">編集</button>' +
          '</td></tr>';
      }).join('') + '</tbody></table></div></div>';

    html += '<div class="grid grid-2" style="margin-top:16px">' +
      '<div class="card"><div class="card-head"><h2>インプレッションの推移</h2><span class="card-sub">全アカウント合計・6ヶ月</span></div>' +
      '<figure class="chart-figure" id="chartImp"></figure>' +
      '<figcaption class="chart-caption">表示数が伸びていても受注が0なら、原因は露出ではなく導線側にあります。</figcaption></div>' +
      '<div class="card"><div class="card-head"><h2>プロフィールクリックの推移</h2><span class="card-sub">興味 → 人物への関心</span></div>' +
      '<figure class="chart-figure" id="chartClicks"></figure>' +
      '<figcaption class="chart-caption">ここが伸びない限り、投稿を増やしても受注は増えません。</figcaption></div>' +
      '</div>';

    root.innerHTML = html;

    if (totals) {
      C.funnelChart($('#chartFunnel', root), [
        { label: 'インプレッション', value: totals.impressions, note: '投稿 ' + totals.posts + '本' },
        { label: '反応（いいね等）', value: totals.engagements },
        { label: 'プロフィール閲覧', value: totals.profileClicks },
        { label: '問い合わせ・受注', value: totals.conversions, unit: '件' }
      ]);
    }

    var impSeries = series.map(function (m) {
      var t = A.snsTotals(m);
      return {
        label: Fmt.monthShort(m), fullLabel: Fmt.month(m),
        value: t ? t.impressions : 0,
        note: t ? '投稿 ' + t.posts + '本 / 反応率 ' + Fmt.pct(t.engagementRate, 2) : '記録なし'
      };
    });
    C.lineChart($('#chartImp', root), {
      data: impSeries, valueFmt: function (v) { return Fmt.num(v); },
      seriesName: 'インプレッション', ariaLabel: 'インプレッション推移'
    });

    var clickSeries = series.map(function (m) {
      var t = A.snsTotals(m);
      return {
        label: Fmt.monthShort(m), fullLabel: Fmt.month(m),
        value: t ? t.profileClicks : 0,
        note: t ? 'CTR ' + Fmt.pct(t.profileClickRate, 2) + ' / 受注 ' + t.conversions + '件' : '記録なし'
      };
    });
    C.lineChart($('#chartClicks', root), {
      data: clickSeries, valueFmt: function (v) { return Fmt.num(v); },
      seriesName: 'プロフィールクリック', color: 'var(--series-3)', ariaLabel: 'プロフィールクリック推移'
    });
  }

  function accountForm(acc) {
    acc = acc || {};
    return '<form id="entryForm" class="stack">' +
      '<div class="form-grid">' +
        field('プラットフォーム', 'platform', 'text', acc.platform, { placeholder: 'X (Twitter) / Instagram / TikTok など', required: true }) +
        field('アカウント名', 'handle', 'text', acc.handle, { placeholder: '@your_account' }) +
        field('このアカウントの役割', 'purpose', 'text', acc.purpose, { placeholder: '例: 実績発信・直請けの入口' }) +
        field('達成したいこと', 'goal', 'text', acc.goal, { placeholder: '例: 月1件の問い合わせ' }) +
      '</div>' +
      '<p class="hint">役割が「なんとなく発信」のままだと、CMO は成果を評価できません。受注の入口なのか、実績の置き場なのかを決めてください。</p>' +
      '<div class="btn-row"><button type="submit" class="btn btn-primary">保存</button>' +
      (acc.id ? '<button type="button" class="btn btn-danger" data-act="acc-del" data-id="' + acc.id + '">削除</button>' : '') +
      '<button type="button" class="btn" data-act="modal-close">キャンセル</button></div></form>';
  }

  function metricForm(accountId, month) {
    var accounts = S.list('snsAccounts');
    var rec = A.snsMonth(accountId || (accounts[0] && accounts[0].id), month) || {};
    return '<form id="entryForm" class="stack">' +
      '<div class="form-grid">' +
        selectField('アカウント', 'accountId', accountId || (accounts[0] && accounts[0].id),
          accounts.map(function (a) { return { value: a.id, label: a.platform + ' ' + a.handle }; })) +
        field('対象月', 'month', 'month', month) +
        field('フォロワー数（月末）', 'followers', 'number', rec.followers, { min: 0 }) +
        field('投稿数', 'posts', 'number', rec.posts, { min: 0 }) +
        field('インプレッション', 'impressions', 'number', rec.impressions, { min: 0 }) +
        field('反応数（いいね・保存等）', 'engagements', 'number', rec.engagements, { min: 0 }) +
        field('プロフィールクリック', 'profileClicks', 'number', rec.profileClicks, { min: 0 }) +
        field('問い合わせ・受注件数', 'conversions', 'number', rec.conversions, { min: 0 }) +
        field('SNSに使った時間', 'hours', 'number', rec.hours, { min: 0, step: '0.5' }) +
      '</div>' +
      '<p class="hint">各SNSのアナリティクス画面から月末にまとめて転記してください。3分で終わります。同じアカウント・同じ月に入力すると上書きされます。</p>' +
      '<div class="btn-row"><button type="submit" class="btn btn-primary">保存</button>' +
      '<button type="button" class="btn" data-act="modal-close">キャンセル</button></div></form>';
  }

  /* =========================================================
     経営診断
     ========================================================= */
  function renderDiagnosis(root) {
    var findings = A.diagnose(UI.month);
    var health = A.dataHealth(UI.month);
    var cdo = Org.get('cdo');
    var alerts = findings.filter(function (f) { return f.severity !== 'good'; });
    var goods = findings.filter(function (f) { return f.severity === 'good'; });

    var impactful = findings.filter(function (f) { return f.impact && f.impact > 0; })
      .sort(function (a, b) { return b.impact - a.impact; }).slice(0, 3);

    root.innerHTML =
      '<div class="view-head view-head-row">' +
        '<div><h1>経営診断</h1><p>' + Fmt.month(UI.month) +
        ' の数字を、11の観点で機械的に点検した結果です。順番は「重大 → 要対応 → 注意 → 良好」。上から順に潰してください。</p></div>' +
        '<div class="btn-row"><button type="button" class="btn btn-primary" data-act="hold-meeting">この診断で役員会議を開く</button></div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><h2>なぜ「売上が分からない」のか — データ健全性の点検</h2>' +
        severityBadge(health.level === 'good' ? 'good' : health.level === 'warn' ? 'warning' : 'critical') + '</div>' +
        '<div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap;margin-bottom:12px">' +
          '<div><div class="stat-value">' + health.score + '<span class="unit">/100</span></div>' +
          '<div class="meter ' + health.level + '" style="width:220px"><span style="width:' + health.score + '%"></span></div></div>' +
          '<p style="flex:1;min-width:260px;font-size:13.5px;color:var(--text-secondary)">' +
          esc(cdo.name) + '（CDO）: ' + esc(health.verdict) +
          ' 売上が分からない原因の多くは、事業ではなく記録側にあります。以下を埋めるだけで、来月から前月比の議論ができます。</p>' +
        '</div>' +
        (health.issues.length
          ? '<div class="table-wrap"><table><thead><tr><th>未整備の項目</th><th>何が判断できなくなるか</th><th>対応方法</th><th class="num">影響度</th></tr></thead><tbody>' +
            health.issues.map(function (i) {
              return '<tr><td><strong>' + esc(i.label) + '</strong></td><td class="small">' + esc(i.detail) +
                '</td><td class="small">' + esc(i.fix) + '</td><td class="num">−' + i.points + '</td></tr>';
            }).join('') + '</tbody></table></div>'
          : '<p class="small">記録の欠損はありません。数字を根拠に判断できる状態です。</p>') +
      '</div>' +

      (impactful.length ? '<div class="card" style="margin-top:16px">' +
        '<div class="card-head"><h2>金額インパクトの大きい打ち手</h2><span class="card-sub">CFO 試算 ・ 月あたり</span></div>' +
        '<figure class="chart-figure" id="chartImpact"></figure>' +
        '<figcaption class="chart-caption">現在の実績値をもとにした概算です。前提が変われば金額も変わります。</figcaption>' +
        '</div>' : '') +

      '<div class="card" style="margin-top:16px">' +
        '<div class="card-head"><h2>対応が必要な指摘（' + alerts.length + '件）</h2></div>' +
        (alerts.length ? alerts.map(findingHtml).join('') : '<p class="empty-state">対応が必要な指摘はありません。</p>') +
      '</div>' +

      (goods.length ? '<div class="card" style="margin-top:16px">' +
        '<div class="card-head"><h2>維持すべき点（' + goods.length + '件）</h2>' +
        '<span class="card-sub">変えないことが打ち手になる項目</span></div>' +
        goods.map(findingHtml).join('') + '</div>' : '');

    if (impactful.length) {
      C.barChart($('#chartImpact', root), {
        data: impactful.map(function (f) {
          return { label: Org.CATEGORY_LABEL[f.category] || f.category, value: Math.round(f.impact), note: f.title };
        }),
        valueFmt: Fmt.yen, seriesName: '推定インパクト', labelWidth: 130, ariaLabel: '打ち手の金額インパクト'
      });
    }
  }

  /* =========================================================
     役員会議
     ========================================================= */
  function renderBoardroom(root) {
    var minutes = S.list('minutes').slice().sort(function (a, b) {
      return b.createdAt.localeCompare(a.createdAt);
    });
    var target = minutes.find(function (m) { return m.id === UI.openMinutesId; }) || minutes[0];

    var html =
      '<div class="view-head view-head-row">' +
        '<div><h1>役員会議</h1><p>対象月の数字をもとに、各役員が担当領域について発言します。議事録は保存され、決議はアクションプランに引き継げます。</p></div>' +
        '<div class="btn-row">' +
          '<button type="button" class="btn btn-primary" data-act="hold-meeting">' + Fmt.month(UI.month) + ' の会議を開催</button>' +
        '</div>' +
      '</div>';

    if (!minutes.length) {
      html += '<div class="card"><p class="empty-state">まだ議事録がありません。<br>「会議を開催」を押すと、当月の数字をもとに役員が議論します。</p></div>';
      root.innerHTML = html;
      return;
    }

    if (minutes.length > 1) {
      html += '<div class="tabs">' + minutes.slice(0, 8).map(function (m) {
        return '<button type="button" class="tab' + (m.id === target.id ? ' is-active' : '') +
          '" data-act="open-minutes" data-id="' + m.id + '">' + esc(Fmt.month(m.month)) +
          ' <span class="muted">' + esc(m.createdAt.slice(5, 10)) + '</span></button>';
      }).join('') + '</div>';
    }

    var s = target.snapshot;
    html += '<div class="card">' +
      '<div class="card-head"><h2>' + esc(target.headline) + '</h2>' +
        '<span class="card-sub">開催 ' + esc(target.createdAt.slice(0, 16).replace('T', ' ')) + '</span></div>' +
      '<div class="grid grid-4" style="margin-bottom:6px">' +
        stat('売上', Fmt.yen(s.revenue), '', '目標 ' + Fmt.yen(s.target)) +
        stat('実質時給', s.hourlyRate === null ? '—' : Fmt.yen(s.hourlyRate), '', '稼働 ' + Fmt.hours(s.hours)) +
        stat('データ健全性', String(s.healthScore), '/100', '') +
        stat('重大な指摘', String(s.criticalCount), '件', '要対応 ' + s.seriousCount + '件') +
      '</div></div>';

    html += '<div class="card" style="margin-top:16px">' +
      '<div class="card-head"><h2>議事</h2>' +
      '<button type="button" class="btn btn-sm" data-act="print">印刷 / PDF保存</button></div>';

    target.agenda.forEach(function (a) {
      html += '<div class="agenda">第' + a.no + '号議案　' + esc(a.title) + '</div>' +
        '<p class="small muted" style="margin-bottom:6px">' + esc(a.intro) + '</p>';
      a.speeches.forEach(function (sp) {
        var m = Org.get(sp.memberId);
        if (!m) return;
        html += '<div class="speech">' +
          '<span class="avatar" aria-hidden="true">' + m.avatar + '</span>' +
          '<div class="speech-body">' +
            '<div class="speech-who"><strong>' + esc(m.name) + '</strong><span>' + esc(m.title) + '</span></div>' +
            '<div class="speech-text">' + esc(sp.text) + '</div>' +
          '</div></div>';
      });
    });
    html += '</div>';

    if (target.decisions.length) {
      html += '<div class="card" style="margin-top:16px">' +
        '<div class="card-head"><h2>決議事項</h2>' +
        '<button type="button" class="btn btn-sm btn-primary" data-act="decisions-to-tasks" data-id="' + target.id + '">アクションプランに登録</button></div>' +
        '<ul class="decision-list">' +
        target.decisions.map(function (d) {
          return '<li><span class="decision-no">' + d.no + '</span>' +
            '<span><strong>' + esc(d.title) + '</strong><br>' + esc(d.text) +
            '<br><span class="small muted">担当: ' + esc(d.ownerName) + ' ／ 期限: ' + esc(d.due) + '</span></span></li>';
        }).join('') + '</ul></div>';
    }

    html += '<div class="card" style="margin-top:16px">' +
      '<div class="card-head"><h2>社長への総括</h2>' +
      '<span class="card-sub">' + esc(Org.get('cso').name) + '（CSO）より</span></div>' +
      '<div class="speech"><span class="avatar" aria-hidden="true">' + Org.get('cso').avatar + '</span>' +
      '<div class="speech-body"><div class="speech-text">' + esc(target.ceoBrief) + '</div></div></div>' +
      '<div class="btn-row" style="margin-top:12px">' +
      '<button type="button" class="btn btn-danger btn-sm" data-act="minutes-del" data-id="' + target.id + '">この議事録を削除</button></div>' +
      '</div>';

    root.innerHTML = html;
  }

  /* =========================================================
     アクションプラン
     ========================================================= */
  function renderActions(root) {
    var tasks = S.list('tasks').slice().sort(function (a, b) {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      var pr = { high: 0, mid: 1, low: 2 };
      return (pr[a.priority] || 1) - (pr[b.priority] || 1);
    });
    var open = tasks.filter(function (t) { return t.status === 'open'; });
    var done = tasks.filter(function (t) { return t.status !== 'open'; });

    function taskHtml(t) {
      var m = Org.get(t.assigneeId);
      return '<div class="task' + (t.status === 'done' ? ' done' : '') + '">' +
        '<input type="checkbox" data-act="task-toggle" data-id="' + t.id + '"' + (t.status === 'done' ? ' checked' : '') +
        ' aria-label="完了にする">' +
        '<div class="task-main">' +
          '<div class="task-title">' + esc(t.title) + '</div>' +
          '<div class="task-meta">' +
            (t.context ? '<span>' + esc(t.context) + '</span>' : '') +
            (m ? '<span>' + m.avatar + ' ' + esc(m.name) + '</span>' : '') +
            (t.due ? '<span>期限 ' + esc(t.due) + '</span>' : '') +
            (t.priority === 'high' ? '<span class="badge badge-critical">最優先</span>' : '') +
            (t.source ? '<span class="muted">' + esc(t.source) + '</span>' : '') +
          '</div>' +
        '</div>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="task-del" data-id="' + t.id + '">削除</button>' +
        '</div>';
    }

    root.innerHTML =
      '<div class="view-head view-head-row">' +
        '<div><h1>アクションプラン</h1><p>役員会議の決議と、自分で決めたタスクの実行管理。同時に複数を変えると原因が特定できなくなるため、最優先は常に1件に絞ってください。</p></div>' +
        '<div class="btn-row"><button type="button" class="btn btn-primary" data-act="task-new">＋ タスクを追加</button></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-head"><h2>進行中（' + open.length + '）</h2></div>' +
        (open.length ? open.map(taskHtml).join('') :
          '<p class="empty-state">タスクがありません。<br>役員会議を開催し、決議をここに登録してください。</p>') +
      '</div>' +
      (done.length ? '<div class="card" style="margin-top:16px">' +
        '<div class="card-head"><h2>完了（' + done.length + '）</h2>' +
        '<button type="button" class="btn btn-sm" data-act="tasks-clear-done">完了分を消去</button></div>' +
        done.map(taskHtml).join('') + '</div>' : '');
  }

  function taskForm(task) {
    task = task || { status: 'open', priority: 'mid', due: UI.month + '-28' };
    return '<form id="entryForm" class="stack">' +
      '<label class="field"><span>やること</span>' +
      '<textarea name="title" placeholder="例: 株式会社◯◯に文字単価1.5円への改定を打診する">' + esc(task.title || '') + '</textarea></label>' +
      '<div class="form-grid">' +
        selectField('担当役員', 'assigneeId', task.assigneeId,
          Org.MEMBERS.map(function (m) { return { value: m.id, label: m.name + '（' + m.title + '）' }; })) +
        selectField('優先度', 'priority', task.priority, [
          { value: 'high', label: '最優先' }, { value: 'mid', label: '通常' }, { value: 'low', label: '余裕があれば' }
        ]) +
        field('期限', 'due', 'date', task.due) +
      '</div>' +
      '<div class="btn-row"><button type="submit" class="btn btn-primary">保存</button>' +
      '<button type="button" class="btn" data-act="modal-close">キャンセル</button></div></form>';
  }

  /* =========================================================
     設定・データ
     ========================================================= */
  function renderSettings(root) {
    var co = S.state.company;
    var months = S.monthRange(UI.month, 6);
    var costs = S.list('costs').filter(function (c) { return months.indexOf(c.month) >= 0; });
    var others = S.list('otherRevenue').filter(function (o) { return months.indexOf(o.month) >= 0; });

    root.innerHTML =
      '<div class="view-head"><h1>設定・データ</h1>' +
      '<p>会社の目標値と、売上以外のデータを管理します。データはこのブラウザの localStorage にのみ保存され、外部には送信されません。端末を変えるときは書き出し / 読み込みを使ってください。</p></div>' +

      '<div class="card"><div class="card-head"><h2>会社設定</h2></div>' +
        '<form id="companyForm" class="stack">' +
        '<div class="form-grid">' +
          field('会社名（表示名）', 'name', 'text', co.name) +
          field('社長の呼び名', 'ceoName', 'text', co.ceoName) +
          field('月商目標（円）', 'targetMonthlyRevenue', 'number', co.targetMonthlyRevenue, { min: 0 }) +
          field('目標時給（円）', 'targetHourlyRate', 'number', co.targetHourlyRate, { min: 0 }) +
          field('月に使える時間（h）', 'availableHoursPerMonth', 'number', co.availableHoursPerMonth, { min: 0 }) +
        '</div>' +
        '<p class="hint">「月に使える時間」は、本業や生活を踏まえて無理なく副業に充てられる上限です。ここを超えた稼働は COO と秘書室長が警告します。</p>' +
        '<div class="btn-row"><button type="submit" class="btn btn-primary">保存</button></div>' +
        '</form></div>' +

      '<div class="grid grid-2" style="margin-top:16px">' +
        '<div class="card"><div class="card-head"><h2>経費</h2>' +
          '<button type="button" class="btn btn-sm" data-act="cost-new">＋ 追加</button></div>' +
          (costs.length ? '<div class="table-wrap"><table><thead><tr><th>月</th><th>内容</th><th class="num">金額</th><th></th></tr></thead><tbody>' +
            costs.map(function (c) {
              return '<tr><td>' + esc(Fmt.month(c.month)) + '</td><td>' + esc(c.label) + '</td>' +
                '<td class="num">' + Fmt.yen(c.amount) + '</td>' +
                '<td class="num"><button type="button" class="btn btn-ghost btn-sm" data-act="cost-del" data-id="' + c.id + '">削除</button></td></tr>';
            }).join('') + '</tbody></table></div>'
            : '<p class="empty-state">経費が未登録です。利益が計算できません。</p>') +
        '</div>' +
        '<div class="card"><div class="card-head"><h2>ライティング以外の売上</h2>' +
          '<button type="button" class="btn btn-sm" data-act="other-new">＋ 追加</button></div>' +
          (others.length ? '<div class="table-wrap"><table><thead><tr><th>月</th><th>内容</th><th class="num">金額</th><th class="num">時間</th><th></th></tr></thead><tbody>' +
            others.map(function (o) {
              return '<tr><td>' + esc(Fmt.month(o.month)) + '</td><td>' + esc(o.label || o.source) + '</td>' +
                '<td class="num">' + Fmt.yen(o.amount) + '</td><td class="num">' + Fmt.hours(o.hours) + '</td>' +
                '<td class="num"><button type="button" class="btn btn-ghost btn-sm" data-act="other-del" data-id="' + o.id + '">削除</button></td></tr>';
            }).join('') + '</tbody></table></div>'
            : '<p class="empty-state">アフィリエイト・コンテンツ販売などがあれば登録してください。</p>') +
        '</div>' +
      '</div>' +

      '<div class="card" style="margin-top:16px"><div class="card-head"><h2>データの書き出し・読み込み</h2></div>' +
        '<p class="small muted" style="margin-bottom:12px">端末を変えるとき、バックアップを取るときに使います。書き出したファイルは JSON 形式です。</p>' +
        '<div class="btn-row">' +
          '<button type="button" class="btn" data-act="export">💾 データを書き出す</button>' +
          '<button type="button" class="btn" data-act="import">📂 データを読み込む</button>' +
          '<button type="button" class="btn" data-act="seed">🧪 サンプルデータを入れる</button>' +
          '<button type="button" class="btn btn-danger" data-act="wipe">全データを削除</button>' +
        '</div>' +
        '<input type="file" id="importFile" accept="application/json,.json" hidden>' +
        '<p class="hint" style="margin-top:10px">「サンプルデータ」は現在のデータを<strong>すべて置き換えます</strong>。機能を試すときだけ使ってください。</p>' +
      '</div>';
  }

  /* =========================================================
     ルーティング
     ========================================================= */
  var RENDERERS = {
    dashboard: renderDashboard, org: renderOrg, writing: renderWriting, sns: renderSns,
    diagnosis: renderDiagnosis, boardroom: renderBoardroom, actions: renderActions, settings: renderSettings
  };

  function render() {
    C.hideTip();
    $$('.view').forEach(function (v) { v.hidden = v.dataset.view !== UI.view; });
    $$('.nav-item').forEach(function (b) { b.classList.toggle('is-active', b.dataset.view === UI.view); });
    var root = $('#view-' + UI.view);
    if (root && RENDERERS[UI.view]) RENDERERS[UI.view](root);
    var co = S.state.company;
    $('#brandName').textContent = co.name || 'VIRTUAL C-SUITE';
    $('#brandCeo').textContent = (co.ceoName || '社長') + ' 社長室';
    global.scrollTo(0, 0);
  }

  function goto(view) { UI.view = view; render(); }

  global.UI = {
    state: UI, render: render, goto: goto,
    esc: esc, $: $, $$: $$, toast: toast,
    openModal: openModal, closeModal: closeModal, readForm: readForm,
    forms: { job: jobForm, account: accountForm, metric: metricForm, task: taskForm },
    showMember: showMember
  };
})(window);
