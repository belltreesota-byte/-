/* =========================================================
   boardroom.js — 役員会議の開催と議事録生成
   経営診断の結果を、担当役員の視点・口調に変換して議事にする。
   ========================================================= */
(function (global) {
  'use strict';

  var S = global.Store;
  var A = global.Analytics;
  var Fmt = A.Fmt;

  var AGENDA = [
    {
      key: 'data', no: 1, title: '数字の信頼性について',
      cats: ['data'], lead: 'cdo', speakers: ['cdo'],
      intro: 'まず、これから話す数字がどこまで信用できるかを確認します。'
    },
    {
      key: 'revenue', no: 2, title: '当月業績と増減要因について',
      cats: ['revenue', 'price', 'client', 'pipeline', 'quality'],
      lead: 'cfo', speakers: ['cfo', 'gm_writing', 'gm_sales', 'sc_qa'],
      intro: '当月の売上を分解し、何が効いて何が効かなかったかを特定します。'
    },
    {
      key: 'sns', no: 3, title: 'SNS事業の評価について',
      cats: ['reach', 'engage', 'funnel'],
      lead: 'cmo', speakers: ['cmo', 'gm_sns', 'sc_content', 'sc_ops', 'pl_growth'],
      intro: 'SNSを「発信活動」ではなく「受注導線」として評価します。'
    },
    {
      key: 'ops', no: 4, title: '稼働と持続性について',
      cats: ['productivity'], lead: 'coo', speakers: ['coo', 'mgr_ops', 'pl_flow'],
      intro: '社長の時間という、増やせない資源の使われ方を確認します。'
    },
    {
      key: 'strategy', no: 5, title: '中長期の方針について',
      cats: ['strategy'], lead: 'cso', speakers: ['cso'],
      intro: '今月の改善ではなく、半年後の構造の話をします。'
    }
  ];

  function pick(arr, seed) { return arr[Math.abs(seed) % arr.length]; }

  function sevPhrase(sev) {
    return { critical: '結論から言います。ここは放置できません。',
             serious: 'これは今月中に手を打つべき項目です。',
             warning: '致命的ではありませんが、兆候として共有します。',
             good: '良い数字が出ています。' }[sev] || '';
  }

  /** 1件の指摘を、その役員の口調の発言に変換する */
  function toSpeech(member, f, index) {
    var lines = [];
    lines.push(pick(member.openers, index) + sevPhrase(f.severity));
    lines.push('■ ' + f.title);
    lines.push('　根拠: ' + f.evidence);
    lines.push('　所見: ' + f.cause);
    lines.push('　提案: ' + f.action);
    return lines.join('\n');
  }

  /** 指摘が無い役員の定型報告 */
  function idleRemark(member, ctx) {
    var byId = {
      cdo: '記録側で新たな欠損は検出していません。この状態を保てば、来月は前月比の議論がそのまま使えます。',
      cfo: '当月の財務指標に、追加で報告すべき異常はありません。売上 ' + Fmt.yen(ctx.now.revenue) + '、利益 ' + Fmt.yen(ctx.now.profit) + ' で着地しています。',
      coo: '稼働配分に大きな崩れはありません。' + Fmt.hours(ctx.now.hours) + ' の使い方は想定内です。',
      cmo: 'ファネルの各段階に、新たなボトルネックは出ていません。今の導線を維持してください。',
      cso: '構造面で新たに申し上げることはありません。今月は各事業部の実行に任せます。',
      gm_writing: '受注内容に問題はありません。' + ctx.now.jobCount + '件、平均 ' + Fmt.yen(ctx.now.avgJobFee || 0) + ' で推移しています。',
      gm_sns: 'アカウント運用は継続できています。数字が動くまで、今の形を変えずに続けます。',
      gm_sales: '受注残は ' + ctx.now.pipelineCount + '件（' + Fmt.yen(ctx.now.pipelineValue) + '）。来月の枠は確保できています。',
      sc_ops: '投稿オペレーションは回っています。本数の維持を優先します。',
      sc_content: '反応率は許容範囲です。今月は当たった投稿の型の言語化に集中します。',
      sc_qa: '納品品質・納期ともに報告事項はありません。',
      mgr_ops: '社長の稼働は持続可能な範囲です。この水準を上限として管理します。',
      pl_growth: '今月の検証は継続中です。結論は来月の会議で報告します。',
      pl_flow: '工程短縮の施策を継続中です。効果は次月の時給に反映されます。'
    };
    return byId[member.id] || '特記事項はありません。';
  }

  /** 社長への総括 */
  function ceoBrief(findings, ctx) {
    var critical = findings.filter(function (f) { return f.severity === 'critical'; });
    var serious = findings.filter(function (f) { return f.severity === 'serious'; });
    var goods = findings.filter(function (f) { return f.severity === 'good'; });
    var topIssue = critical[0] || serious[0] || null;
    var name = S.state.company.ceoName || '社長';

    var lines = [];
    lines.push(name + '、当月の総括です。');
    lines.push('売上 ' + Fmt.yen(ctx.now.revenue) + '（目標 ' + Fmt.yen(ctx.co.targetMonthlyRevenue) + '）、' +
      '実質時給 ' + Fmt.yen(ctx.now.hourlyRate) + '、稼働 ' + Fmt.hours(ctx.now.hours) + '。' +
      'データ健全性スコアは ' + ctx.health.score + '/100 です。');

    if (topIssue) {
      lines.push('');
      lines.push('今月、他を全部後回しにしてでも着手すべき一点は「' + topIssue.title + '」です。');
      lines.push(topIssue.action);
    } else {
      lines.push('');
      lines.push('重大な指摘はありません。守りの手当てが済んでいるので、今月は攻めに時間を使えます。');
    }

    if (goods.length) {
      lines.push('');
      lines.push('うまくいっている点も記録しておきます: ' +
        goods.slice(0, 2).map(function (g) { return '「' + g.title + '」'; }).join('、') + '。' +
        'ここは変えないでください。');
    }

    lines.push('');
    lines.push('取締役会からの要望は一つです。今月は「' +
      (topIssue ? topIssue.title.replace(/。$/, '') : '現状維持') +
      '」以外の新しい取り組みを増やさないこと。同時に複数を変えると、何が効いたのか分からなくなります。');
    return lines.join('\n');
  }

  /** 決議事項 (上位3件の指摘を実行項目に落とす) */
  function buildDecisions(findings, month) {
    var actionable = findings.filter(function (f) { return f.severity !== 'good'; }).slice(0, 3);
    var due = month + '-28';
    return actionable.map(function (f, i) {
      var owner = global.Org.get(f.ownerId);
      return {
        no: i + 1,
        title: f.title,
        text: f.action,
        ownerId: f.ownerId,
        ownerName: owner ? owner.name + '（' + owner.title + '）' : '',
        category: f.category,
        due: due
      };
    });
  }

  /** 役員会議を開催して議事録オブジェクトを返す */
  function hold(month) {
    var findings = A.diagnose(month);
    var ctx = {
      now: A.monthlySummary(month),
      prev: A.monthlySummary(S.shiftMonth(month, -1)),
      health: A.dataHealth(month),
      co: S.state.company
    };

    var used = {};
    var agenda = AGENDA.map(function (a) {
      var mine = findings.filter(function (f) {
        return a.cats.indexOf(f.category) >= 0;
      });
      mine.forEach(function (f) { used[f.id] = true; });

      var speeches = [];
      a.speakers.forEach(function (sid, si) {
        var member = global.Org.get(sid);
        if (!member) return;
        var own = mine.filter(function (f) { return f.ownerId === sid; });
        if (own.length) {
          own.forEach(function (f, fi) {
            speeches.push({ memberId: sid, text: toSpeech(member, f, si + fi), findingId: f.id });
          });
        } else if (sid === a.lead) {
          speeches.push({ memberId: sid, text: pick(member.openers, si) + idleRemark(member, ctx), findingId: null });
        }
      });

      // 主担当が居ない指摘は、その議案のリード役員が代弁する
      mine.forEach(function (f) {
        var covered = speeches.some(function (sp) { return sp.findingId === f.id; });
        if (!covered) {
          var lead = global.Org.get(a.lead);
          speeches.push({ memberId: a.lead, text: toSpeech(lead, f, 3), findingId: f.id });
        }
      });

      return { no: a.no, key: a.key, title: a.title, intro: a.intro, speeches: speeches };
    }).filter(function (a) { return a.speeches.length > 0; });

    return {
      id: S.uid('min'),
      createdAt: new Date().toISOString(),
      month: month,
      headline: Fmt.month(month) + ' 定例役員会議',
      snapshot: {
        revenue: ctx.now.revenue,
        target: ctx.co.targetMonthlyRevenue,
        hourlyRate: ctx.now.hourlyRate,
        hours: ctx.now.hours,
        healthScore: ctx.health.score,
        criticalCount: findings.filter(function (f) { return f.severity === 'critical'; }).length,
        seriousCount: findings.filter(function (f) { return f.severity === 'serious'; }).length
      },
      agenda: agenda,
      decisions: buildDecisions(findings, month),
      ceoBrief: ceoBrief(findings, ctx)
    };
  }

  /** 決議をアクションプランのタスクに変換 */
  function decisionsToTasks(minutes) {
    return minutes.decisions.map(function (d) {
      return {
        id: S.uid('tsk'),
        title: d.text,
        context: d.title,
        assigneeId: d.ownerId,
        due: d.due,
        status: 'open',
        priority: d.no === 1 ? 'high' : d.no === 2 ? 'mid' : 'low',
        source: minutes.headline,
        createdAt: new Date().toISOString()
      };
    });
  }

  global.Boardroom = {
    AGENDA: AGENDA,
    hold: hold,
    decisionsToTasks: decisionsToTasks
  };
})(window);
