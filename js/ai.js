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
  let FOE = null;   // 「よみおまかせ」用：相手の各ラウンドの行動の種類（atk/move/guard/sup/pass）だけ。対象や技名は知らない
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
        const fk = FOE ? FOE[r] : null;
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
        if (fk === 'pass') sc += 0.3;                                 // 相手が何もしない回は反撃されない
        if (fk === 'move') sc -= 0.25;                                // 相手が入れ替える回は狙いがずれるかも
        if (fx.todo) sc -= 0.3;                                      // 一部が未実装の技は少し控えめに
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
        if (FOE) for (let q = r + 1; q < RULES.rounds; q++) if (FOE[q] === 'atk') laterFoeAtk++;
        const defBonus = !atkUse && name !== 'ヒール' ? Math.min(1, laterFoeAtk * 0.4) : 0;
        return defBonus + base + (atkUse ? tu.card.atk * 0.15 : tu.card.cost * 0.2) - (opt.target ? 0.05 : 0);
      }
      case 'move': {
        const f = view.order[opt.a], b = view.order[opt.b];
        const diff = b.hp - f.hp;
        // 前列が弱っていて後列に元気なユニットがいるなら入れ替える
        let sc = diff >= 2 ? 1.6 + diff * 0.3 : -0.6;
        if (FOE && FOE[r] === 'atk' && diff >= 1) sc += 0.6;                 // 相手が攻撃してくる回は、弱った前列を下げる
        return strong(level) ? sc : sc - 0.2;
      }
      case 'guard': {
        // ガードはSPをむだにしやすい（対戦で検証済み）。つよいAIは使わない
        if (level === 'read' && FOE && FOE[r] === 'atk') return 0.6 - (opt.n - 1) * 0.9 - (opt.sp || opt.n || 0) * 0.3;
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

  function foeKinds(game, sideKey) {
    const f = game.sides[R5.other(sideKey)].plan || [];
    return Array.from({ length: RULES.rounds }, (_, r) => (f[r] ? f[r].kind : 'pass'));
  }

  function planTurn(game, sideKey, level, rng) {
    level = level || 'normal'; rng = rng || game.rng;
    FOE = level === 'read' ? foeKinds(game, sideKey) : null;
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

  R5.AI = { planTurn, chooseSupport };
})(typeof globalThis !== 'undefined' ? globalThis : this);
