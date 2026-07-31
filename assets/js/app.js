/* =========================================================
   app.js — 起動・イベント処理
   ========================================================= */
(function (global) {
  'use strict';

  var doc = global.document;
  var S = global.Store;
  var A = global.Analytics;
  var U = global.UI;
  var Org = global.Org;
  var $ = U.$;

  var THEME_KEY = 'virtual-csuite.theme';
  var formHandler = null;

  /* ---------------- テーマ ---------------- */
  function applyTheme(theme) {
    doc.documentElement.setAttribute('data-theme', theme);
    var icon = $('[data-theme-icon]');
    if (icon) icon.textContent = theme === 'dark' ? '☀️' : '🌙';
    try { global.localStorage.setItem(THEME_KEY, theme); } catch (e) { /* 保存できなくても動作は継続 */ }
  }

  function initTheme() {
    var saved = null;
    try { saved = global.localStorage.getItem(THEME_KEY); } catch (e) { /* noop */ }
    // 本人の過去の選択 → 埋め込み先が指定したテーマ → OS の設定、の順に採用する
    if (!saved) saved = doc.documentElement.getAttribute('data-theme');
    if (!saved) {
      saved = global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    applyTheme(saved);
  }

  /* ---------------- モーダル ---------------- */
  function openForm(title, html, onSubmit) {
    formHandler = onSubmit;
    U.openModal(title, html);
  }
  function closeForm() { formHandler = null; U.closeModal(); }

  /* ---------------- 会議 ---------------- */
  function holdMeeting() {
    var minutes = global.Boardroom.hold(U.state.month);
    S.add('minutes', minutes);
    U.state.openMinutesId = minutes.id;
    U.goto('boardroom');
    U.toast(A.Fmt.month(minutes.month) + ' の役員会議を開催しました');
  }

  function decisionsToTasks(minutesId) {
    var m = S.list('minutes').find(function (x) { return x.id === minutesId; });
    if (!m) return;
    var existing = S.list('tasks');
    var added = 0;
    global.Boardroom.decisionsToTasks(m).forEach(function (t) {
      var dup = existing.some(function (e) { return e.title === t.title && e.source === t.source; });
      if (!dup) { S.add('tasks', t); added++; }
    });
    U.toast(added ? added + '件のタスクを登録しました' : 'すでに登録済みです');
    U.goto('actions');
  }

  /* ---------------- データ入出力 ---------------- */
  function exportData() {
    var blob = new global.Blob([S.exportJSON()], { type: 'application/json' });
    var url = global.URL.createObjectURL(blob);
    var a = doc.createElement('a');
    a.href = url;
    a.download = 'virtual-csuite-' + new Date().toISOString().slice(0, 10) + '.json';
    doc.body.appendChild(a);
    a.click();
    doc.body.removeChild(a);
    global.URL.revokeObjectURL(url);
    U.toast('データを書き出しました');
  }

  function importData(file) {
    var reader = new global.FileReader();
    reader.onload = function () {
      try {
        S.importJSON(String(reader.result));
        U.toast('データを読み込みました');
        U.render();
      } catch (e) {
        global.alert('読み込みに失敗しました: ' + e.message);
      }
    };
    reader.readAsText(file);
  }

  /* ---------------- アクション ---------------- */
  var ACTIONS = {
    'goto': function (el) { U.goto(el.dataset.view); },

    'modal-close': closeForm,

    'member': function (el) { U.showMember(el.dataset.id); },

    'hold-meeting': holdMeeting,

    'print': function () { global.print(); },

    'open-minutes': function (el) { U.state.openMinutesId = el.dataset.id; U.render(); },

    'minutes-del': function (el) {
      if (!global.confirm('この議事録を削除しますか？')) return;
      S.remove('minutes', el.dataset.id);
      U.state.openMinutesId = null;
      U.render();
      U.toast('議事録を削除しました');
    },

    'decisions-to-tasks': function (el) { decisionsToTasks(el.dataset.id); },

    /* --- 案件 --- */
    'job-new': function () {
      openForm('案件を追加', U.forms.job(null), function (data) {
        if (!data.fee) { global.alert('報酬を入力してください。'); return false; }
        S.add('writingJobs', data);
        U.toast('案件を登録しました');
      });
    },
    'job-edit': function (el) {
      var job = S.list('writingJobs').find(function (j) { return j.id === el.dataset.id; });
      if (!job) return;
      openForm('案件を編集', U.forms.job(job), function (data) {
        S.update('writingJobs', job.id, data);
        U.toast('案件を更新しました');
      });
    },
    'job-del': function (el) {
      if (!global.confirm('この案件を削除しますか？')) return;
      S.remove('writingJobs', el.dataset.id);
      U.render();
      U.toast('案件を削除しました');
    },

    /* --- SNS --- */
    'acc-new': function () {
      openForm('SNSアカウントを登録', U.forms.account(null), function (data) {
        if (!data.platform) { global.alert('プラットフォーム名を入力してください。'); return false; }
        S.add('snsAccounts', data);
        U.toast('アカウントを登録しました');
      });
    },
    'acc-edit': function (el) {
      var acc = S.list('snsAccounts').find(function (a) { return a.id === el.dataset.id; });
      if (!acc) return;
      openForm('アカウントを編集', U.forms.account(acc), function (data) {
        S.update('snsAccounts', acc.id, data);
        U.toast('アカウントを更新しました');
      });
    },
    'acc-del': function (el) {
      if (!global.confirm('このアカウントと、それに紐づく実績記録をすべて削除しますか？')) return;
      var id = el.dataset.id;
      S.list('snsMetrics').filter(function (m) { return m.accountId === id; })
        .map(function (m) { return m.id; })
        .forEach(function (mid) { S.remove('snsMetrics', mid); });
      S.remove('snsAccounts', id);
      closeForm();
      U.render();
      U.toast('アカウントを削除しました');
    },
    'metric-new': function (el) {
      var accId = el.dataset.id || null;
      openForm('SNS月次実績を記録', U.forms.metric(accId, U.state.month), function (data) {
        var existing = A.snsMonth(data.accountId, data.month);
        if (existing) {
          S.update('snsMetrics', existing.id, data);
          U.toast('実績を上書きしました');
        } else {
          S.add('snsMetrics', data);
          U.toast('実績を記録しました');
        }
      });
    },

    /* --- タスク --- */
    'task-new': function () {
      openForm('タスクを追加', U.forms.task(null), function (data) {
        if (!data.title) { global.alert('やることを入力してください。'); return false; }
        data.status = 'open';
        data.createdAt = new Date().toISOString();
        S.add('tasks', data);
        U.toast('タスクを追加しました');
      });
    },
    'task-toggle': function (el) {
      var t = S.list('tasks').find(function (x) { return x.id === el.dataset.id; });
      if (!t) return;
      S.update('tasks', t.id, { status: t.status === 'done' ? 'open' : 'done' });
      U.render();
    },
    'task-del': function (el) {
      S.remove('tasks', el.dataset.id);
      U.render();
    },
    'tasks-clear-done': function () {
      S.list('tasks').filter(function (t) { return t.status === 'done'; })
        .map(function (t) { return t.id; })
        .forEach(function (id) { S.remove('tasks', id); });
      U.render();
      U.toast('完了タスクを消去しました');
    },

    /* --- 経費・その他売上 --- */
    'cost-new': function () {
      openForm('経費を追加',
        '<form id="entryForm" class="stack"><div class="form-grid">' +
        '<label class="field"><span>対象月</span><input type="month" name="month" value="' + U.state.month + '"></label>' +
        '<label class="field"><span>内容</span><input type="text" name="label" placeholder="例: ツール・素材費"></label>' +
        '<label class="field"><span>金額（円）</span><input type="number" name="amount" min="0" placeholder="3000"></label>' +
        '</div><div class="btn-row"><button type="submit" class="btn btn-primary">保存</button>' +
        '<button type="button" class="btn" data-act="modal-close">キャンセル</button></div></form>',
        function (data) {
          if (!data.amount) { global.alert('金額を入力してください。'); return false; }
          S.add('costs', data);
          U.toast('経費を登録しました');
        });
    },
    'cost-del': function (el) { S.remove('costs', el.dataset.id); U.render(); },

    'other-new': function () {
      openForm('ライティング以外の売上を追加',
        '<form id="entryForm" class="stack"><div class="form-grid">' +
        '<label class="field"><span>対象月</span><input type="month" name="month" value="' + U.state.month + '"></label>' +
        '<label class="field"><span>種別</span><input type="text" name="source" placeholder="例: アフィリエイト"></label>' +
        '<label class="field"><span>内容</span><input type="text" name="label" placeholder="例: ブログ収益"></label>' +
        '<label class="field"><span>金額（円）</span><input type="number" name="amount" min="0"></label>' +
        '<label class="field"><span>かかった時間（h）</span><input type="number" name="hours" min="0" step="0.5"></label>' +
        '</div><div class="btn-row"><button type="submit" class="btn btn-primary">保存</button>' +
        '<button type="button" class="btn" data-act="modal-close">キャンセル</button></div></form>',
        function (data) {
          if (!data.amount) { global.alert('金額を入力してください。'); return false; }
          S.add('otherRevenue', data);
          U.toast('売上を登録しました');
        });
    },
    'other-del': function (el) { S.remove('otherRevenue', el.dataset.id); U.render(); },

    /* --- データ --- */
    'export': exportData,
    'import': function () { $('#importFile').click(); },
    'seed': function () {
      if (!global.confirm('現在のデータをすべて置き換えて、サンプルデータを読み込みます。よろしいですか？')) return;
      S.seed();
      closeForm();
      U.state.month = S.currentMonth();
      $('#globalMonth').value = U.state.month;
      U.render();
      U.toast('サンプルデータを読み込みました');
    },
    'wipe': function () {
      if (!global.confirm('保存されているデータをすべて削除します。元に戻せません。よろしいですか？')) return;
      S.clearAll();
      U.render();
      U.toast('データを削除しました');
    }
  };

  /* ---------------- イベント委譲 ---------------- */
  doc.addEventListener('click', function (e) {
    var nav = e.target.closest ? e.target.closest('.nav-item') : null;
    if (nav) { U.goto(nav.dataset.view); return; }

    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var fn = ACTIONS[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el); }
  });

  doc.addEventListener('change', function (e) {
    if (e.target.id === 'globalMonth') {
      U.state.month = e.target.value || S.currentMonth();
      U.render();
    }
    if (e.target.id === 'importFile' && e.target.files && e.target.files[0]) {
      importData(e.target.files[0]);
      e.target.value = '';
    }
  });

  doc.addEventListener('submit', function (e) {
    if (e.target.id === 'entryForm') {
      e.preventDefault();
      var data = U.readForm(e.target);
      if (formHandler && formHandler(data) === false) return;
      closeForm();
      U.render();
    }
    if (e.target.id === 'companyForm') {
      e.preventDefault();
      S.setCompany(U.readForm(e.target));
      U.render();
      U.toast('会社設定を保存しました');
    }
  });

  doc.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('#modalBackdrop').hidden) closeForm();
  });

  $('#modalClose').addEventListener('click', closeForm);
  $('#modalBackdrop').addEventListener('click', function (e) {
    if (e.target.id === 'modalBackdrop') closeForm();
  });
  $('#themeToggle').addEventListener('click', function () {
    var cur = doc.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'dark' ? 'light' : 'dark');
    U.render();
  });

  /* ---------------- 初回起動 ---------------- */
  function welcome() {
    U.openModal('ようこそ、社長。',
      '<p style="font-size:13.5px;line-height:1.9">この会社には、あなた（社長）のほかに ' + Org.MEMBERS.length +
      '名のバーチャル役員・管理職が在籍しています。' +
      'あなたが SNS 運営とライティングの実績を記録すると、各役員が担当領域の数字を点検し、' +
      '「なぜ売上が分からないのか」「なぜ伸びないのか」「次に何をすべきか」を役員会議で報告します。</p>' +
      '<p style="font-size:13.5px;margin-top:12px;line-height:1.9">まずどちらから始めますか？</p>' +
      '<div class="btn-row" style="margin-top:16px">' +
      '<button type="button" class="btn btn-primary" data-act="seed">🧪 サンプルデータで機能を見る</button>' +
      '<button type="button" class="btn" data-act="modal-close">自分のデータを入力する</button>' +
      '</div>' +
      '<p class="hint" style="margin-top:14px">データはこのブラウザ内にのみ保存されます。外部サーバーには一切送信されません。</p>');
  }

  function boot() {
    initTheme();
    var hadData = S.load();
    U.state.month = S.currentMonth();
    $('#globalMonth').value = U.state.month;
    U.render();
    if (!hadData) welcome();
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
