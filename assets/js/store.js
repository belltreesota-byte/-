/* =========================================================
   store.js — 状態管理と永続化 (localStorage)
   ========================================================= */
(function (global) {
  'use strict';

  var KEY = 'virtual-csuite.v1';
  var VERSION = 1;

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function monthKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1);
  }

  /** 'YYYY-MM' を offset ヶ月ずらす */
  function shiftMonth(key, offset) {
    var parts = key.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1 + offset, 1);
    return monthKey(d);
  }

  function currentMonth() { return monthKey(new Date()); }

  /** 直近 n ヶ月の 'YYYY-MM' 配列 (古い順、endMonth を含む) */
  function monthRange(endMonth, n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) out.push(shiftMonth(endMonth, -i));
    return out;
  }

  function defaultState() {
    return {
      version: VERSION,
      company: {
        name: 'VIRTUAL C-SUITE',
        ceoName: '社長',
        targetMonthlyRevenue: 150000,
        targetHourlyRate: 2000,
        availableHoursPerMonth: 60
      },
      writingJobs: [],
      snsAccounts: [],
      snsMetrics: [],
      otherRevenue: [],
      costs: [],
      tasks: [],
      minutes: []
    };
  }

  var state = defaultState();
  var listeners = [];

  function load() {
    try {
      var raw = global.localStorage.getItem(KEY);
      if (!raw) return false;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return false;
      state = migrate(parsed);
      return true;
    } catch (e) {
      global.console.warn('保存データを読み込めませんでした:', e);
      return false;
    }
  }

  function migrate(data) {
    var base = defaultState();
    Object.keys(base).forEach(function (k) {
      if (data[k] === undefined) data[k] = base[k];
    });
    Object.keys(base.company).forEach(function (k) {
      if (data.company[k] === undefined) data.company[k] = base.company[k];
    });
    data.version = VERSION;
    return data;
  }

  function save() {
    try {
      global.localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      global.console.warn('保存に失敗しました:', e);
    }
    listeners.forEach(function (fn) { fn(state); });
  }

  function onChange(fn) { listeners.push(fn); }

  /* ---------- 汎用 CRUD ---------- */
  function list(collection) { return state[collection] || []; }

  function add(collection, item) {
    item.id = item.id || uid(collection.slice(0, 3));
    state[collection].push(item);
    save();
    return item;
  }

  function update(collection, id, patch) {
    var item = state[collection].find(function (x) { return x.id === id; });
    if (!item) return null;
    Object.keys(patch).forEach(function (k) { item[k] = patch[k]; });
    save();
    return item;
  }

  function remove(collection, id) {
    var i = state[collection].findIndex(function (x) { return x.id === id; });
    if (i >= 0) { state[collection].splice(i, 1); save(); }
  }

  function setCompany(patch) {
    Object.keys(patch).forEach(function (k) { state.company[k] = patch[k]; });
    save();
  }

  /* ---------- サンプルデータ ---------- */
  function seed() {
    var s = defaultState();
    var end = currentMonth();
    var months = monthRange(end, 6);

    s.company.ceoName = '社長';
    s.company.targetMonthlyRevenue = 150000;
    s.company.targetHourlyRate = 2000;
    s.company.availableHoursPerMonth = 60;

    /* --- SNS アカウント --- */
    var accX = { id: 'acc-x', platform: 'X (Twitter)', handle: '@your_writing', purpose: '実績発信・直請けの入口', goal: 'プロフィールから問い合わせを獲得' };
    var accIg = { id: 'acc-ig', platform: 'Instagram', handle: '@your_lifelog', purpose: '発信テーマ模索中', goal: '未設定' };
    s.snsAccounts = [accX, accIg];

    /* --- 案件データ (意図的に改善余地を含む) --- */
    var clients = [
      { name: '株式会社カラーズ', channel: 'crowdworks', rate: 0.9 },
      { name: 'ウェブ制作 Tsumugi', channel: 'crowdworks', rate: 1.1 },
      { name: '個人メディア 星屑', channel: 'direct', rate: 1.8 },
      { name: '合同会社ノース', channel: 'lancers', rate: 1.0 }
    ];
    var jobCountByMonth = [4, 5, 6, 7, 8, 6];
    var titles = [
      '転職サイト向け SEO記事', '美容クリニック紹介記事', 'キャンプギア比較記事',
      'クレジットカード解説記事', '副業入門コラム', 'ペット保険レビュー',
      '地域グルメ紹介記事', 'スマホ料金プラン比較'
    ];

    months.forEach(function (m, mi) {
      var count = jobCountByMonth[mi];
      for (var i = 0; i < count; i++) {
        // 主要クライアントに集中させる (依存リスクを再現)
        var c = (i % 3 === 2) ? clients[(mi + i) % clients.length] : clients[0];
        var chars = 3000 + ((mi * 7 + i * 13) % 5) * 500;
        var fee = Math.round(chars * c.rate / 100) * 100;
        var hours = Math.round((chars / 900 + 1.5) * 2) / 2;
        // 直近月は稼働時間の記録漏れを再現
        var missingHours = (mi === months.length - 1 && i % 2 === 0);
        s.writingJobs.push({
          id: uid('wri'),
          month: m,
          client: c.name,
          channel: c.channel,
          title: titles[(mi * 3 + i) % titles.length],
          chars: chars,
          fee: fee,
          hours: missingHours ? null : hours,
          status: (mi === months.length - 1 && i >= count - 2) ? 'progress' : 'paid',
          dueDate: m + '-' + pad(10 + (i % 15)),
          deliveredDate: m + '-' + pad(10 + (i % 15) + (i % 4 === 3 ? 2 : -1))
        });
      }
      s.costs.push({ id: uid('cst'), month: m, label: 'ツール・素材費', amount: 3000 });
    });

    /* --- SNS 実績 (インプレッションは伸びるが送客が弱い) --- */
    var xBase = { followers: 420, posts: 18, impressions: 24000, engagements: 620, profileClicks: 130, conversions: 0, hours: 6 };
    months.forEach(function (m, mi) {
      s.snsMetrics.push({
        id: uid('snm'), accountId: accX.id, month: m,
        followers: xBase.followers + mi * 95,
        posts: xBase.posts + mi * 4,
        impressions: xBase.impressions + mi * 12000,
        engagements: Math.round((xBase.engagements + mi * 340) * 1.0),
        profileClicks: xBase.profileClicks + mi * 28,
        conversions: mi >= 4 ? 1 : 0,
        hours: xBase.hours + mi
      });
      s.snsMetrics.push({
        id: uid('snm'), accountId: accIg.id, month: m,
        followers: 180 + mi * 6,
        posts: Math.max(0, 5 - mi),
        impressions: Math.max(400, 3200 - mi * 500),
        engagements: Math.max(20, 190 - mi * 30),
        profileClicks: Math.max(2, 24 - mi * 4),
        conversions: 0,
        hours: Math.max(1, 4 - mi * 0.5)
      });
    });

    /* --- その他売上 --- */
    s.otherRevenue.push({ id: uid('oth'), month: shiftMonth(end, -1), source: 'アフィリエイト', label: 'ブログ収益', amount: 4200, hours: 2 });
    s.otherRevenue.push({ id: uid('oth'), month: end, source: 'アフィリエイト', label: 'ブログ収益', amount: 5100, hours: 2 });

    state = s;
    save();
  }

  function clearAll() {
    state = defaultState();
    save();
  }

  /* ---------- 入出力 ---------- */
  function exportJSON() {
    return JSON.stringify(state, null, 2);
  }

  function importJSON(text) {
    var parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || !parsed.company) {
      throw new Error('このファイルは VIRTUAL C-SUITE のデータ形式ではありません。');
    }
    state = migrate(parsed);
    save();
  }

  global.Store = {
    KEY: KEY,
    get state() { return state; },
    load: load,
    save: save,
    onChange: onChange,
    list: list,
    add: add,
    update: update,
    remove: remove,
    setCompany: setCompany,
    seed: seed,
    clearAll: clearAll,
    exportJSON: exportJSON,
    importJSON: importJSON,
    uid: uid,
    pad: pad,
    monthKey: monthKey,
    shiftMonth: shiftMonth,
    currentMonth: currentMonth,
    monthRange: monthRange
  };
})(window);
