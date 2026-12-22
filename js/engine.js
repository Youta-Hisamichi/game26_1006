/* 5Round ゲームエンジン（画面に依存しない純粋なロジック）
 *
 * 流れ: createGame → [setSupport / setPlan で5ラウンド分の行動を計画] → startBattle
 *       → playRound を5回（1ターン） → 次ターンの計画… → 5ターンで終了
 *
 * 画面側は playRound が返す steps（ログ行・演出イベント・盤面スナップショット）を順に再生するだけ。
 * 元の R5.html は画面とロジックが混在していたため、ここで全面的に切り出して書き直している。
 */
(function (root) {
  'use strict';
  const R5 = (root.R5 = root.R5 || {});
  const RULES = R5.RULES;
  const other = (k) => (k === 'me' ? 'enemy' : 'me');
  const WHO = { me: 'あなた', enemy: '相手' };

  /* ---------- 乱数 ---------- */
  function makeRng(seed) { // テスト用の再現可能な乱数（mulberry32）
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* ---------- 編成ヘルパー ---------- */
  const costOf = (ids) => ids.reduce((s, id) => s + R5.CARDS[id].cost, 0);

  // 12枚のランダムデッキ
  function randomDeck(rng) {
    return shuffle(R5.CARDS.map((c) => c.id), rng).slice(0, RULES.deckSize);
  }

  // デッキから「コスト上限内で強い5枚」を選び、前列2＋後列3に並べる
  function autoField(deck, rng, level) {
    const cards = deck.map((id) => R5.CARDS[id]);
    let best = null, bestScore = -1;
    const tries = level === 'easy' ? 1 : 60;
    for (let t = 0; t < tries; t++) {
      const pick = shuffle(cards, rng).slice(0, RULES.fieldSize);
      const cost = pick.reduce((s, c) => s + c.cost, 0);
      if (cost > RULES.costLimit) continue;
      const score = pick.reduce((s, c) => s + c.hp * 0.6 + c.atk * 1.2 + c.agi * 0.5, 0) + cost * 0.3;
      if (score > bestScore) { bestScore = score; best = pick; }
    }
    if (!best) { // 念のため: 安い順
      best = cards.slice().sort((a, b) => a.cost - b.cost).slice(0, RULES.fieldSize);
    }
    return orderField(best.map((c) => c.id));
  }

  // 前列にはAGIが高く丈夫なユニットを置く
  function orderField(ids) {
    const s = (id) => { const c = R5.CARDS[id]; return c.agi * 2 + c.hp * 0.5 + c.atk; };
    const sorted = ids.slice().sort((a, b) => s(b) - s(a));
    return sorted;
  }

  /* ---------- ゲーム生成 ---------- */
  function makeSide(key, cfg) {
    const units = cfg.deck.map((cid, i) => {
      const card = R5.CARDS[cid];
      return { uid: key[0] + i, side: key, card, hp: card.hp, maxHp: card.hp, dead: false, used: false,
        rm: {}, rmCarry: null, moved: false, fired: {}, indUsed: 0, shieldUsed: 0,
        fl: {}, perm: {}, ghost: false, gone: false };
    });
    const taken = new Set();
    const field = cfg.field.map((cid) => {
      const u = units.find((x) => x.card.id === cid && !taken.has(x.uid));
      if (!u) throw new Error('field card not in deck: ' + cid);
      taken.add(u.uid);
      return u;
    });
    return {
      key, units, field,
      AP: RULES.startAP, SP: RULES.startSP,
      support: null,
      plan: new Array(RULES.rounds).fill(null),
      roundDef: 0, rAllRed: 0,
    };
  }

  function createGame(cfg) {
    for (const k of ['me', 'enemy']) {
      const c = cfg[k];
      if (c.deck.length !== RULES.deckSize) throw new Error(k + ' deck must have ' + RULES.deckSize + ' cards');
      if (c.field.length !== RULES.fieldSize) throw new Error(k + ' field must have ' + RULES.fieldSize + ' cards');
      if (costOf(c.field) > RULES.costLimit) throw new Error(k + ' cost over limit');
    }
    return {
      turn: 1, round: 0, phase: 'plan', over: false, result: null,
      opts: Object.assign({ strictAP: true }, cfg.options || {}),
      discard: [], uidSeq: 0, preLines: null,
      pool: R5.CARDS.map((c) => c.id).filter((id) => !cfg.me.deck.includes(id) && !cfg.enemy.deck.includes(id)),
      rng: cfg.rng || Math.random,
      sides: { me: makeSide('me', cfg.me), enemy: makeSide('enemy', cfg.enemy) },
    };
  }

  /* ---------- 参照 ---------- */
  const alive = (u) => !!u && !u.dead && u.hp > 0;
  const aliveCount = (side) => side.field.filter(alive).length;
  const bench = (side) => side.units.filter((u) => !side.field.includes(u) && !u.used && !u.gone && u !== side.support);
  const supportCandidates = (side) => bench(side);

  /* ---------- 技・特性（効果の計算） ---------- */
  const hasAttr = (card, a) => card.attr.split('/').includes(a);
  const sideOf = (game, u) => game.sides[u.side];
  const foeOf = (game, u) => game.sides[other(u.side)];
  const fieldAlive = (side) => side.field.filter(alive);
  const fieldAll = (side) => side.field.filter((u) => !u.ghost); // したい（死亡）も属性は残る
  const clampAP = (n) => Math.max(1, Math.min(RULES.maxAP, n));
  const lnTo = (st, cls, text) => st.lines.push({ cls, text });
  const hpRatio = (u) => u.hp / u.maxHp;
  const deadCount = (game) => ['me', 'enemy'].reduce((t, k) => t + game.sides[k].field.filter((u) => u.dead && !u.ghost).length, 0);
  const attrCount = (side, a) => fieldAll(side).filter((x) => hasAttr(x.card, a)).length;

  // 条件（技の cond、特性の if）。opp は「いま向き合っている相手ユニット」
  function condOK(game, u, c, opp) {
    if (!c) return true;
    const me = sideOf(game, u);
    if (c.round != null && game.round + 1 !== c.round) return false;
    if (c.turnGE != null && game.turn < c.turnGE) return false;
    if (c.even && (game.round + 1) % 2 !== 0) return false;
    if (c.allies && attrCount(me, c.allies[0]) < c.allies[1]) return false;
    if (c.bothAttr && attrCount(game.sides.me, c.bothAttr[0]) + attrCount(game.sides.enemy, c.bothAttr[0]) < c.bothAttr[1]) return false;
    if (c.spMin != null && me.SP < c.spMin) return false;
    if (c.oppCostLE != null && !(opp && opp.card.cost <= c.oppCostLE)) return false;
    if (c.agiHigher && !(opp && stat(game, u, 'agi') > stat(game, opp, 'agi'))) return false;
    return true;
  }
  // 能力値 = カードの値 + このラウンドの補正 + 恒久の補正 + クイック + 特性による補正
  function stat(game, u, key, opp) {
    let v = (key === 'cost' || key === 'atk' || key === 'agi' ? u.card[key] : 0) + ((u.rm && u.rm[key]) || 0) + ((u.perm && u.perm[key]) || 0);
    if (u.fl && u.fl.quick && (key === 'agi' || key === 'hit' || key === 'ct')) v += 1;
    const p = u.card.passive;
    if (p && p.mods) {
      for (const m of p.mods) {
        if (m[key] == null || !condOK(game, u, m.if, opp)) continue;
        v += m[key] === 'cost' ? u.card.cost : m[key];
      }
    }
    return v;
  }
  function addRm(u, mods) {
    for (const k of Object.keys(mods)) {
      if (k === 'ap' || k === 'allRed') continue;
      u.rm[k] = (u.rm[k] || 0) + mods[k];
    }
  }
  // r ラウンド目の条件で能力値を見る（計画時のAGIチェック用）
  function withRound(game, r, fn) {
    const sr = game.round; game.round = r;
    try { return fn(); } finally { game.round = sr; }
  }

  function trigCond(game, u, c, ctx) {
    c = c || {};
    if (!condOK(game, u, c, ctx.opp)) return false;
    if (c.partnerAttr && !(ctx.partner && hasAttr(ctx.partner.card, c.partnerAttr))) return false;
    if (c.toBack && !ctx.toBack) return false;
    if (c.toFront && !ctx.toFront) return false;
    if (c.hpLE != null && !(u.hp <= c.hpLE)) return false;
    if (c.deadNotAttr && c.deadNotAttr.some((a) => hasAttr(ctx.dead.card, a))) return false;
    return true;
  }
  // 特性のきっかけ（evade/death/anyDeath/damaged/move/hit/crit/start）
  function* fire(game, u, evt, ctx, st) {
    const p = u.card.passive;
    if (!p || !p.trig || (evt !== 'death' && !alive(u))) return;
    for (let i = 0; i < p.trig.length; i++) {
      const t = p.trig[i];
      if (t.on !== evt || !trigCond(game, u, t.if, ctx)) continue;
      if (t.once) {
        const key = i + ':' + (t.once === 'turn' ? game.turn : 0);
        if (u.fired[key]) continue;
        u.fired[key] = 1;
      }
      for (const op of t.ops) yield* runOp(game, u, op, Object.assign({ passive: true }, ctx), st);
    }
  }

  function healUnit(game, t, n, st, src) {
    if (!alive(t) || n <= 0) return;
    const before = t.hp;
    t.hp = Math.min(t.maxHp, t.hp + n);
    if (t.hp === before) return;
    lnTo(st, 'heal', `${src}：${t.card.name}のHPが ${t.hp - before} 回復！（HP${t.hp}/${t.maxHp}）`);
    st.fx.push({ t: 'heal', uid: t.uid, amount: t.hp - before });
  }
  function healTargets(game, u, who) {
    const s = sideOf(game, u);
    if (who === 'self') return [u];
    if (who === 'all') return fieldAlive(s);
    let pool = fieldAlive(s);
    if (who.startsWith('attr:')) pool = pool.filter((x) => hasAttr(x.card, who.slice(5)));
    pool = pool.filter((x) => x.hp < x.maxHp).sort((a, b) => hpRatio(a) - hpRatio(b));
    return pool.slice(0, 1);
  }

  /* ---------- みはり台・捨て札 ---------- */
  function discardUnit(game, side, u, st, why) {
    u.gone = true; game.discard.push(u);
    lnTo(st, 'note', `${why}：${WHO[side.key]}のみはり「${u.card.name}」を破棄した`);
    checkLich(game, st);
  }
  // 自動で選ぶとき：相手のみはりは裏向きなのでランダム、自分のは弱いものから
  function pickWatch(game, side, foe) {
    const list = bench(side);
    if (!list.length) return null;
    if (foe) return list[Math.floor(game.rng() * list.length)];
    return list.slice().sort((a, b) => a.card.cost - b.card.cost)[0];
  }
  // 人間の操作が必要な選択。ふつうは undefined を返す（自動で決める）。
  // game.interactive のとき、人間側の選択は呼び出し元（画面）へ yield して答えを待つ
  function* choose(game, st, sideKey, spec) {
    if (game.interactive && game.human === sideKey && spec.candidates.length) {
      if (st && st.flush) st.flush(); // ここまでの出来事を先に再生させる
      const ans = yield spec;
      if (ans !== undefined) return ans;
    }
    return undefined;
  }
  // みはりを1体破棄する対象を決める。who: own | foe | any。戻り値 { side, unit } か null
  function* pickDiscard(game, st, s, who, why, optional) {
    const o = game.sides[other(s.key)];
    if (who !== 'foe') {
      const own = bench(s);
      if (own.length || (who === 'any' && bench(o).length)) {
        const cands = own.map((w) => ({ uid: w.uid, card: w.card }));
        if (who === 'any' && bench(o).length) cands.push({ uid: 'foe', label: '相手のみはり（裏向き・ランダム）' });
        const ans = yield* choose(game, st, s.key, { kind: 'discard', title: 'みはりを破棄する', desc: why, candidates: cands, allowSkip: !!optional });
        if (ans === null) return null;
        if (ans === 'foe') { const w = pickWatch(game, o, true); return w ? { side: o, unit: w } : null; }
        if (ans !== undefined) { const w = own.find((x) => x.uid === ans); if (w) return { side: s, unit: w }; }
      }
      // 自動：「てき・味方」なら相手を優先
      if (who === 'any') { const w = pickWatch(game, o, true) || pickWatch(game, s, false); return w ? { side: bench(o).includes(w) ? o : s, unit: w } : null; }
      const w = pickWatch(game, s, false);
      return w ? { side: s, unit: w } : null;
    }
    const w = pickWatch(game, o, true);
    return w ? { side: o, unit: w } : null;
  }
  function* addWatch(game, side, u, st, why) {
    u.side = side.key; u.gone = false; u.used = false;
    u.uid = side.key[0] + 'w' + (game.uidSeq++);
    side.units.push(u);
    lnTo(st, 'sup', `${why}：${WHO[side.key]}のみはりに「${u.card.name}」が加わった`);
    // みはり台は最大7体。あふれたら破棄（人間は選べる）
    while (bench(side).length + (side.support ? 1 : 0) > RULES.watchMax) {
      const d = yield* pickDiscard(game, st, side, 'own', 'みはり台が満員です。破棄するみはりを選んでください', false);
      if (!d) break;
      discardUnit(game, d.side, d.unit, st, 'みはり台が満員');
    }
  }
  function checkLich(game, st) {
    for (const k of ['me', 'enemy']) for (const u of game.sides[k].field) {
      const p = u.card.passive;
      if (!p || !p.lich || u.lichOn || !alive(u)) continue;
      if (deadCount(game) + game.discard.length >= p.lich) {
        u.lichOn = true; u.perm = { atk: 2, def: 2 };
        lnTo(st, 'sup', `${u.card.name}の特性：したい・すて札が${p.lich}体以上！ ATK、DEF+2（ゲーム終了まで）`);
      }
    }
  }

  // 間接ダメージ（こうげきの命中以外で受けるダメージ。DEFは関係なし）
  function* indirectDamage(game, t, n, st, src) {
    if (!alive(t) || n <= 0) return;
    if (t.fl.sense) { t.fl.sense = 0; lnTo(st, 'miss', `${src}：${t.card.name}は「センス」で間接ダメージを回避した！`); st.fx.push({ t: 'miss', uid: t.uid }); return; }
    if (t.rm.noInd) { lnTo(st, 'note', `${src}：${t.card.name}は間接ダメージを受けない`); return; }
    const p = t.card.passive;
    if (p && p.indRed && t.indUsed < p.indRed.perTurn) {
      t.indUsed++; n -= p.indRed.n;
      lnTo(st, 'note', `${t.card.name}の特性：間接ダメージ-${p.indRed.n}`);
    }
    if (n <= 0) return;
    t.hp -= n;
    lnTo(st, 'dmg', `${src}：${t.card.name}に間接ダメージ <b class="dmg-n">${n}</b>`);
    st.fx.push({ t: 'dmg', uid: t.uid, amount: n, crit: false, ind: true });
    if (t.hp <= 0) yield* kill(game, sideOf(game, t), t, st);
    else yield* fire(game, t, 'damaged', {}, st);
  }

  // 技・特性の追加効果 1つぶんを実行
  function* runOp(game, u, op, ctx, st) {
    const s = sideOf(game, u), o = foeOf(game, u);
    const src = ctx.passive ? `${u.card.name}の特性` : `${u.card.name}の技`;
    switch (op.op) {
      case 'sp': {
        let n = op.n;
        if (op.syncAttr) n = Math.max(1, attrCount(s, op.syncAttr) - 1);
        s.SP += n;
        lnTo(st, 'sup', `${src}：SPマーカーを${n}つ得た（SP${s.SP}）`);
        break;
      }
      case 'apFoe':
        o.AP = clampAP(o.AP + op.n);
        lnTo(st, 'note', `${src}：${WHO[o.key]}のAP上限${op.n > 0 ? '+' : ''}${op.n}（AP${o.AP}）`);
        break;
      case 'heal':
        for (const t of healTargets(game, u, op.who)) healUnit(game, t, op.n, st, src);
        break;
      case 'dmg': {
        let n = op.n;
        if (n === 'cost') n = stat(game, u, 'cost');
        else if (n === 'watchAttr') n = bench(s).filter((x) => hasAttr(x.card, op.attr)).length; // 味方みはりの数（相手に公開）
        let ts = [];
        if (op.to === 'target') ts = [ctx.tgt];
        else if (op.to === 'foeFront') ts = o.field.slice(0, RULES.frontSize);
        else if (op.to === 'foeBack') ts = o.field.slice(RULES.frontSize);
        else if (op.to === 'foeAll') ts = o.field.slice();
        else if (op.to === 'foeAcross') { const i = s.field.indexOf(u); ts = i >= 0 && i < RULES.frontSize ? [o.field[i]] : []; }
        else if (op.to.startsWith('foeNonAttr:')) ts = fieldAlive(o).filter((x) => !hasAttr(x.card, op.to.slice(11)));
        if (op.n === 'watchAttr') lnTo(st, 'note', `${src}：みはり「${op.attr}」${n}体を公開`);
        for (const t of ts) yield* indirectDamage(game, t, n, st, src);
        break;
      }
      case 'swap': {
        const i = s.field.indexOf(u), j = 1 - i;
        if (i < 0 || i >= RULES.frontSize || !alive(s.field[j])) break;
        const v = s.field[j];
        s.field[i] = v; s.field[j] = u;
        lnTo(st, 'move', `${src}：${u.card.name}と${v.card.name}が入れ替わった`);
        st.fx.push({ t: 'move', side: u.side, a: u.uid, b: v.uid });
        break;
      }
      case 'self': addRm(u, op.mods || {}); if (op.noInd) u.rm.noInd = true; break;
      case 'allies':
        for (const x of fieldAlive(s)) if (hasAttr(x.card, op.attr)) addRm(x, op.mods);
        break;
      case 'discard': { // who: own | foe | any（anyは相手を優先）
        let done = 0;
        for (let i = 0; i < op.n; i++) {
          const d = yield* pickDiscard(game, st, s, op.who, `${src}：破棄するみはりを選んでください`, op.who === 'own');
          if (!d) break;
          discardUnit(game, d.side, d.unit, st, src); done++;
        }
        if (done && op.then) for (const t of op.then) yield* runOp(game, u, t, ctx, st);
        ctx.discarded = (ctx.discarded || 0) + done;
        break;
      }
      case 'steal':
        for (let i = 0; i < op.n; i++) {
          const w = pickWatch(game, o, true);
          if (!w) break;
          o.units.splice(o.units.indexOf(w), 1);
          yield* addWatch(game, s, w, st, `${src}：相手のみはり「${w.card.name}」をうばった`);
        }
        break;
      case 'gain': { // 未使用ユニット置き場からみはりを得る
        for (let i = 0; i < op.n && game.pool.length; i++) {
          const id = game.pool.splice(Math.floor(game.rng() * game.pool.length), 1)[0];
          const card = R5.CARDS[id];
          const nu = { uid: 'x', side: s.key, card, hp: card.hp, maxHp: card.hp, dead: false, used: false, rm: {}, rmCarry: null, moved: false, fired: {}, indUsed: 0, shieldUsed: 0, fl: {}, perm: {} };
          yield* addWatch(game, s, nu, st, src);
        }
        break;
      }
      case 'revive': { // 「したい」1体をHP1にする
        const t = fieldAll(s).filter((x) => x.dead).sort((a, b) => b.card.cost - a.card.cost)[0];
        if (!t) break;
        t.dead = false; t.hp = 1;
        lnTo(st, 'heal', `${src}：${t.card.name}がHP1でよみがえった！`);
        st.fx.push({ t: 'heal', uid: t.uid, amount: 1 });
        break;
      }
      case 'bonusAttack':
        if (!ctx.noChain && alive(u) && alive(ctx.tgt)) {
          const sk = u.card.skills[op.skill - 1];
          lnTo(st, 'atk', `${src}：SPを使わず「${sk.name}」で追撃！`);
          for (const x of (sk.fx.ops || [])) if (x.at === 'use') yield* runOp(game, u, x, { tgt: ctx.tgt }, st);
          yield* strike(game, u.side, u, ctx.tgt, sk, st, { noChain: true });
        }
        break;
    }
  }

  /* ---------- 計画（プランニング） ---------- */
  function spCostOf(unit, lv) {
    const sk = unit.card.skills[lv - 1];
    let sp = sk.sp;
    if (sk.fx.spDiscount && unit.hp <= sk.fx.spDiscount.hpLE) sp -= sk.fx.spDiscount.n;
    return Math.max(0, sp);
  }
  function actionCost(a) {
    if (!a) return 0;
    if (a.kind === 'atk') return a.sp || 0;
    if (a.kind === 'guard') return a.n;
    return 0;
  }
  // r ラウンド目の直前までの計画を反映した「想定盤面」
  function planView(side, upto) {
    const order = side.field.slice();
    let sp = side.SP, atk = 0, sup = false;
    for (let i = 0; i < upto; i++) {
      const a = side.plan[i];
      if (!a) continue;
      sp -= actionCost(a);
      if (a.kind === 'atk') atk++;
      if (a.kind === 'sup') sup = true;
      if (a.kind === 'move') { const t = order[a.a]; order[a.a] = order[a.b]; order[a.b] = t; }
    }
    return { order, sp, atk, sup };
  }

  function actionKey(a) {
    switch (a.kind) {
      case 'atk': return 'atk:' + a.from + ':' + a.to + ':' + a.lv;
      case 'guard': return 'guard:' + a.n;
      case 'move': return 'move:' + a.a + ':' + a.b;
      case 'sup': return 'sup:' + a.target;
      default: return 'pass';
    }
  }
  const mk = (o) => { o.key = actionKey(o); return o; };

  function apNeeded(game, unit, lv) {
    if (lv === 1) return game.opts.strictAP ? unit.card.skills[0].ap : 1;
    return unit.card.skills[lv - 1].ap;
  }

  // その時点で選べる行動の一覧
  function listOptions(game, sideKey, r) {
    const s = game.sides[sideKey], o = game.sides[other(sideKey)];
    const v = planView(s, r);
    const out = [mk({ kind: 'pass' })];

    if (v.atk < RULES.maxAttacksPerTurn) {
      const req = RULES.roundAgiReq[r];
      for (let from = 0; from < RULES.frontSize; from++) {
        const u = v.order[from];
        if (!alive(u)) continue;
        const baseAgi = withRound(game, r, () => stat(game, u, 'agi'));
        for (let to = 0; to < RULES.frontSize; to++) {
          if (!alive(o.field[to])) continue;
          for (let lv = 1; lv <= 3; lv++) {
            if (s.AP < apNeeded(game, u, lv)) continue;
            const fxm = u.card.skills[lv - 1].fx;
            const bonusAgi = fxm.mods && withRound(game, r, () => condOK(game, u, fxm.cond, null)) ? (fxm.mods.agi || 0) : 0;
            if (baseAgi + bonusAgi < req) continue; // AGIチェックは技の効果も含めた値で見る
            const sp = spCostOf(u, lv);
            if (v.sp < sp) continue;
            const opt = mk({ kind: 'atk', from, to, lv });
            opt.sp = sp;
            out.push(opt);
          }
        }
      }
    }
    for (let n = 1; n <= v.sp; n++) out.push(mk({ kind: 'guard', n }));
    for (let a = 0; a < RULES.frontSize; a++) {
      for (let b = RULES.frontSize; b < RULES.fieldSize; b++) {
        if (alive(v.order[a]) && alive(v.order[b])) out.push(mk({ kind: 'move', a, b }));
      }
    }
    if (s.support && !v.sup) {
      for (let t = 0; t < RULES.frontSize; t++) if (alive(v.order[t])) out.push(mk({ kind: 'sup', target: t }));
    }
    return out;
  }

  // 後続の計画が成り立たなくなったものを取り消す
  function validatePlan(game, sideKey) {
    const s = game.sides[sideKey];
    for (let r = 0; r < RULES.rounds; r++) {
      if (!s.plan[r]) continue;
      if (!listOptions(game, sideKey, r).some((o) => o.key === s.plan[r].key)) s.plan[r] = null;
    }
  }
  // key が null なら取り消し。成功すれば true
  function setPlan(game, sideKey, r, key) {
    if (game.phase !== 'plan') return false;
    const s = game.sides[sideKey];
    if (key == null) { s.plan[r] = null; validatePlan(game, sideKey); return true; }
    const opt = listOptions(game, sideKey, r).find((o) => o.key === key);
    if (!opt) return false;
    s.plan[r] = opt;
    validatePlan(game, sideKey);
    return true;
  }
  function clearPlan(game, sideKey) {
    game.sides[sideKey].plan = new Array(RULES.rounds).fill(null);
  }
  function planComplete(game, sideKey) { return game.sides[sideKey].plan.every(Boolean); }
  function planSpend(side) { return side.plan.reduce((s, a) => s + actionCost(a), 0); }

  // しえんユニットの選択（控えから。null で取り消し）
  function setSupport(game, sideKey, uid) {
    if (game.phase !== 'plan') return false;
    const s = game.sides[sideKey];
    if (uid == null) { s.support = null; }
    else {
      const u = supportCandidates(s).find((x) => x.uid === uid) || (s.support && s.support.uid === uid ? s.support : null);
      if (!u) return false;
      s.support = u;
    }
    // しえんの種類が変わるので、しえんの計画は全部取り消す
    s.plan = s.plan.map((a) => (a && a.kind === 'sup' ? null : a));
    validatePlan(game, sideKey);
    return true;
  }

  /* ---------- 表示用の説明文 ---------- */
  const SLOT = R5.SLOT_NAMES;
  function describeAction(game, sideKey, a, r) {
    const s = game.sides[sideKey], o = game.sides[other(sideKey)];
    const order = r == null ? s.field : planView(s, r).order;
    const nm = (u) => (u ? u.card.name : '？');
    switch (a.kind) {
      case 'atk': {
        const sk = order[a.from] ? order[a.from].card.skills[a.lv - 1] : null;
        const nmSk = sk ? sk.name : 'こうげき' + a.lv;
        return { icon: '⚔', short: nmSk, title: nmSk, skill: sk,
          detail: `${SLOT[sideKey][a.from]}（${nm(order[a.from])}）→ ${SLOT[other(sideKey)][a.to]}（${nm(o.field[a.to])}）`,
          route: `${SLOT[sideKey][a.from]}→${SLOT[other(sideKey)][a.to]}` };
      }
      case 'guard':
        return { icon: '🛡', short: 'ガード×' + a.n, title: 'ガード', detail: `防御+${a.n}（SP${a.n}消費）`, route: '' };
      case 'move':
        return { icon: '↔', short: 'いどう', title: 'いどう',
          detail: `${SLOT[sideKey][a.a]}（${nm(order[a.a])}）⇄ ${SLOT[sideKey][a.b]}（${nm(order[a.b])}）`,
          route: `${SLOT[sideKey][a.a]}⇄${SLOT[sideKey][a.b]}` };
      case 'sup': {
        const sup = s.support;
        const name = sup ? sup.card.support : '';
        return { icon: R5.SUPPORTS[name].icon, short: 'しえん ' + name, title: `しえん ${name}`,
          detail: `${sup.card.name}の${name}を ${SLOT[sideKey][a.target]}（${nm(order[a.target])}）に`, route: SLOT[sideKey][a.target] };
      }
      default:
        return { icon: '…', short: 'なにもしない', title: 'なにもしない', detail: '様子を見る（SP消費なし）', route: '' };
    }
  }

  /* ---------- 戦闘 ---------- */
  const FLAG_KEYS = ['sense', 'hit', 'brk', 'parry', 'quick'];
  function sideFlags(s) { // 画面表示用：味方の誰かがその「しえん」効果を持っているか
    const f = {};
    for (const k of FLAG_KEYS) f[k] = s.field.some((u) => alive(u) && u.fl[k]);
    return f;
  }
  function snapshot(game) {
    const side = (s) => ({
      AP: s.AP, SP: s.SP, flags: sideFlags(s),
      support: s.support ? s.support.uid : null,
      watch: bench(s).length + (s.support ? 1 : 0),
      field: s.field.map((u) => ({ uid: u.uid, cardId: u.card.id, hp: u.hp, maxHp: u.maxHp, dead: u.dead, ghost: !!u.ghost, fl: Object.assign({}, u.fl) })),
    });
    return { turn: game.turn, round: game.round, me: side(game.sides.me), enemy: side(game.sides.enemy) };
  }

  function startBattle(game) {
    if (game.phase !== 'plan') return false;
    for (const k of ['me', 'enemy']) {
      const s = game.sides[k];
      s.plan = s.plan.map((a) => a || mk({ kind: 'pass' }));
      s.SP -= planSpend(s); // SP は計画の確定時に置く（使われなかった分は、こうげきの処理で戻る）
      if (s.SP < 0) throw new Error('SP underflow');
      s.roundDef = 0; s.rAllRed = 0;
      for (const u of s.units) { u.rm = {}; u.rmCarry = null; u.moved = false; }
    }
    game.phase = 'battle';
    game.round = 0;
    // ゲーム開始時の特性（味方の属性がそろっているとSPマーカー、など）
    if (game.turn === 1) {
      const st = { lines: [], fx: [] };
      for (const k of ['me', 'enemy']) for (const u of game.sides[k].field.slice()) runSync(fire(game, u, 'start', {}, st));
      game.preLines = st.lines;
    }
    return true;
  }

  const PRIORITY = { guard: 0, pass: 0, move: 1, sup: 2, atk: 3 };
  const d6 = (game) => Math.floor(game.rng() * 6) + 1;

  function agiOf(game, s, a) {
    if (a.kind === 'atk') return a.res && alive(a.res.u) ? stat(game, a.res.u, 'agi') : -1;
    if (a.kind === 'sup') return s.support ? s.support.card.agi : -1;
    return -1;
  }

  // 1ラウンドぶん実行し、再生用の steps を返す
  function* playRoundGen(game, steps) {
    if (game.phase !== 'battle') throw new Error('not in battle phase');
    const r = game.round;
    const S = game.sides;
    const mkStep = () => {
      const st = { lines: [], fx: [], snap: null };
      st.flush = () => { // 選択を待つ前に、ここまでの分を1つの再生ステップとして切り出す
        if (!st.lines.length && !st.fx.length) return;
        steps.push({ lines: st.lines, fx: st.fx, snap: snapshot(game) });
        st.lines = []; st.fx = [];
      };
      return st;
    };
    const finish = (st) => { st.snap = snapshot(game); steps.push(st); };
    const ln = (st, cls, text) => st.lines.push({ cls, text });

    /* --- 宣言 --- */
    const acts = { me: S.me.plan[r], enemy: S.enemy.plan[r] };
    let st = mkStep();
    ln(st, 'head', `━ ${game.turn}ターン目 ${r + 1}ラウンド目 ━`);
    if (game.preLines) { for (const l of game.preLines) st.lines.push(l); game.preLines = null; }
    for (const k of ['me', 'enemy']) { // ラウンドごとの補正をリセット（「次のラウンド終了まで」の分は持ち越し）
      S[k].rAllRed = 0;
      for (const u of S[k].units) { u.rm = u.rmCarry || {}; u.rmCarry = null; u.moved = false; }
    }
    for (const k of ['me', 'enemy']) {
      const d = describeAction(game, k, acts[k], null);
      ln(st, 'decl-' + k, `${WHO[k]}：${d.icon} ${d.title}　${d.detail}`);
      S[k].roundDef = acts[k].kind === 'guard' ? acts[k].n : 0;
      st.fx.push({ t: 'declare', side: k, round: r, action: acts[k], desc: d });
    }
    for (const k of ['me', 'enemy']) if (acts[k].kind === 'atk') yield* declareAttack(game, k, acts[k], st);

    // 実行順：ガード→いどう→しえん→こうげき。同順なら AGI（同値は2D6）
    let order = ['me', 'enemy'];
    const pm = PRIORITY[acts.me.kind], pe = PRIORITY[acts.enemy.kind];
    if (pm !== pe) {
      order = pm < pe ? ['me', 'enemy'] : ['enemy', 'me'];
    } else if (acts.me.kind === 'atk' || acts.me.kind === 'sup') {
      const am = agiOf(game, S.me, acts.me), ae = agiOf(game, S.enemy, acts.enemy);
      let msg = `${acts.me.kind === 'atk' ? 'こうげき' : 'しえん'}が重なったので AGI で先行を決定（あなた${am} / 相手${ae}）`;
      if (am === ae) {
        let x, y;
        do { x = d6(game) + d6(game); y = d6(game) + d6(game); } while (x === y);
        msg += `　同値のため2D6：${x} 対 ${y}`;
        order = x > y ? ['me', 'enemy'] : ['enemy', 'me'];
      } else {
        order = am > ae ? ['me', 'enemy'] : ['enemy', 'me'];
      }
      ln(st, 'note', msg + `　→ ${WHO[order[0]]}が先行`);
    }
    finish(st);

    /* --- 各行動 --- */
    for (const k of order) {
      if (game.over) break;
      st = mkStep();
      yield* execute(game, k, acts[k], st);
      finish(st);
      checkWipeout(game, steps);
    }

    /* --- ラウンド終了時 --- */
    if (!game.over) {
      st = mkStep();
      for (const k of ['me', 'enemy']) {
        for (const u of S[k].field.slice()) {
          const p = u.card.passive;
          if (alive(u) && p && p.roundLoss && u.hp > 1) {
            u.hp = Math.max(1, u.hp - p.roundLoss);
            ln(st, 'dmg', `${u.card.name}の特性：ラウンド終了時にHP-${p.roundLoss}（HP${u.hp}）`);
            st.fx.push({ t: 'dmg', uid: u.uid, amount: p.roundLoss, crit: false, ind: true });
          }
        }
      }
      settleDead(game, st);
      if (st.lines.length || st.fx.length) finish(st);
    }
    game.round++;
    let turnEnded = false;
    if (!game.over && game.round >= RULES.rounds) {
      turnEnded = true;
      st = mkStep();
      endTurn(game, st);
      finish(st);
    }
    return { turnEnded, over: game.over };
  }
  function runSync(gen) { let r = gen.next(); while (!r.done) r = gen.next(undefined); return r.value; }
  // 同期版（AI対戦・テスト用）。選択はすべて自動
  function playRound(game) {
    const steps = [];
    const r = runSync(playRoundGen(game, steps));
    return Object.assign({ steps }, r);
  }

  // ラウンド終了時：「したい」を最後尾へ。空いた前衛には後衛1・2・3の順で生きているユニットが入る
  function settleDead(game, st) {
    for (const k of ['me', 'enemy']) {
      const s = game.sides[k];
      const front = s.field.slice(0, RULES.frontSize), back = s.field.slice(RULES.frontSize);
      if (front.every(alive) && back.every(alive)) continue;
      const backAlive = back.filter(alive), backDead = back.filter((u) => !alive(u));
      const newFront = [], deadFront = [];
      for (const u of front) {
        if (alive(u)) { newFront.push(u); continue; }
        const rep = backAlive.shift();
        if (rep) { newFront.push(rep); deadFront.push(u); } else newFront.push(u);
      }
      const nf = newFront.concat(backAlive, deadFront, backDead);
      if (nf.some((u, i) => u !== s.field[i])) {
        s.field = nf;
        lnTo(st, 'move', `${WHO[k]}：たおれたユニットが最後尾へ移動し、後衛が前衛に上がった`);
      }
    }
  }

  function* execute(game, k, a, st) {
    const s = game.sides[k], o = game.sides[other(k)];
    const ln = (cls, text) => st.lines.push({ cls, text });
    const me = WHO[k];
    switch (a.kind) {
      case 'guard': ln('guard', `${me}は ガード×${a.n}！ このラウンドの防御+${a.n}`); st.fx.push({ t: 'guard', side: k }); break;
      case 'pass': ln('note', `${me}は様子を見ている…`); break;
      case 'move': {
        const x = s.field[a.a], y = s.field[a.b];
        if (!alive(x) || !alive(y)) { ln('note', `${me}のいどう：対象が倒れていて失敗…`); break; }
        s.field[a.a] = y; s.field[a.b] = x;
        ln('move', `${me}は ${x.card.name} と ${y.card.name} の位置を入れ替えた`);
        st.fx.push({ t: 'move', side: k, a: x.uid, b: y.uid });
        x.moved = y.moved = true;
        yield* fire(game, x, 'move', { partner: y, toBack: true, toFront: false }, st); // x: 前衛→後衛
        yield* fire(game, y, 'move', { partner: x, toBack: false, toFront: true }, st);  // y: 後衛→前衛
        break;
      }
      case 'sup': yield* supportAction(game, k, a, st); break;
      case 'atk': yield* attack(game, k, a, st); break;
    }
  }

  // しえん：みはりユニットの支援効果を、味方の前衛1体に付ける
  function applySupport(game, k, t, name, st) {
    const b = (t.card.passive && t.card.passive.healBonus) || 0; // 「しえんを受けたときの効果+1」
    const ln = (cls, text) => st.lines.push({ cls, text });
    switch (name) {
      case 'センス': t.fl.sense = 1; break;
      case 'ヒット': t.fl.hit = (t.fl.hit || 0) + 3 + b; break;
      case 'ブレイク': t.fl.brk = (t.fl.brk || 0) + 2 + b; break;
      case 'パリィ': t.fl.parry = (t.fl.parry || 0) + 2 + b; break;
      case 'クイック': t.fl.quick = 1; break;
      case 'ヒール': healUnit(game, t, RULES.healAmount + b, st, 'しえん'); break;
    }
    if (b && name !== 'センス' && name !== 'クイック' && name !== 'ヒール') ln('note', `${t.card.name}の特性：しえんの効果+${b}`);
  }
  function* supportAction(game, k, a, st) {
    const s = game.sides[k];
    const ln = (cls, text) => st.lines.push({ cls, text });
    const sup = s.support;
    if (!sup) { ln('note', 'しえんユニットがいない…'); return; }
    const name = sup.card.support;
    sup.used = true; game.discard.push(sup); // 使ったしえんカードは捨て札へ
    const t = s.field[a.target];
    if (!alive(t)) { ln('note', `${WHO[k]}のしえん「${sup.card.name}の${name}」：対象が倒れていて失敗…`); checkLich(game, st); return; }
    ln('sup', `${WHO[k]}は しえん「${sup.card.name}の${name}」！　${t.card.name}に ${R5.SUPPORTS[name].text}`);
    st.fx.push({ t: 'sup', side: k, uid: sup.uid, target: t.uid });
    applySupport(game, k, t, name, st);
    if (t.card.passive && t.card.passive.vamp) { // ヴァンパイアロード：みはりを破棄して、そのしえん効果も得る
      const d = yield* pickDiscard(game, st, s, 'own', `${t.card.name}の特性：みはりを破棄して、そのしえん効果も得ます（やめることもできます）`, true);
      const w = d && d.unit;
      if (w) {
        discardUnit(game, s, w, st, `${t.card.name}の特性`);
        ln('sup', `${t.card.name}の特性：「${w.card.name}」の${w.card.support}も得た`);
        applySupport(game, k, t, w.card.support, st);
      }
    }
    checkLich(game, st);
  }

  // 攻撃技のチェック（AP・SP・AGI）をして、使う技を決める。クリアしたら技の補正を掛ける
  function* declareAttack(game, k, a, st) {
    const s = game.sides[k];
    const ln = (text) => st.lines.push({ cls: 'note', text });
    const placed = a.sp || 0;
    a.res = null;
    const u = s.field[a.from];
    if (!alive(u)) { s.SP += placed; ln(`${WHO[k]}のこうげき：その位置のユニットが戦闘不能で失敗…（SPは戻る）`); return; }
    // 置いたSP以下で、いちばんSPの高い技を使う（任意選択はできない）
    let lv = 1, best = -1;
    for (let l = 1; l <= 3; l++) {
      const c = spCostOf(u, l);
      if (c <= placed && (c > best || (c === best && l === a.lv))) { best = c; lv = l; }
    }
    let sk = u.card.skills[lv - 1], note = '';
    if (lv > 1 && s.AP < sk.ap) { note = `AP${s.AP}が足りず「${sk.name}」は使えない→通常攻撃`; lv = 1; sk = u.card.skills[0]; }
    const need1 = game.opts.strictAP ? sk.ap : 1;
    if (lv === 1 && s.AP < (game.opts.strictAP ? u.card.skills[0].ap : 1)) {
      s.SP += placed;
      ln(`${WHO[k]}のこうげき：AP${s.AP}では通常攻撃もできず失敗…（SPは戻る）`); return;
    }
    const fx = sk.fx, mods = fx.mods && condOK(game, u, fx.cond, null) ? fx.mods : null;
    const effAgi = stat(game, u, 'agi') + (mods && mods.agi ? mods.agi : 0);
    if (effAgi < RULES.roundAgiReq[game.round]) {
      s.SP += placed;
      ln(`${WHO[k]}のこうげき：${u.card.name}のAGI${effAgi}では${game.round + 1}ラウンド目に攻撃できず失敗…（SPは戻る）`); return;
    }
    const used = spCostOf(u, lv);
    s.SP += placed - used; // 使われなかったSPは戻る
    a.res = { u, lv, sk, used };
    if (note) ln(note);
    if (!mods) return;
    const m = Object.assign({}, mods);
    if (m.red === 'dead') m.red = deadCount(game);        // 「したい」の数ぶんダメージ-
    if (fx.discardAtk) {                                   // みはりを破棄してATK+X
      let x = 0;
      for (let i = 0; i < fx.discardAtk; i++) {
        const d = yield* pickDiscard(game, st, s, 'own', `${u.card.name}の技：みはりを1体破棄してATK+1します（やめることもできます）`, true);
        if (!d) break;
        discardUnit(game, d.side, d.unit, st, `${u.card.name}の技`); x++;
      }
      m.atk = (m.atk || 0) + x;
    }
    addRm(u, m);
    if (m.allRed) s.rAllRed += m.allRed;
    if (fx.dur2) {
      const c = {};
      for (const key of Object.keys(m)) if (key !== 'ap' && key !== 'allRed') c[key] = m[key];
      if (fx.noInd) c.noInd = true;
      u.rmCarry = c;
    }
    if (m.ap) { s.AP = clampAP(s.AP + m.ap); ln(`${WHO[k]}のAP上限${m.ap > 0 ? '+' : ''}${m.ap}（AP${s.AP}）`); }
    if (fx.noInd) u.rm.noInd = true;
  }

  function modText(m) {
    const names = { atk: 'ATK', def: 'DEF', agi: 'AGI', hit: '命中', ct: 'CT値' };
    const out = Object.keys(m).filter((k) => names[k] && m[k]).map((k) => names[k] + (m[k] > 0 ? '+' : '') + m[k]);
    if (m.red) out.push('ダメージ-' + m.red);
    return out.join('、');
  }

  function* attack(game, k, a, st) {
    const s = game.sides[k], o = game.sides[other(k)];
    const ln = (cls, text) => st.lines.push({ cls, text });
    if (!a.res) { ln('note', `${WHO[k]}のこうげきは不成立…`); return; }
    const att = a.res.u, sk = a.res.sk, fx = sk.fx;
    const tgt = o.field[a.to];
    if (!alive(att)) { ln('note', `${WHO[k]}の${att.card.name}はたおされていて、こうげきできない…`); return; }
    const ms = fx.mods && condOK(game, att, fx.cond, null) ? modText(fx.mods) : '';
    ln('atk', `${WHO[k]}の 技「${sk.name}」！　${att.card.name} → ${tgt.card.name}${ms ? `（${ms}）` : ''}`);
    if (fx.na) ln('note', `※この技の一部はモックの範囲外のため効果がありません：${fx.na}`);
    st.fx.push({ t: 'atk', from: att.uid, to: tgt.uid, side: k, skill: sk.name });
    if (!alive(tgt)) { ln('note', `${tgt.card.name}はすでにたおれている…（こうげきは空振り）`); return; }

    const ops = fx.ops || [];
    const ctx = { tgt };
    for (const op of ops) if (op.at === 'use') yield* runOp(game, att, op, ctx, st);

    let last = { roll: 0 };
    const hits = fx.hits || 1;
    for (let i = 0; i < hits; i++) {
      if (!alive(att) || !alive(tgt)) break;
      if (hits > 1) ln('note', `── ${i + 1}回目のこうげき ──`);
      last = yield* strike(game, k, att, tgt, sk, st, {});
    }
    for (const op of ops) { // 「攻撃後」の効果は、命中したかどうかに関係なく発動する
      if (op.at !== 'post' || !alive(att)) continue;
      if (op.rollMin != null && last.roll < op.rollMin) continue;
      yield* runOp(game, att, op, { tgt, roll: last.roll }, st);
    }
  }

  // 1回の命中判定とダメージ
  function* strike(game, k, att, tgt, sk, st, opt) {
    const s = game.sides[k], o = game.sides[other(k)];
    const ln = (cls, text) => st.lines.push({ cls, text });
    const fx = sk.fx || {};
    const ops = fx.ops || [];
    const res = { hit: false, crit: false, roll: 0 };
    function* onMiss() {
      for (const op of ops) if (op.at === 'miss' && alive(att)) yield* runOp(game, att, op, { tgt, roll: res.roll }, st);
      yield* fire(game, tgt, 'evade', { opp: att }, st);
    }
    const isNormal = sk === att.card.skills[0];

    // センス：次の通常攻撃（または間接ダメージ）を回避。ヒットなら無効化。
    if (tgt.fl.sense && isNormal) {
      tgt.fl.sense = 0;
      if (att.fl.hit) ln('note', `${tgt.card.name}のセンスは「ヒット」で無効化された！`);
      else { ln('miss', `${tgt.card.name}は センスで通常攻撃を回避した！`); st.fx.push({ t: 'miss', uid: tgt.uid }); yield* onMiss(); return res; }
    }

    const d1 = d6(game), d2 = d6(game), raw = d1 + d2;
    const ctLine = Math.max(2, RULES.critRoll - stat(game, att, 'ct', tgt));
    let total = raw;
    const mods = [];
    if (att.fl.hit) { total += att.fl.hit; mods.push(`ヒット+${att.fl.hit}`); att.fl.hit = 0; }
    if (att.fl.quick) mods.push('クイック+1');
    const hm = stat(game, att, 'hit', tgt);
    if (hm) { total += hm; mods.push(`命中${hm > 0 ? '+' : ''}${hm}`); }
    const need = stat(game, tgt, 'agi', att);
    const hit = total >= need;
    const crit = hit && raw >= ctLine;
    res.roll = total;
    ln('dice', `命中判定 2D6：${d1}+${d2}${mods.length ? '（' + mods.join('、') + '）' : ''} = <b>${total}</b>　（相手のAGI ${need} 以上で命中${ctLine < RULES.critRoll ? `／クリティカル${ctLine}以上` : ''}）`);
    for (const op of ops) if (op.at === 'roll' && alive(att)) yield* runOp(game, att, op, { tgt, roll: total }, st); // 命中判定後の効果
    if (!hit) {
      ln('miss', `${tgt.card.name}に <b>回避</b> された！`);
      st.fx.push({ t: 'miss', uid: tgt.uid });
      yield* onMiss();
      return res;
    }
    res.hit = true; res.crit = crit;
    ln('hit', `<b>命中！</b>${crit ? '　<b class="crit">クリティカル！</b>（DEF無効）' : ''}`);

    let atk = stat(game, att, 'atk', tgt);
    const parts = [`ATK${atk}`];
    if (fx.set) { atk = fx.set.atk === 'agi' ? stat(game, att, 'agi', tgt) : fx.set.atk; parts[0] = `ATK=${atk}`; }
    if (fx.setIf && fx.setIf.hpIn.includes(tgt.hp)) { atk = fx.setIf.atk; parts[0] = `ATK=${atk}（相手の残りHP${tgt.hp}）`; }
    if (crit && fx.critSet) { atk = fx.critSet.atk; parts[0] = `ATK=${atk}（クリティカル）`; }
    if (att.fl.brk) { atk += att.fl.brk; parts[0] += `+${att.fl.brk}（ブレイク）`; att.fl.brk = 0; }
    atk = Math.max(0, atk);
    const tp = tgt.card.passive || {};
    let def = 0;
    if (!crit) {
      def = stat(game, tgt, 'def', att) + o.roundDef;
      if (tp.defIfRollLE != null && total <= tp.defIfRollLE) def += 1;
    }
    const redBase = stat(game, tgt, 'red', att) + o.rAllRed;
    const calc = [`${parts[0]} − DEF${def}`];
    let dmg = atk - def - redBase;
    if (redBase) calc.push(`− ${redBase}（ダメージ軽減）`);
    if (tgt.fl.parry) { dmg -= tgt.fl.parry; calc.push(`− ${tgt.fl.parry}（パリィ）`); tgt.fl.parry = 0; }
    if (tp.shield && dmg >= 2 && o.AP > tp.shield.ap && tgt.shieldUsed < tp.shield.perTurn) {
      tgt.shieldUsed++; o.AP = clampAP(o.AP - tp.shield.ap); dmg -= tp.shield.red;
      calc.push(`− ${tp.shield.red}（${tgt.card.name}の特性・AP-${tp.shield.ap}）`);
    }
    if (dmg < 0) dmg = 0;
    // ウィッチ：受けるダメージを味方の「ゴーレム」に肩代わりさせてもよい
    let victim = tgt;
    if (tp.redirect && dmg > 0) {
      const gol = fieldAlive(o).find((x) => x !== tgt && x.card.name === tp.redirect && x.hp > dmg);
      if (gol) { victim = gol; calc.push(`→ ${gol.card.name}が肩代わり`); }
    }
    ln('dmg', `ダメージ：${calc.join(' ')} = <b class="${dmg > 0 ? 'dmg-n' : 'dmg-0'}">${dmg}</b>`);

    victim.hp -= dmg;
    st.fx.push({ t: 'dmg', uid: victim.uid, amount: dmg, crit });
    if (victim.hp <= 0) yield* kill(game, o, victim, st);
    else if (dmg > 0) yield* fire(game, victim, 'damaged', {}, st);

    if (alive(att)) {
      for (const op of ops) if (op.at === 'hit' && (op.rollMin == null || total >= op.rollMin)) yield* runOp(game, att, op, { tgt, roll: total }, st);
      yield* fire(game, att, 'hit', { tgt }, st);
      if (crit) yield* fire(game, att, 'crit', { tgt, noChain: opt && opt.noChain }, st);
    }
    return res;
  }

  function* kill(game, side, unit, st) {
    unit.hp = 0; unit.dead = true; // 「したい」：ラウンド終了時に最後尾へ移動する
    side.AP = Math.min(RULES.maxAP, side.AP + 1);
    st.lines.push({ cls: 'kill', text: `<b>${unit.card.name}を たおした！</b>　${WHO[side.key]}のAPが+1（AP${side.AP}）` });
    st.fx.push({ t: 'die', uid: unit.uid });
    const p = unit.card.passive;
    if (p && p.toWatch) { // みはり台にセットしてもよい：ユニットは「したい」ではなくなる
      unit.ghost = true;
      const nu = { uid: 'x', side: side.key, card: unit.card, hp: unit.card.hp, maxHp: unit.card.hp, dead: false, used: false, rm: {}, rmCarry: null, moved: false, fired: {}, indUsed: 0, shieldUsed: 0, fl: {}, perm: {} };
      yield* addWatch(game, side, nu, st, `${unit.card.name}の特性：みはり台にセット`);
    }
    yield* fire(game, unit, 'death', {}, st);
    for (const k of ['me', 'enemy']) for (const u of game.sides[k].field.slice()) if (u !== unit) yield* fire(game, u, 'anyDeath', { dead: unit }, st);
    checkLich(game, st);
  }

  function checkWipeout(game, steps) {
    if (game.over) return;
    const me = aliveCount(game.sides.me), en = aliveCount(game.sides.enemy);
    if (me > 0 && en > 0) return;
    const st = { lines: [], fx: [], snap: null };
    game.over = true; game.phase = 'over';
    const winner = me === 0 && en === 0 ? 'draw' : (me === 0 ? 'enemy' : 'me');
    game.result = Object.assign(scoreGame(game), { winner, reason: 'wipeout' });
    st.lines.push({ cls: 'head', text: winner === 'draw' ? '両者全滅…' : `${WHO[other(winner)]}のユニットが全滅！` });
    st.snap = snapshot(game);
    steps.push(st);
  }

  function endTurn(game, st) {
    st.lines.push({ cls: 'head', text: `━ ${game.turn}ターン終了 ━` });
    for (const k of ['me', 'enemy']) {
      const s = game.sides[k];
      for (const u of s.units) { u.rm = {}; u.rmCarry = null; u.moved = false; u.indUsed = 0; u.shieldUsed = 0; u.fl = {}; }
      s.rAllRed = 0; s.roundDef = 0;
      s.support = null; // 使わなかったしえんは控えに戻る（使ったものは used=true で消費済み）
      s.plan = new Array(RULES.rounds).fill(null);
    }
    game.turn++;
    if (game.turn > RULES.turns) {
      game.over = true; game.phase = 'over';
      const sc = scoreGame(game);
      let winner = sc.me === sc.enemy ? 'draw' : (sc.me > sc.enemy ? 'me' : 'enemy');
      let txt = `ゲームセット！ 生き残りユニットのコスト合計　あなた${sc.me} 対 相手${sc.enemy}`;
      if (winner === 'draw') { // 勝利点が同じなら 2D6 で高い方が勝ち
        let x, y;
        do { x = d6(game) + d6(game); y = d6(game) + d6(game); } while (x === y);
        winner = x > y ? 'me' : 'enemy';
        txt += `　同点のため2D6：あなた${x} 対 相手${y}`;
      }
      game.result = Object.assign(sc, { winner, reason: 'score' });
      st.lines.push({ cls: 'head', text: txt });
      return;
    }
    for (const k of ['me', 'enemy']) game.sides[k].AP = Math.min(RULES.maxAP, game.sides[k].AP + 1);
    game.phase = 'plan';
    game.round = 0;
    st.lines.push({ cls: 'note', text: `${game.turn}ターン目へ。APが+1されました。しえんユニットと行動を選んでください。` });
  }

  // 勝敗スコア：生き残った場のユニットのコスト合計
  function scoreGame(game) {
    const f = (s) => s.field.filter(alive).reduce((t, u) => t + stat(game, u, 'cost'), 0);
    return { me: f(game.sides.me), enemy: f(game.sides.enemy) };
  }

  Object.assign(R5, {
    playRoundGen, makeRng, shuffle, costOf, randomDeck, autoField, orderField,
    createGame, listOptions, setPlan, clearPlan, planComplete, planSpend, planView, setSupport,
    supportCandidates, bench, describeAction, startBattle, playRound, snapshot, scoreGame,
    alive, aliveCount, other, WHO, stat, condOK, hasAttr,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
