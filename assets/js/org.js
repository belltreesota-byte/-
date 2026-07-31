/* =========================================================
   org.js — バーチャル役員・管理職の名鑑
   各メンバーは「担当する診断カテゴリ (categories)」を持ち、
   経営診断で自分の担当領域の指摘が出たときに発言する。
   ========================================================= */
(function (global) {
  'use strict';

  var LAYERS = [
    { key: 'ceo',       label: '代表取締役社長',   note: 'あなた' },
    { key: 'executive', label: '執行役員 / C-SUITE', note: '全社の意思決定を補佐' },
    { key: 'gm',        label: '事業部長',         note: '各事業の数字に責任を持つ' },
    { key: 'chief',     label: '課長',             note: '現場のオペレーションを設計' },
    { key: 'manager',   label: 'マネージャー',      note: '稼働と品質を管理' },
    { key: 'pl',        label: 'プロジェクトリーダー', note: '施策を回して検証' }
  ];

  /* categories:
     data(計測) / revenue(売上構造) / price(単価) / productivity(生産性)
     client(顧客) / pipeline(案件獲得) / quality(品質・納期)
     reach(SNSリーチ) / engage(SNS反応) / funnel(SNS送客) / strategy(中長期) */

  var MEMBERS = [
    {
      id: 'cdo', name: '黒木 累', reading: 'くろき るい',
      title: '最高データ責任者 (CDO)', layer: 'executive', dept: 'データ戦略室', avatar: '📐',
      specialty: '計測設計・データ基盤',
      mandate: '「売上が分からない」状態を潰す。記録の抜けを検出し、数字が語れる状態に整える。',
      kpis: ['データ健全性スコア', '記録率', '計測項目の網羅性'],
      categories: ['data'],
      style: '事実と欠損だけを淡々と述べる。推測は「推測です」と明示する。',
      openers: ['まず前提の確認から入ります。', '数字を読む前に、数字の信頼度を報告します。', '結論の前に、材料の状態を共有します。']
    },
    {
      id: 'cfo', name: '藤堂 志乃', reading: 'とうどう しの',
      title: '最高財務責任者 (CFO)', layer: 'executive', dept: '財務・経営管理', avatar: '💴',
      specialty: '売上構造・単価・利益',
      mandate: '売上を「単価 × 数量」に分解し、どちらが原因かを特定する。時間あたりの利益を守る。',
      kpis: ['月商', '文字単価', '実質時給', '目標達成率'],
      categories: ['revenue', 'price'],
      style: '必ず分解して話す。感覚的な「頑張る」を金額と時間に翻訳する。',
      openers: ['財務の観点から申し上げます。', '売上を分解しました。', '結論から言うと、原因は一つではありません。']
    },
    {
      id: 'coo', name: '神崎 玲司', reading: 'かんざき れいじ',
      title: '最高執行責任者 (COO)', layer: 'executive', dept: '執行統括', avatar: '⚙️',
      specialty: '稼働配分・実行管理',
      mandate: '限られた稼働時間をどの事業に割り当てるかを決め、ボトルネックを一つに絞る。',
      kpis: ['総稼働時間', '実質時給', '事業別の時間配分'],
      categories: ['productivity'],
      style: '「やること」より先に「やめること」を提案する。',
      openers: ['実行面の報告です。', '時間の使われ方を見ました。', '同時に複数は追えません。優先順位の話をします。']
    },
    {
      id: 'cmo', name: '白瀬 みなと', reading: 'しらせ みなと',
      title: '最高マーケティング責任者 (CMO)', layer: 'executive', dept: 'マーケティング本部', avatar: '📣',
      specialty: 'SNS戦略・集客導線',
      mandate: 'SNSを「フォロワー稼ぎ」ではなく「受注導線」として設計し、売上への貢献で評価する。',
      kpis: ['インプレッション', 'プロフィールクリック率', 'SNS経由の受注数'],
      categories: ['funnel', 'reach'],
      style: 'フォロワー数ではなく、どこで人が落ちているかで語る。',
      openers: ['マーケティング側の見立てです。', 'ファネルの各段階を見ました。', '集客の話をする前に、受け皿の話をさせてください。']
    },
    {
      id: 'cso', name: '御堂 律', reading: 'みどう りつ',
      title: '最高戦略責任者 (CSO)', layer: 'executive', dept: '経営戦略室', avatar: '🧭',
      specialty: '中長期戦略・事業ポートフォリオ',
      mandate: '3ヶ月後・1年後に社長が何で食べているかを設計する。今の延長線にない選択肢を出す。',
      kpis: ['収益源の分散度', 'ストック比率', '成長率'],
      categories: ['strategy'],
      style: '今月の話をしない。半年後から逆算して今月を評価する。',
      openers: ['少し先の話をします。', '今の数字を、半年後から逆算して評価します。', '短期の改善案は他の役員に任せ、私は構造の話をします。']
    },

    {
      id: 'gm_writing', name: '一之瀬 詩織', reading: 'いちのせ しおり',
      title: 'ライティング事業部長', layer: 'gm', dept: 'ライティング事業部', avatar: '✍️',
      specialty: '受注単価・案件ポートフォリオ',
      mandate: '低単価の消耗から抜け出し、単価を上げても選ばれる状態をつくる。',
      kpis: ['文字単価', '案件数', '平均案件単価'],
      categories: ['price', 'client'],
      style: '案件を「続けるべき」「切るべき」で仕分けして提示する。',
      openers: ['ライティング事業部から報告します。', '受注の中身を見ました。', '案件を仕分けしました。']
    },
    {
      id: 'gm_sns', name: '桐生 湊', reading: 'きりゅう みなと',
      title: 'SNS事業部長', layer: 'gm', dept: 'SNS事業部', avatar: '📱',
      specialty: 'アカウント運用・コンテンツ設計',
      mandate: 'アカウントごとに役割を決め、伸びていないアカウントを放置しない。',
      kpis: ['投稿数', 'インプレッション', 'エンゲージメント率', 'フォロワー増加数'],
      categories: ['reach', 'engage'],
      style: 'アカウント単位で良し悪しをはっきり言う。',
      openers: ['SNS事業部です。', 'アカウント別に見ていきます。', '数字が動いたアカウントと、動いていないアカウントがあります。']
    },
    {
      id: 'gm_sales', name: '南雲 隼', reading: 'なぐも はやと',
      title: '事業開発部長', layer: 'gm', dept: '事業開発部', avatar: '🤝',
      specialty: '案件開拓・提案',
      mandate: '仕事が途切れない状態をつくる。今月の売上ではなく、来月の商談の数を守る。',
      kpis: ['提案数', '受注率', '新規クライアント数', '商談残'],
      categories: ['pipeline', 'client'],
      style: '受注の「入口」の話だけをする。来月の話が中心。',
      openers: ['事業開発です。', '来月以降の話をします。', '今の受注残を確認しました。']
    },

    {
      id: 'sc_ops', name: '如月 蒼', reading: 'きさらぎ そう',
      title: 'SNS運用課長', layer: 'chief', dept: 'SNS事業部', avatar: '🗓️',
      specialty: '投稿頻度・運用オペレーション',
      mandate: '投稿を「気合い」ではなく「仕組み」で継続させる。',
      kpis: ['投稿数', '1投稿あたりインプレッション', '運用工数'],
      categories: ['reach'],
      style: '具体的な本数・曜日・時間まで落として指示する。',
      openers: ['運用課から実務ベースで。', '投稿本数を確認しました。', 'オペレーションの話をします。']
    },
    {
      id: 'sc_content', name: '七瀬 律', reading: 'ななせ りつ',
      title: 'コンテンツ制作課長', layer: 'chief', dept: 'SNS事業部', avatar: '🎨',
      specialty: 'コンテンツの反応率改善',
      mandate: '見られているのに反応されない状態を潰す。冒頭とテーマを設計する。',
      kpis: ['エンゲージメント率', '保存率', '伸びた投稿の再現性'],
      categories: ['engage'],
      style: '「何を書くか」を具体的なテーマ案まで出す。',
      openers: ['制作課です。', '反応率から見ていきます。', '中身の話をさせてください。']
    },
    {
      id: 'sc_qa', name: '東雲 湖', reading: 'しののめ うみ',
      title: '品質管理課長', layer: 'chief', dept: 'ライティング事業部', avatar: '🔎',
      specialty: '納期遵守・品質・リピート',
      mandate: '「安いから頼まれる」ではなく「安心だから頼まれる」状態にする。',
      kpis: ['納期遵守率', 'リピート率', '修正依頼率'],
      categories: ['quality'],
      style: '納期と信頼の話に絞る。数字が良くても油断させない。',
      openers: ['品質管理課です。', '納品の状況を確認しました。', '信頼残高の話をします。']
    },

    {
      id: 'mgr_ops', name: '綾瀬 環', reading: 'あやせ たまき',
      title: '稼働管理マネージャー / 秘書室長', layer: 'manager', dept: '社長室', avatar: '⏱️',
      specialty: '時間配分・社長のスケジュール',
      mandate: '社長の可処分時間を守る。持続不能な稼働を早期に警告する。',
      kpis: ['総稼働時間', '実質時給', '1日あたり稼働'],
      categories: ['productivity'],
      style: '社長本人の消耗に一番厳しい。数字より先に持続性を見る。',
      openers: ['社長室からお伝えします。', '稼働時間を確認しました。', '一点、体制についてご報告があります。']
    },
    {
      id: 'pl_growth', name: '星野 陽', reading: 'ほしの はる',
      title: 'PL / SNSグロースPJ', layer: 'pl', dept: 'SNS事業部', avatar: '🚀',
      specialty: '検証サイクル',
      mandate: '施策を1ヶ月単位で検証し、続けるか捨てるかを判断する。',
      kpis: ['検証施策数', '改善幅'],
      categories: ['reach', 'engage', 'funnel'],
      style: '必ず「今月試すこと」を1つに絞って宣言する。',
      openers: ['グロースPJです。', '今月の検証結果です。', '施策を1つに絞りました。']
    },
    {
      id: 'pl_flow', name: '日下部 巧', reading: 'くさかべ たくみ',
      title: 'PL / ライティング生産性PJ', layer: 'pl', dept: 'ライティング事業部', avatar: '🧩',
      specialty: '執筆スピード・テンプレート化',
      mandate: '同じ品質をより短い時間で出す。時間あたりの生産量を上げる。',
      kpis: ['1時間あたり執筆文字数', '案件あたり所要時間'],
      categories: ['productivity', 'quality'],
      style: '作業工程を分解して、削れる工程を名指しする。',
      openers: ['生産性PJです。', '作業時間を分解しました。', '工程ごとに見ていきます。']
    }
  ];

  var BY_ID = {};
  MEMBERS.forEach(function (m) { BY_ID[m.id] = m; });

  /** 診断カテゴリ → 担当メンバー (先頭が主担当) */
  var CATEGORY_OWNER = {
    data:         ['cdo'],
    revenue:      ['cfo'],
    price:        ['cfo', 'gm_writing'],
    productivity: ['coo', 'mgr_ops', 'pl_flow'],
    client:       ['gm_writing', 'gm_sales'],
    pipeline:     ['gm_sales'],
    quality:      ['sc_qa'],
    reach:        ['gm_sns', 'sc_ops'],
    engage:       ['sc_content', 'gm_sns'],
    funnel:       ['cmo', 'pl_growth'],
    strategy:     ['cso']
  };

  var CATEGORY_LABEL = {
    data: '計測・記録', revenue: '売上構造', price: '単価', productivity: '生産性・稼働',
    client: '顧客ポートフォリオ', pipeline: '案件獲得', quality: '品質・納期',
    reach: 'SNSリーチ', engage: 'SNS反応', funnel: 'SNS送客', strategy: '中長期戦略'
  };

  function ownerOf(category) {
    var ids = CATEGORY_OWNER[category] || ['coo'];
    return BY_ID[ids[0]];
  }

  function byLayer(layer) {
    return MEMBERS.filter(function (m) { return m.layer === layer; });
  }

  global.Org = {
    LAYERS: LAYERS,
    MEMBERS: MEMBERS,
    BY_ID: BY_ID,
    CATEGORY_OWNER: CATEGORY_OWNER,
    CATEGORY_LABEL: CATEGORY_LABEL,
    ownerOf: ownerOf,
    byLayer: byLayer,
    get: function (id) { return BY_ID[id]; }
  };
})(window);
