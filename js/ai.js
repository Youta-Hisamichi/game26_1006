/* 相手AI（と、プレイヤー用の「おまかせ」）
 * level: 'easy' | 'normal' | 'hard'
 *   easy   … 行動の約半分がでたらめ
 *   normal … 期待ダメージ・撃破・回復などを点数化して選ぶ（少しだけ揺らぎ）
 *   hard   … ガードを使わず（SPの無駄になるため）、いどうも状況で使い分ける
 */
(function (root) {
  'use strict';
  const R5 = root.R5;
  const RULES = R5.RULES;
  const strong = (lv) => lv === 'hard' || lv === 'best' || lv === 'read';
  let FOE = null;   // 「よみおまかせ」用：相手プランの『見えている部分』だけ（アイコンと名前の最初の2文字）。対象は知らない
  const EPS = { easy: 0.5, normal: 0.12, hard: 0.02, best: 0, read: 0 };   // best = 「賢いおまかせ」（ミスもゆらぎもなし）

  // 2D6 が need 以上になる確率
  function hitProb(need) {
    let n = 0;
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= need) n++;
    return n / 36;
  }

  /* ---------- しえんユニットの選択 ---------- */
  function chooseSupport(game, sideKey, level, rng) {
    const s = game.sides[sideKey];
    const cands = R5.supportCandidates(s);
    if (!cands.length) return null;
    if (level === 'easy') return cands[Math.floor(rng() * cands.length)].uid;
    const damaged = s.field.some((u) => R5.alive(u) && u.hp < u.maxHp - 1);
    const pref = { 'ブレイク': 5, 'ヒット': 4.6, 'センス': 4, 'パリィ': 3.4, 'クイック': 3.2, 'ヒール': damaged ? 6 : 2 };
    let best = null, bs = -1;
    for (const u of cands) {
      const sc = (pref[u.card.support] || 1) + (level === 'best' || level === 'read' ? 0 : rng() * 0.8);
      if (sc > bs) { bs = sc; best = u; }
    }
    return best.uid;
  }

  /* ---------- 行動の計画 ---------- */
  function scoreOption(game, sideKey, r, opt, view, level) {
    const s = game.sides[sideKey], o = game.sides[R5.other(sideKey)];
    const turnsLeft = RULES.turns - game.turn + 1;
    switch (opt.kind) {
      case 'atk': {
        const att = view.order[opt.from], tgt = o.field[opt.to];
        const sk = att.card.skills[opt.lv - 1], fx = sk.fx || {};
        const m = fx.mods && R5.condOK(game, att, fx.cond, null) ? fx.mods : {};
        const atkv = fx.set ? (fx.set.atk === 'agi' ? att.card.agi + (m.agi || 0) : fx.set.atk) : R5.stat(game, att, 'atk', tgt) + (m.atk || 0);
        const hits = fx.hits || 1;
        const fk = FOE && FOE[r] ? FOE[r].kind : null;
        const dmg = Math.max(0, atkv - 0.7 - (fk === 'guard' ? 1 : 0)) * hits;   // 相手がガードなら通りにくい
        const p = hitProb(R5.stat(game, tgt, 'agi', att) - (m.hit || 0) - R5.stat(game, att, 'hit', tgt));
        let sc = dmg * p * 1.4 + 2.2;
        if (tgt.hp <= dmg / hits) sc += (2 + tgt.card.cost) * p;    // 撃破
        sc += (1 - tgt.hp / tgt.maxHp) * 0.8;                       // 弱った敵を狙う
        for (const op of fx.ops || []) {                            // 追加効果
          if (op.op === 'dmg') sc += (op.n === 'cost' ? att.card.cost : op.n) * 0.6 * (op.at === 'miss' ? 1 - p : 1);
          else if (op.op === 'heal') sc += op.n * 0.4 * (op.who === 'all' ? 2 : 1);
          else if (op.op === 'apFoe') sc += 0.4;
        }
        sc += Math.min(3, (m.def || 0) + (m.red || 0) + (m.allRed || 0)) * 0.25; // 防御系の補正
        sc += (m.agi || 0) > 0 ? 0.1 : 0;
        if (m.ap < 0) sc -= 0.5;
        if (FOE && FOE[r]) {                                          // 見えている2文字から相手の技を絞り込む
          const F = FOE[r];
          if (F.kind === 'atk' && F.cands.length && F.cands.every((c) => c.u === F.cands[0].u) && o.field.indexOf(F.cands[0].u) === opt.to) {
            sc += att.card.agi > F.cands[0].u.card.agi ? 0.9 : 0.3;   // 相手の攻撃役を先に倒せそう
          }
          if (opt.lv === 1 && FOE.some((x, q) => q <= r && x.sense)) sc -= 0.3;                      // 相手のしえんがセンス：通常攻撃は避けられやすい
        }
        if (fk === 'pass') sc += 0.3;                                 // 相手が何もしない回は反撃されない
        if (fk === 'move') sc -= 0.25;                                // 相手が入れ替える回は狙いがずれるかも
        if (fx.na) sc -= 0.3;                                        // 一部がモック範囲外（効果なし）の技は少し控えめに
        sc -= (opt.sp || 0) * 0.85 / Math.max(1, turnsLeft) * 1.3;  // SP節約
        return sc;
      }
      case 'sup': {
        const sup = s.support, name = sup.card.support;
        const tu = view.order[opt.target];
        if (name === 'ヒール') {
          const miss = tu.maxHp - tu.hp;
          return miss >= 2 ? 2.5 + miss : (miss === 1 ? 1.2 : -1);
        }
        // 後でこうげきできるラウンドが残っている場合だけ価値がある
        let later = 0;
        for (let q = r + 1; q < RULES.rounds; q++) if (RULES.roundAgiReq[q] <= tu.card.agi) later++;
        const base = { 'ブレイク': 3.1, 'ヒット': 2.7, 'クイック': 2.6, 'センス': 2.4, 'パリィ': 2.2 }[name] || 1.5;
        const atkUse = ['ブレイク', 'ヒット', 'クイック'].includes(name);
        if (atkUse && (later < 1 || view.atk >= RULES.maxAttacksPerTurn)) return -0.5;
        // 攻撃を受けやすい（ATKが高い）相手に、守りのしえんを。攻撃側にはATKの高いユニットへ
        let laterFoeAtk = 0;
        if (FOE) for (let q = r + 1; q < RULES.rounds; q++) if (FOE[q].kind === 'atk') laterFoeAtk++;
        const defBonus = !atkUse && name !== 'ヒール' ? Math.min(1, laterFoeAtk * 0.4) : 0;
        return defBonus + base + (atkUse ? tu.card.atk * 0.15 : tu.card.cost * 0.2) - (opt.target ? 0.05 : 0);
      }
      case 'move': {
        const f = view.order[opt.a], b = view.order[opt.b];
        const diff = b.hp - f.hp;
        // 前列が弱っていて後列に元気なユニットがいるなら入れ替える
        let sc = diff >= 2 ? 1.6 + diff * 0.3 : -0.6;
        if (FOE && FOE[r].kind === 'atk' && diff >= 1) sc += 0.3 + 0.15 * FOE[r].threat;                 // 相手が攻撃してくる回は、弱った前列を下げる
        return strong(level) ? sc : sc - 0.2;
      }
      case 'guard': {
        // ガードはSPをむだにしやすい（対戦で検証済み）。つよいAIは使わない
        if (level === 'read' && FOE && FOE[r].kind === 'atk') return 0.1 + 0.18 * FOE[r].threat - (opt.n - 1) * 0.9 - (opt.sp || opt.n || 0) * 0.3;
        if (strong(level)) return -9;
        if (opt.n > 1) return -1;
        const budget = view.sp / Math.max(1, turnsLeft);
        const threat = o.field.slice(0, RULES.frontSize).some((u) => R5.alive(u) && u.card.atk >= 3);
        return (budget >= 1 ? 0.5 : -0.4) + (threat ? 0.5 : 0);
      }
      default: return 0.05;
    }
  }

  function pickBest(game, sideKey, r, opts, view, level, rng, filter) {
    let best = null, bs = -Infinity;
    for (const o of opts) {
      if (filter && !filter(o)) continue;
      const sc = scoreOption(game, sideKey, r, o, view, level) + (level === 'best' || level === 'read' ? 0 : rng() * 0.35);
      if (sc > bs) { bs = sc; best = o; }
    }
    return best ? { opt: best, sc: bs } : null;
  }

  // side が行動プランをかくすのに使えるみはりカードの枚数（1行につき1枚）
  function hideCount(game, sideKey) { return R5.bench(game.sides[sideKey]).length; }

  // 相手プランの見える部分（アイコン＋名前の最初の2文字）だけから、各ラウンドの状況を推定する
  function foeInfo(game, sideKey) {
    const fs = game.sides[R5.other(sideKey)], plan = fs.plan || [];
    const supByIcon = {};
    for (const k of Object.keys(R5.SUPPORTS)) supByIcon[R5.SUPPORTS[k].icon] = k;
    return Array.from({ length: RULES.rounds }, (_, r) => {
      if (!plan[r]) return { kind: 'pass', cands: [], threat: 0 };
      const d = R5.describeAction(game, R5.other(sideKey), plan[r], r);   // 画面に出る情報
      const p2 = r < hideCount(game, R5.other(sideKey)) ? d.short.slice(0, 2) : d.short;   // みはりカードが足りない行は全部見える
      if (d.icon === '⚔') {
        const cands = [];
        for (const u of fs.field) if (R5.alive(u)) u.card.skills.forEach((sk, i) => { if (sk.name.startsWith(p2)) cands.push({ u, lv: i + 1, sk }); });
        const threat = cands.length ? Math.max(...cands.map((c) => c.u.card.atk + (c.sk.fx && c.sk.fx.mods && c.sk.fx.mods.atk || 0))) : 3;
        return { kind: 'atk', cands, threat };
      }
      if (d.icon === '↔') return { kind: 'move', cands: [], threat: 0 };
      if (d.icon === '🛡') return { kind: 'guard', cands: [], threat: 0 };
      if (supByIcon[d.icon]) return { kind: 'sup', sup: supByIcon[d.icon], sense: supByIcon[d.icon] === 'センス', cands: [], threat: 0 };
      return { kind: 'pass', cands: [], threat: 0 };
    });
  }

  function planTurn(game, sideKey, level, rng) {
    level = level || 'normal'; rng = rng || game.rng;
    FOE = level === 'read' ? foeInfo(game, sideKey) : null;
    const eps = EPS[level] != null ? EPS[level] : EPS.normal;
    R5.clearPlan(game, sideKey);
    for (let r = 0; r < RULES.rounds; r++) {
      const opts = R5.listOptions(game, sideKey, r);
      const view = R5.planView(game.sides[sideKey], r);
      let pick;
      if (rng() < eps) {
        const nonPass = opts.filter((o) => o.kind !== 'pass');
        const pool = nonPass.length ? nonPass : opts;
        pick = pool[Math.floor(rng() * pool.length)];
      } else {
        pick = pickBest(game, sideKey, r, opts, view, level, rng).opt;
      }
      R5.setPlan(game, sideKey, r, pick.key);
    }
    FOE = null;
  }

  R5.AI = { planTurn, chooseSupport, hideCount };
})(typeof globalThis !== 'undefined' ? globalThis : this);
