/* =========================================================
   analytics.js — 集計と経営診断エンジン
   ここが「なぜ売上が分からないのか / なぜ伸びないのか」を
   数字から機械的に導き出す中核。
   ========================================================= */
(function (global) {
  'use strict';

  var S = global.Store;

  /* ---------------- 表示フォーマット ---------------- */
  var Fmt = {
    yen: function (n) {
      if (n === null || n === undefined || isNaN(n)) return '—';
      return '¥' + Math.round(n).toLocaleString('ja-JP');
    },
    num: function (n, digits) {
      if (n === null || n === undefined || isNaN(n)) return '—';
      return Number(n).toLocaleString('ja-JP', {
        minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0
      });
    },
    pct: function (n, digits) {
      if (n === null || n === undefined || isNaN(n) || !isFinite(n)) return '—';
      return (n * 100).toFixed(digits === undefined ? 1 : digits) + '%';
    },
    hours: function (n) {
      if (n === null || n === undefined || isNaN(n)) return '—';
      return Number(n).toLocaleString('ja-JP', { maximumFractionDigits: 1 }) + 'h';
    },
    month: function (m) {
      if (!m) return '—';
      var p = m.split('-');
      return p[0] + '年' + Number(p[1]) + '月';
    },
    monthShort: function (m) {
      if (!m) return '';
      return Number(m.split('-')[1]) + '月';
    }
  };

  function sum(arr, fn) {
    return arr.reduce(function (a, x) { var v = fn(x); return a + (typeof v === 'number' && !isNaN(v) ? v : 0); }, 0);
  }
  function safeDiv(a, b) { return (b && isFinite(a / b)) ? a / b : null; }

  /* ---------------- 月次集計 ---------------- */

  /** その月に売上計上する案件 (納品済 / 入金済) */
  function countedJobs(month) {
    return S.list('writingJobs').filter(function (j) {
      return j.month === month && (j.status === 'delivered' || j.status === 'paid');
    });
  }
  function allJobs(month) {
    return S.list('writingJobs').filter(function (j) { return j.month === month; });
  }

  function monthlySummary(month) {
    var jobs = countedJobs(month);
    var jobsAll = allJobs(month);
    var other = S.list('otherRevenue').filter(function (o) { return o.month === month; });
    var costs = S.list('costs').filter(function (c) { return c.month === month; });
    var sns = S.list('snsMetrics').filter(function (m) { return m.month === month; });

    var writingRevenue = sum(jobs, function (j) { return j.fee; });
    var otherRevenueAmt = sum(other, function (o) { return o.amount; });
    var revenue = writingRevenue + otherRevenueAmt;
    var cost = sum(costs, function (c) { return c.amount; });

    var writingHours = sum(jobs, function (j) { return j.hours; });
    var otherHours = sum(other, function (o) { return o.hours; });
    var snsHours = sum(sns, function (m) { return m.hours; });
    var hours = writingHours + otherHours + snsHours;

    var chars = sum(jobs, function (j) { return j.chars; });

    return {
      month: month,
      revenue: revenue,
      writingRevenue: writingRevenue,
      otherRevenue: otherRevenueAmt,
      cost: cost,
      profit: revenue - cost,
      jobCount: jobs.length,
      jobCountAll: jobsAll.length,
      pipelineCount: jobsAll.filter(function (j) { return j.status === 'lead' || j.status === 'progress'; }).length,
      pipelineValue: sum(jobsAll.filter(function (j) { return j.status === 'lead' || j.status === 'progress'; }), function (j) { return j.fee; }),
      chars: chars,
      charUnitPrice: safeDiv(writingRevenue, chars),
      avgJobFee: safeDiv(writingRevenue, jobs.length),
      hours: hours,
      writingHours: writingHours,
      snsHours: snsHours,
      hourlyRate: safeDiv(revenue, hours),
      writingHourlyRate: safeDiv(writingRevenue, writingHours),
      charsPerHour: safeDiv(chars, writingHours)
    };
  }

  function summarySeries(endMonth, n) {
    return S.monthRange(endMonth, n).map(monthlySummary);
  }

  /* ---------------- 内訳 ---------------- */

  function clientBreakdown(months) {
    var map = {};
    S.list('writingJobs').forEach(function (j) {
      if (months.indexOf(j.month) < 0) return;
      if (j.status !== 'delivered' && j.status !== 'paid') return;
      var k = j.client || '(未記入)';
      if (!map[k]) map[k] = { client: k, revenue: 0, jobs: 0, chars: 0, hours: 0, months: {} };
      map[k].revenue += j.fee || 0;
      map[k].jobs += 1;
      map[k].chars += j.chars || 0;
      map[k].hours += j.hours || 0;
      map[k].months[j.month] = true;
    });
    var arr = Object.keys(map).map(function (k) {
      var c = map[k];
      c.monthCount = Object.keys(c.months).length;
      c.unitPrice = safeDiv(c.revenue, c.chars);
      return c;
    });
    arr.sort(function (a, b) { return b.revenue - a.revenue; });
    var total = sum(arr, function (c) { return c.revenue; });
    arr.forEach(function (c) { c.share = safeDiv(c.revenue, total) || 0; });
    return arr;
  }

  var CHANNEL_LABEL = {
    crowdworks: 'クラウドワークス', lancers: 'ランサーズ', coconala: 'ココナラ',
    direct: '直請け', sns: 'SNS経由', other: 'その他', '': '(未記入)'
  };

  function channelBreakdown(months) {
    var map = {};
    S.list('writingJobs').forEach(function (j) {
      if (months.indexOf(j.month) < 0) return;
      if (j.status !== 'delivered' && j.status !== 'paid') return;
      var k = j.channel || '';
      if (!map[k]) map[k] = { channel: k, label: CHANNEL_LABEL[k] || k, revenue: 0, jobs: 0, chars: 0 };
      map[k].revenue += j.fee || 0;
      map[k].jobs += 1;
      map[k].chars += j.chars || 0;
    });
    var arr = Object.keys(map).map(function (k) {
      map[k].unitPrice = safeDiv(map[k].revenue, map[k].chars);
      return map[k];
    });
    arr.sort(function (a, b) { return b.revenue - a.revenue; });
    var total = sum(arr, function (c) { return c.revenue; });
    arr.forEach(function (c) { c.share = safeDiv(c.revenue, total) || 0; });
    return arr;
  }

  /* ---------------- SNS ---------------- */

  function snsMonth(accountId, month) {
    return S.list('snsMetrics').find(function (m) {
      return m.accountId === accountId && m.month === month;
    }) || null;
  }

  function snsFunnel(rec) {
    if (!rec) return null;
    return {
      impressions: rec.impressions || 0,
      engagements: rec.engagements || 0,
      profileClicks: rec.profileClicks || 0,
      conversions: rec.conversions || 0,
      posts: rec.posts || 0,
      followers: rec.followers || 0,
      hours: rec.hours || 0,
      engagementRate: safeDiv(rec.engagements, rec.impressions),
      profileClickRate: safeDiv(rec.profileClicks, rec.impressions),
      cvRate: safeDiv(rec.conversions, rec.profileClicks),
      impressionsPerPost: safeDiv(rec.impressions, rec.posts)
    };
  }

  function snsTotals(month) {
    var recs = S.list('snsMetrics').filter(function (m) { return m.month === month; });
    if (!recs.length) return null;
    return snsFunnel({
      impressions: sum(recs, function (r) { return r.impressions; }),
      engagements: sum(recs, function (r) { return r.engagements; }),
      profileClicks: sum(recs, function (r) { return r.profileClicks; }),
      conversions: sum(recs, function (r) { return r.conversions; }),
      posts: sum(recs, function (r) { return r.posts; }),
      followers: sum(recs, function (r) { return r.followers; }),
      hours: sum(recs, function (r) { return r.hours; })
    });
  }

  /* ---------------- データ健全性 ---------------- */
  /* 「売上が分からない」の正体は、たいてい記録の欠損。ここで可視化する。 */

  function dataHealth(endMonth) {
    var months = S.monthRange(endMonth, 3);
    var jobs = S.list('writingJobs').filter(function (j) { return months.indexOf(j.month) >= 0; });
    var issues = [];
    var score = 100;

    function issue(points, label, detail, fix) {
      score -= points;
      issues.push({ label: label, detail: detail, fix: fix, points: points });
    }

    if (!jobs.length && !S.list('otherRevenue').some(function (o) { return months.indexOf(o.month) >= 0; })) {
      issue(45, '直近3ヶ月の売上記録がない',
        '案件が1件も登録されていないため、売上そのものが集計できません。',
        'ライティング事業部の「案件を追加」から、過去3ヶ月分だけでも入力してください。');
    } else {
      var noHours = jobs.filter(function (j) { return !j.hours; });
      if (noHours.length) {
        issue(Math.min(30, Math.round(25 * noHours.length / jobs.length) + 5),
          '作業時間が未記録の案件が ' + noHours.length + '/' + jobs.length + ' 件',
          '作業時間がないと「時給」が計算できません。売上が上がっても割に合っているかが判定できない状態です。',
          '案件ごとに、調査・執筆・修正を合計したおおよその時間を入れてください。15分単位で十分です。');
      }
      var noChars = jobs.filter(function (j) { return !j.chars; });
      if (noChars.length) {
        issue(Math.min(18, Math.round(15 * noChars.length / jobs.length) + 3),
          '文字数が未記録の案件が ' + noChars.length + '/' + jobs.length + ' 件',
          '文字単価が出せないため、案件同士の条件比較ができません。',
          '納品時の文字数を入力してください。');
      }
      var noChannel = jobs.filter(function (j) { return !j.channel; });
      if (noChannel.length) {
        issue(10, '受注経路が未記録の案件が ' + noChannel.length + ' 件',
          'どの経路が稼いでいるか分からないため、時間をどこに投じるべきかが決められません。',
          'クラウドソーシング / 直請け / SNS経由 などを選択してください。');
      }
      var stale = jobs.filter(function (j) {
        return (j.status === 'progress' || j.status === 'lead') && j.month !== endMonth;
      });
      if (stale.length) {
        issue(8, '前月以前のまま「進行中」の案件が ' + stale.length + ' 件',
          '納品・入金の状態が更新されていません。売掛の取りこぼしに気づけません。',
          'ステータスを「納品済」または「入金済」に更新してください。');
      }
    }

    var noCost = months.filter(function (m) {
      return !S.list('costs').some(function (c) { return c.month === m; });
    });
    if (noCost.length) {
      issue(10, '経費が未入力の月が ' + noCost.length + 'ヶ月',
        '売上は見えても利益が見えません。ツール代・書籍代・通信費などが差し引かれていません。',
        '設定・データ画面から月ごとの経費を登録してください。');
    }

    var accounts = S.list('snsAccounts');
    if (accounts.length) {
      var missingSns = 0;
      accounts.forEach(function (a) {
        months.forEach(function (m) { if (!snsMonth(a.id, m)) missingSns++; });
      });
      if (missingSns) {
        issue(Math.min(15, missingSns * 3), 'SNS実績が未入力の枠が ' + missingSns + '件',
          'SNSに使った時間が売上に結びついているかを判定できません。',
          'SNS事業部の「月次実績を記録」から、月末にまとめて入力してください。');
      }
    } else {
      issue(6, 'SNSアカウントが未登録',
        'SNS運営が業務なのに、対象アカウントが定義されていません。',
        'SNS事業部でアカウントを登録してください。');
    }

    score = Math.max(0, Math.min(100, score));
    return {
      score: score,
      issues: issues,
      level: score >= 85 ? 'good' : score >= 60 ? 'warn' : 'bad',
      verdict: score >= 85
        ? '数字を根拠に意思決定できる状態です。'
        : score >= 60
          ? '大枠は掴めますが、判断を誤る余地が残っています。'
          : '現状、売上の良し悪しを正しく判断できません。まず記録を埋めるのが最優先です。'
    };
  }

  /* ---------------- 診断エンジン ---------------- */

  var SEV_ORDER = { critical: 0, serious: 1, warning: 2, good: 3 };
  var SEV_LABEL = { critical: '重大', serious: '要対応', warning: '注意', good: '良好' };

  function finding(o) {
    return {
      id: o.id,
      category: o.category,
      severity: o.severity,
      title: o.title,
      evidence: o.evidence,
      cause: o.cause,
      action: o.action,
      impact: o.impact === undefined ? null : o.impact,
      ownerId: (global.Org.CATEGORY_OWNER[o.category] || ['coo'])[0]
    };
  }

  function diagnose(endMonth) {
    var out = [];
    var co = S.state.company;
    var now = monthlySummary(endMonth);
    var prev = monthlySummary(S.shiftMonth(endMonth, -1));
    var series = summarySeries(endMonth, 6);
    var months3 = S.monthRange(endMonth, 3);
    var health = dataHealth(endMonth);

    /* === 1. 計測 === */
    if (health.score < 100) {
      out.push(finding({
        id: 'data-health', category: 'data',
        severity: health.score < 60 ? 'critical' : health.score < 85 ? 'serious' : 'warning',
        title: health.score < 60
          ? '売上が「分からない」原因は、記録の欠損にあります'
          : health.score < 85
            ? '数字の一部が欠けており、判断を誤る余地があります'
            : '記録はおおむね揃っていますが、まだ埋められる項目があります',
        evidence: 'データ健全性スコア ' + health.score + '/100 ／ 未整備 ' + health.issues.length + '項目',
        cause: health.verdict + ' ' + (health.issues[0] ? '最大の欠損は「' + health.issues[0].label + '」です。' : ''),
        action: health.issues.slice(0, 2).map(function (i) { return i.fix; }).join(' ') ||
          '記録項目を埋めてください。'
      }));
    } else {
      out.push(finding({
        id: 'data-health-ok', category: 'data', severity: 'good',
        title: '記録は整っており、数字を根拠に判断できます',
        evidence: 'データ健全性スコア 100/100',
        cause: '売上・作業時間・経費・SNS実績がすべて揃っています。',
        action: 'この記録習慣を維持してください。判断の速さがそのまま利益差になります。'
      }));
    }

    /* === 2. 目標達成 === */
    var target = co.targetMonthlyRevenue || 0;
    if (target > 0) {
      var rate = safeDiv(now.revenue, target) || 0;
      var gap = target - now.revenue;
      if (rate < 0.6) {
        out.push(finding({
          id: 'rev-target', category: 'revenue', severity: 'critical',
          title: '月商目標に対して大きく未達です',
          evidence: Fmt.month(endMonth) + ' 売上 ' + Fmt.yen(now.revenue) + ' / 目標 ' + Fmt.yen(target) +
            '（達成率 ' + Fmt.pct(rate, 0) + '、不足 ' + Fmt.yen(gap) + '）',
          cause: '目標に対して案件数か単価、あるいは両方が構造的に足りていません。気合いでは埋まらない差です。',
          action: '不足 ' + Fmt.yen(gap) + ' を埋める道筋を数字で決めてください。' +
            (now.avgJobFee ? '現在の平均案件単価 ' + Fmt.yen(now.avgJobFee) + ' なら、あと ' + Math.ceil(gap / now.avgJobFee) + ' 件の受注が必要です。' : ''),
          impact: gap
        }));
      } else if (rate < 1) {
        out.push(finding({
          id: 'rev-target', category: 'revenue', severity: 'warning',
          title: '月商目標まであと一歩です',
          evidence: '売上 ' + Fmt.yen(now.revenue) + ' / 目標 ' + Fmt.yen(target) + '（達成率 ' + Fmt.pct(rate, 0) + '）',
          cause: '大枠は機能しています。届いていないのは量の問題である可能性が高いです。',
          action: '不足 ' + Fmt.yen(gap) + '。今の単価のまま案件を' +
            (now.avgJobFee ? Math.ceil(gap / now.avgJobFee) + '件' : '数件') + '積むか、既存クライアント1社に単価交渉を1回してください。',
          impact: gap
        }));
      } else {
        out.push(finding({
          id: 'rev-target', category: 'revenue', severity: 'good',
          title: '月商目標を達成しています',
          evidence: '売上 ' + Fmt.yen(now.revenue) + ' / 目標 ' + Fmt.yen(target) + '（達成率 ' + Fmt.pct(rate, 0) + '）',
          cause: '受注量と単価の組み合わせが目標水準に達しています。',
          action: '次は目標そのものを引き上げるか、同じ売上をより短い時間で出す方向に切り替えてください。'
        }));
      }
    }

    /* === 3. 売上の増減要因分解 === */
    if (prev.revenue > 0 || now.revenue > 0) {
      var delta = now.revenue - prev.revenue;
      var prevAvg = prev.avgJobFee || 0;
      var volumeEffect = (now.jobCount - prev.jobCount) * prevAvg;
      var priceEffect = now.jobCount * ((now.avgJobFee || 0) - prevAvg);
      var otherEffect = delta - volumeEffect - priceEffect;
      var driver = Math.abs(volumeEffect) >= Math.abs(priceEffect) ? '案件数' : '単価';

      out.push(finding({
        id: 'rev-bridge', category: 'revenue',
        severity: delta < 0 ? (Math.abs(delta) > prev.revenue * 0.2 ? 'serious' : 'warning') : 'good',
        title: delta >= 0
          ? '前月比 ' + Fmt.yen(delta) + ' の増収 — 効いたのは「' + driver + '」です'
          : '前月比 ' + Fmt.yen(Math.abs(delta)) + ' の減収 — 主因は「' + driver + '」です',
        evidence: Fmt.month(prev.month) + ' ' + Fmt.yen(prev.revenue) + ' → ' + Fmt.month(endMonth) + ' ' + Fmt.yen(now.revenue) +
          ' ／ 内訳: 案件数要因 ' + Fmt.yen(volumeEffect) + '、単価要因 ' + Fmt.yen(priceEffect) +
          (Math.abs(otherEffect) > 1 ? '、その他 ' + Fmt.yen(otherEffect) : ''),
        cause: '売上は「案件数 × 平均単価」に分解できます。今月の変動は ' + driver + ' の寄与が最も大きく、' +
          '案件数 ' + prev.jobCount + '件→' + now.jobCount + '件、平均単価 ' + Fmt.yen(prevAvg) + '→' + Fmt.yen(now.avgJobFee || 0) + ' と動いています。',
        action: delta >= 0
          ? '今月効いた「' + driver + '」の打ち手を特定し、来月も同じ操作を再現してください。偶然と実力を分けるのがこの分解の目的です。'
          : '落ちたのは ' + driver + ' です。両方を同時に戻そうとせず、' + driver + ' だけを来月の唯一の目標にしてください。'
      }));
    }

    /* === 4. 文字単価 === */
    if (now.charUnitPrice !== null) {
      var up = now.charUnitPrice;
      var sev = up < 1.0 ? 'critical' : up < 1.5 ? 'serious' : up < 2.0 ? 'warning' : 'good';
      var upliftTo = up < 1.0 ? 1.5 : up < 1.5 ? 2.0 : up < 2.0 ? 2.5 : null;
      out.push(finding({
        id: 'price-unit', category: 'price', severity: sev,
        title: sev === 'good'
          ? '文字単価は安売りゾーンを脱しています（' + up.toFixed(2) + '円/字）'
          : '文字単価 ' + up.toFixed(2) + '円/字 — ' + (up < 1.0 ? '典型的な低単価ゾーンです' : '相場の下限付近です'),
        evidence: '総文字数 ' + Fmt.num(now.chars) + '字 / ライティング売上 ' + Fmt.yen(now.writingRevenue) +
          ' ＝ ' + up.toFixed(2) + '円/字',
        cause: up < 1.0
          ? '1円/字を下回ると、書く速度をどれだけ上げても時給の上限が低いままです。作業量で売上を作る構造になっており、増やせば増やすほど時間が消えます。'
          : up < 2.0
            ? '継続はできますが、稼働時間の上限がそのまま売上の上限になります。'
            : '単価が確保できているため、稼働を増やさずに売上を伸ばす余地があります。',
        action: upliftTo
          ? '同じ文字数のまま単価を ' + upliftTo.toFixed(1) + '円/字にできれば、今月の売上は ' +
            Fmt.yen(now.chars * upliftTo) + '（+' + Fmt.yen(now.chars * upliftTo - now.writingRevenue) + '）になります。' +
            '新規応募は ' + upliftTo.toFixed(1) + '円/字未満を受けない、既存は継続3件以上のクライアント1社にだけ改定を打診、の2手からです。'
          : 'この単価帯を基準線として維持し、これを下回る新規案件は受けない方針を明文化してください。',
        impact: upliftTo ? (now.chars * upliftTo - now.writingRevenue) : null
      }));
    }

    /* === 5. 実質時給 === */
    if (now.hourlyRate !== null && now.hours > 0) {
      var hr = now.hourlyRate;
      var tgt = co.targetHourlyRate || 0;
      var hsev = hr < 1000 ? 'critical' : (tgt && hr < tgt * 0.7) ? 'serious' : (tgt && hr < tgt) ? 'warning' : 'good';
      out.push(finding({
        id: 'prod-hourly', category: 'productivity', severity: hsev,
        title: '実質時給 ' + Fmt.yen(hr) + '（目標 ' + Fmt.yen(tgt) + '）',
        evidence: '売上 ' + Fmt.yen(now.revenue) + ' ÷ 稼働 ' + Fmt.hours(now.hours) +
          '（ライティング ' + Fmt.hours(now.writingHours) + ' / SNS ' + Fmt.hours(now.snsHours) + '）',
        cause: hr < 1000
          ? '時間の切り売りとして見ても割に合っていません。この水準が続くと、稼働を増やすほど疲弊だけが蓄積します。'
          : hsev === 'good'
            ? '時間あたりの生産性は目標水準です。'
            : '目標時給に届いていません。単価か作業効率のどちらかに原因があります。',
        action: hsev === 'good'
          ? '空いた時間を、単価の高い仕事の開拓かストック資産づくりに再投資してください。'
          : '時給は「単価 ÷ 作業時間」です。今月は' +
            (now.charsPerHour ? '1時間あたり ' + Fmt.num(now.charsPerHour) + '字。' : '') +
            '構成・リサーチのテンプレート化で執筆時間を2割削るだけで、時給は ' +
            Fmt.yen(now.hours ? now.revenue / (now.hours * 0.8) : 0) + ' まで上がります。',
        impact: tgt && hr < tgt ? (tgt - hr) * now.hours : null
      }));
    }

    /* === 6. 稼働の持続性 === */
    var cap = co.availableHoursPerMonth || 0;
    if (cap > 0 && now.hours > cap * 1.15) {
      out.push(finding({
        id: 'prod-capacity', category: 'productivity', severity: now.hours > cap * 1.4 ? 'serious' : 'warning',
        title: '稼働が想定可処分時間を超えています',
        evidence: '実績 ' + Fmt.hours(now.hours) + ' / 想定 ' + Fmt.hours(cap) + '（超過 ' + Fmt.hours(now.hours - cap) + '）',
        cause: '本業と並行する前提の時間設計を超えています。この状態の売上は、来月も再現できる保証がありません。',
        action: '稼働を増やす方向での増収は上限に達しています。ここから先は単価改定か、低単価案件の入れ替えでしか伸びません。' +
          '最も文字単価の低いクライアント1社を、来月から受けない前提で予定を組んでください。'
      }));
    }

    /* === 7. 顧客集中度 === */
    var clients = clientBreakdown(months3);
    if (clients.length) {
      var top = clients[0];
      if (top.share >= 0.5) {
        out.push(finding({
          id: 'client-concentration', category: 'client',
          severity: top.share >= 0.7 ? 'critical' : 'serious',
          title: '売上の ' + Fmt.pct(top.share, 0) + ' が1社に集中しています',
          evidence: '直近3ヶ月: ' + top.client + ' ' + Fmt.yen(top.revenue) + '（' + top.jobs + '件、' +
            (top.unitPrice ? top.unitPrice.toFixed(2) + '円/字' : '単価不明') + '） / 取引社数 ' + clients.length + '社',
          cause: 'この1社の発注が止まった月、売上は ' + Fmt.pct(1 - top.share, 0) +
            ' まで落ちます。しかも交渉力がないため、単価を上げにくい構造でもあります。',
          action: '「今月の新規開拓1社」を固定業務にしてください。' +
            (top.unitPrice && top.unitPrice < 1.2 ? 'とくに ' + top.client + ' は単価も低いため、代替先の確保が単価改善に直結します。' : '')
        }));
      } else {
        out.push(finding({
          id: 'client-concentration', category: 'client', severity: 'good',
          title: '取引先の分散は健全です（最大 ' + Fmt.pct(top.share, 0) + '）',
          evidence: '直近3ヶ月の取引社数 ' + clients.length + '社、最大取引先 ' + top.client,
          cause: '1社に切られても事業が止まらない構造になっています。',
          action: 'この状態を保ったまま、単価の低い取引先から順に入れ替えていく余裕があります。'
        }));
      }

      var repeatClients = clients.filter(function (c) { return c.monthCount >= 2; });
      var repeatShare = safeDiv(sum(repeatClients, function (c) { return c.revenue; }), sum(clients, function (c) { return c.revenue; })) || 0;
      if (repeatShare < 0.5) {
        out.push(finding({
          id: 'client-repeat', category: 'pipeline', severity: 'warning',
          title: '継続案件の比率が低く、毎月ゼロから営業しています',
          evidence: '継続取引先 ' + repeatClients.length + '/' + clients.length + '社、継続売上比率 ' + Fmt.pct(repeatShare, 0),
          cause: '毎月新規を探す時間が固定費のように発生しています。この時間は売上を生みません。',
          action: '納品時に「次月も同条件で2本お受けできます」と一文添えるだけで継続率は変わります。まず今月納品する全案件で試してください。'
        }));
      }
    } else {
      out.push(finding({
        id: 'client-none', category: 'pipeline', severity: 'serious',
        title: '直近3ヶ月に計上済みの案件がありません',
        evidence: '対象期間: ' + months3.map(Fmt.monthShort).join(' / '),
        cause: '受注が止まっているか、記録されていないかのどちらかです。',
        action: 'まず記録から始めてください。記録がない状態では、止まっているのが受注なのか記録なのかも判別できません。'
      }));
    }

    /* === 8. 納期遵守 === */
    var deliverable = allJobs(endMonth).filter(function (j) { return j.dueDate && j.deliveredDate; });
    if (deliverable.length >= 3) {
      var onTime = deliverable.filter(function (j) { return j.deliveredDate <= j.dueDate; });
      var otRate = onTime.length / deliverable.length;
      out.push(finding({
        id: 'quality-ontime', category: 'quality',
        severity: otRate >= 0.95 ? 'good' : otRate >= 0.8 ? 'warning' : 'serious',
        title: '納期遵守率 ' + Fmt.pct(otRate, 0),
        evidence: '期日到来 ' + deliverable.length + '件中 ' + onTime.length + '件が期日内',
        cause: otRate >= 0.95
          ? '納期の信頼が積み上がっています。これは単価交渉で使える唯一の実績です。'
          : '遅延はリピート率と単価交渉力を直接削ります。安さ以外の理由で選ばれなくなります。',
        action: otRate >= 0.95
          ? '「◯件連続で納期内納品」を実績として提示し、単価改定の根拠に使ってください。'
          : '受注時に自分用の締切をクライアント締切の2日前に設定し、その日を納期として扱ってください。'
      }));
    }

    /* === 9. SNS === */
    var accounts = S.list('snsAccounts');
    var totals = snsTotals(endMonth);
    if (accounts.length && totals) {
      // 9-1 送客
      if (totals.impressions >= 5000 && totals.conversions === 0) {
        out.push(finding({
          id: 'sns-cv-zero', category: 'funnel', severity: 'critical',
          title: '見られてはいるが、1件も仕事に繋がっていません',
          evidence: 'インプレッション ' + Fmt.num(totals.impressions) + ' / プロフィールクリック ' +
            Fmt.num(totals.profileClicks) + ' / 受注 0件 ／ SNS稼働 ' + Fmt.hours(totals.hours),
          cause: '露出は足りています。落ちているのは「見た人が次に何をすればいいか」の設計です。' +
            'プロフィールに依頼窓口と実績、料金の目安がないと、興味を持った人がそこで止まります。',
          action: 'プロフィール文の末尾に「執筆のご依頼はDMへ / 実績◯本 / 1文字◯円〜」の3点を今日中に入れてください。' +
            'その上で、月に1度は実績と受付状況を投稿してください。SNS稼働 ' + Fmt.hours(totals.hours) + ' が売上0のままの状態は続けられません。'
        }));
      } else if (totals.conversions > 0) {
        out.push(finding({
          id: 'sns-cv', category: 'funnel', severity: 'good',
          title: 'SNS経由で ' + totals.conversions + '件の受注が発生しています',
          evidence: 'プロフィールクリック ' + Fmt.num(totals.profileClicks) + ' → 受注 ' + totals.conversions +
            '件（成約率 ' + Fmt.pct(totals.cvRate, 1) + '）',
          cause: 'SNSが集客装置として機能し始めています。クラウドソーシング経由より単価が高くなる導線です。',
          action: '受注に繋がった投稿を特定し、同じ型で月2本を定例化してください。再現できる導線が一番の資産です。'
        }));
      }

      // 9-2 プロフィールクリック率
      if (totals.impressions > 0 && totals.profileClickRate !== null && totals.profileClickRate < 0.005) {
        out.push(finding({
          id: 'sns-profile-ctr', category: 'funnel', severity: 'serious',
          title: 'プロフィールクリック率 ' + Fmt.pct(totals.profileClickRate, 2) + ' — 投稿から人物に興味が移っていません',
          evidence: 'インプレッション ' + Fmt.num(totals.impressions) + ' → プロフィールクリック ' + Fmt.num(totals.profileClicks),
          cause: '投稿単体が完結していて、「この人は何者か」を確認する動機が生まれていません。' +
            '有益な情報だけを流すアカウントは、読まれてもクリックされません。',
          action: '投稿の3回に1回は、実績・過程・失敗など「書き手が誰か」が分かる内容を混ぜてください。'
        }));
      }

      // 9-3 エンゲージメント率
      if (totals.engagementRate !== null) {
        var er = totals.engagementRate;
        out.push(finding({
          id: 'sns-engagement', category: 'engage',
          severity: er < 0.01 ? 'serious' : er < 0.02 ? 'warning' : 'good',
          title: 'エンゲージメント率 ' + Fmt.pct(er, 2),
          evidence: 'インプレッション ' + Fmt.num(totals.impressions) + ' / 反応 ' + Fmt.num(totals.engagements) +
            ' ／ 投稿 ' + totals.posts + '本（1本あたり ' + Fmt.num(totals.impressionsPerPost) + 'imp）',
          cause: er < 0.02
            ? '表示はされるが読み進められていません。冒頭1〜2行で「自分向けだ」と判断されていない可能性が高いです。'
            : '内容が読者の関心と合っています。この型は再現する価値があります。',
          action: er < 0.02
            ? '冒頭を「結論」か「読者の悩みの言語化」から始める形に統一して、2週間分の投稿で検証してください。'
            : '反応の良かった投稿トップ3の共通点を書き出し、テンプレート化してください。'
        }));
      }

      // 9-4 アカウント別の停滞
      accounts.forEach(function (a) {
        var cur = snsFunnel(snsMonth(a.id, endMonth));
        var pv = snsFunnel(snsMonth(a.id, S.shiftMonth(endMonth, -1)));
        if (!cur) return;
        if (cur.posts === 0) {
          out.push(finding({
            id: 'sns-idle-' + a.id, category: 'reach', severity: 'warning',
            title: a.platform + '（' + a.handle + '）は今月の投稿が0本です',
            evidence: '投稿 0本 / フォロワー ' + Fmt.num(cur.followers) + '人',
            cause: '運用が止まっているアカウントは、残しておくだけで「やれていない」という心理的な負債になります。',
            action: '週1本まで落として続けるか、明確に休止と決めるかを今月中に判断してください。' +
              '中途半端に持ち続けるのが一番コストが高い選択です。'
          }));
        } else if (pv && pv.impressionsPerPost && cur.impressionsPerPost !== null &&
                   cur.impressionsPerPost < pv.impressionsPerPost * 0.7) {
          out.push(finding({
            id: 'sns-reach-drop-' + a.id, category: 'reach', severity: 'warning',
            title: a.platform + ' の1投稿あたり表示数が前月比で落ちています',
            evidence: Fmt.num(pv.impressionsPerPost) + 'imp/本 → ' + Fmt.num(cur.impressionsPerPost) + 'imp/本',
            cause: '投稿本数を増やして表示総数は保っていても、1本の力は落ちています。量で補っている状態です。',
            action: '本数を1〜2本減らし、その時間を1本あたりの冒頭と切り口の検討に回してください。'
          }));
        }
      });

      // 9-5 SNSの時間対効果
      if (totals.hours > 0) {
        var snsRevenue = sum(countedJobs(endMonth).filter(function (j) { return j.channel === 'sns'; }), function (j) { return j.fee; });
        if (totals.hours >= 5 && snsRevenue === 0) {
          out.push(finding({
            id: 'sns-roi', category: 'productivity', severity: 'warning',
            title: 'SNSに ' + Fmt.hours(totals.hours) + ' 使って、SNS経由の売上は ' + Fmt.yen(0) + ' です',
            evidence: 'SNS稼働 ' + Fmt.hours(totals.hours) + ' ／ SNS経由売上 ' + Fmt.yen(snsRevenue) +
              '（同じ時間をライティングに充てた場合の推定 ' + Fmt.yen((now.writingHourlyRate || 0) * totals.hours) + '）',
            cause: 'SNSは投資であり、回収まで時間がかかります。ただし「いつまでに何が起きたら成功か」を決めていないと、' +
              '永遠に赤字の作業として続いてしまいます。',
            action: '3ヶ月後までにSNS経由の問い合わせ1件、という合格ラインを今決めてください。' +
              '未達なら投稿頻度を半分にして、その時間を直請け開拓に移します。',
            impact: -(now.writingHourlyRate || 0) * totals.hours
          }));
        }
      }
    } else if (accounts.length && !totals) {
      out.push(finding({
        id: 'sns-nodata', category: 'data', severity: 'warning',
        title: Fmt.month(endMonth) + ' のSNS実績が未入力です',
        evidence: '登録アカウント ' + accounts.length + '件、当月の記録 0件',
        cause: 'SNSに使った時間が成果に繋がっているか判定できません。',
        action: '月末に1回、インプレッション・反応数・プロフィールクリック・受注数だけ記録してください。3分で終わります。'
      }));
    }

    /* === 10. 中長期 === */
    var recent3 = series.slice(-3);
    var older3 = series.slice(0, 3);
    var recentAvg = sum(recent3, function (s) { return s.revenue; }) / (recent3.length || 1);
    var olderAvg = sum(older3, function (s) { return s.revenue; }) / (older3.length || 1);
    var growth = olderAvg > 0 ? (recentAvg - olderAvg) / olderAvg : null;

    var stockShare = safeDiv(now.otherRevenue, now.revenue) || 0;
    if (stockShare < 0.1) {
      out.push(finding({
        id: 'strategy-stock', category: 'strategy', severity: 'warning',
        title: '売上の ' + Fmt.pct(1 - stockShare, 0) + ' が、手を動かした分だけ入るフロー収入です',
        evidence: 'フロー（受託）' + Fmt.yen(now.revenue - now.otherRevenue) + ' / ストック等 ' + Fmt.yen(now.otherRevenue) +
          (growth !== null ? ' ／ 直近3ヶ月平均は前3ヶ月比 ' + Fmt.pct(growth, 0) : ''),
        cause: '受託だけの構造では、稼働を止めた瞬間に売上がゼロになります。単価を上げても、この性質は変わりません。',
        action: '今の受託で得た知見を、1つだけ資産の形に変えてください。' +
          '例: 執筆テンプレートの販売、実績まとめページ、note有料記事。月5,000円でも、稼働ゼロの日の売上が0でなくなる意味は大きいです。'
      }));
    }
    if (growth !== null) {
      out.push(finding({
        id: 'strategy-growth', category: 'strategy',
        severity: growth < -0.1 ? 'serious' : growth < 0.05 ? 'warning' : 'good',
        title: '直近3ヶ月の平均月商は、その前の3ヶ月比で ' + Fmt.pct(growth, 0),
        evidence: '前期 平均 ' + Fmt.yen(olderAvg) + ' → 直近 平均 ' + Fmt.yen(recentAvg),
        cause: growth < 0.05
          ? '横ばい、または縮小しています。単月の増減ではなく傾向として見ると、今のやり方の伸びしろは限界に近いです。'
          : '拡大基調です。増えているうちに、次の制約（稼働時間の上限）に手を打つ時期です。',
        action: growth < 0.05
          ? '同じ作業の量を増やす路線を一度止めて、「単価」「経路」「商品」のどれか1つを変える意思決定をしてください。'
          : '伸びている今のうちに、最も単価の低いクライアントを1社入れ替えてください。仕事が途切れない時期にしかできません。'
      }));
    }

    out.sort(function (a, b) {
      var d = SEV_ORDER[a.severity] - SEV_ORDER[b.severity];
      if (d !== 0) return d;
      return (b.impact || 0) - (a.impact || 0);
    });
    return out;
  }

  global.Analytics = {
    Fmt: Fmt,
    SEV_LABEL: SEV_LABEL,
    SEV_ORDER: SEV_ORDER,
    CHANNEL_LABEL: CHANNEL_LABEL,
    sum: sum,
    safeDiv: safeDiv,
    monthlySummary: monthlySummary,
    summarySeries: summarySeries,
    countedJobs: countedJobs,
    allJobs: allJobs,
    clientBreakdown: clientBreakdown,
    channelBreakdown: channelBreakdown,
    snsMonth: snsMonth,
    snsFunnel: snsFunnel,
    snsTotals: snsTotals,
    dataHealth: dataHealth,
    diagnose: diagnose
  };
})(window);
