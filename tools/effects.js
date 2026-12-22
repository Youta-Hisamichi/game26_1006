/* 各カードの「技」「特性」の効果データ（手入力）。
 * tools/build_skills.js が docs/card_skills.json（名前・AP・SP・文章）と合体して js/skills.js を作る。
 *
 * 技 fx のキー
 *   mods   : このラウンド中、技を使ったユニットに掛かる補正 {atk,def,agi,hit,ct,red(ダメージ-),allRed(味方全体のダメージ-),ap(自軍AP±)}
 *   cond   : mods を有効にする条件（even=偶数ラウンド / allies:[属性,数]）
 *   dur2   : 補正を「次のラウンド終了まで」持ち越す
 *   set    : {atk:数値|'agi'}  こうげき力を直接決める
 *   setIf  : {atk:数値, hpIn:[..]} 対象の残りHPが一致したとき
 *   critSet: {atk:数値} クリティカル時のこうげき力
 *   hits   : 回数（2回攻撃など）
 *   spDiscount: {hpLE,n} 自身のHPが hpLE 以下のとき SP を n 減らす
 *   noInd  : このラウンド中、間接ダメージ無効
 *   ops    : [{at:'hit'|'miss'|'post'|'use', op, ...}] 追加効果
 *   na     : モックの範囲外の部分（そうび／かんてい／デコイ／ざいほう／補給フェイズ／反転効果は、モックにない仕組み）。その部分は効果なしで、「未実装」ではなく「対象外」として扱う
 * ops の op: heal{who:self|pick|all|attr:X,n} / dmg{to:target|foeFront|foeAcross|foeNonAttr:X,n|'cost',rollMin} /
 *            apFoe{n} / sp{n} / swap / bonusAttack{skill}
 */
const H = (n) => ({ at: 'post', op: 'heal', who: 'pick', n });
module.exports = {
  0: { s: [{}, { mods: { def: 2 } }, { na: '対象のそうびをこわす（モックにそうびはない）' }], p: { na: '反転効果（モックには未確定状態がない）' } },
  1: { s: [{}, { mods: { atk: 1, ap: 1 } }, { mods: { atk: 3, def: 3 } }], p: { healBonus: 1, na: 'かんてい結果+1（モックにかんていはない）' } },
  2: { s: [{}, { ops: [{ at: 'use', op: 'heal', who: 'pick', n: 1 }] }, { mods: { atk: 2, agi: 2 } }], p: { defIfRollLE: 10 } },
  3: { s: [{}, { mods: { agi: 3 } }, { mods: { atk: 3 } }], p: { trig: [{ on: 'evade', ops: [{ op: 'dmg', to: 'foeAcross', n: 1 }] }] } },
  4: { s: [{}, { mods: { def: 2 } }, { mods: {}, discardAtk: 3 }], p: { mods: [{ if: { allies: ['ゆみ', 3] }, atk: 1 }] } },
  5: { s: [{}, { mods: { agi: 3 } }, { mods: { def: 13 } }], p: { trig: [{ on: 'death', ops: [{ op: 'heal', who: 'attr:ふし', n: 1 }] }] } },
  6: { s: [{}, { mods: { atk: 1, def: 1 } }, { hits: 2 }], p: { toWatch: true } },
  7: { s: [{}, { mods: { def: 2 } }, { mods: { atk: 3 }, cond: { even: true } }], p: { mods: [{ if: { turnGE: 4 }, cost: 1, atk: 1, def: 1, agi: 1 }] } },
  8: { s: [{}, { mods: { agi: 4, hit: 4 } }, { mods: { atk: 2, hit: 2 } }], p: { na: 'そうびをうばう（モックにそうびはない）' } },
  9: { s: [{}, { mods: { atk: 2 } }, { na: 'デコイのHPを1にする（モックにデコイはない）' }], p: { redirect: 'ゴーレム', na: 'デコイへの肩代わり（モックにデコイはない。ゴーレムへの肩代わりは有効）' } },
  10: { s: [{ mods: { def: 1 } }, { mods: { def: 1, ap: 1 } }, { mods: {}, ops: [{ at: 'post', op: 'heal', who: 'pick', n: 2 }] }], p: { trig: [{ on: 'death', ops: [{ op: 'heal', who: 'pick', n: 1 }] }] } },
  11: { s: [{}, { mods: { def: 2 } }, { ops: [{ at: 'post', op: 'dmg', to: 'target', n: 2 }] }], p: { mods: [{ atk: 'cost' }] } },
  12: { s: [{}, { mods: { red: 2 }, ops: [{ at: 'use', op: 'discard', who: 'any', n: 1 }] }, { mods: { atk: 3 } }], p: { trig: [{ on: 'damaged', if: { hpLE: 3 }, ops: [{ op: 'discard', who: 'foe', n: 1 }] }] } },
  13: { s: [{}, { mods: { agi: 3, hit: 3 } }, { mods: { atk: 1, hit: 1 } }], p: { mods: [{ if: { round: 1 }, atk: 1, agi: 1 }] } },
  14: { s: [{}, { mods: { red: 2 } }, { set: { atk: 'agi' } }], p: { na: '反転効果（モックには未確定状態がない）' } },
  15: { s: [{}, { mods: { def: 2 } }, { mods: { atk: 2, def: 2 } }], p: { trig: [{ on: 'start', if: { allies: ['けん', 2] }, once: 'game', ops: [{ op: 'sp', n: 1, syncAttr: 'けん' }] }] } },
  16: { s: [{}, { mods: { red: 2 } }, { set: { atk: 5 }, mods: { ct: 5 } }], p: { trig: [{ on: 'move', if: { partnerAttr: 'けん' }, ops: [{ op: 'self', mods: { red: 1 } }] }], na: 'かんてい結果+1（モックにかんていはない）' } },
  17: { s: [{}, { mods: { agi: 2, def: 2 } }, { ops: [{ at: 'miss', op: 'dmg', to: 'target', n: 2 }] }], p: { trig: [{ on: 'hit', ops: [{ op: 'discard', who: 'any', n: 1 }] }] } },
  18: { s: [{}, { mods: { atk: 2 } }, { hits: 2 }], p: { trig: [{ on: 'start', if: { allies: ['ま', 2] }, once: 'game', ops: [{ op: 'sp', n: 1, syncAttr: 'ま' }] }] } },
  19: { s: [{}, { mods: { atk: 1, agi: 1, ap: 1 } }, { ops: [{ at: 'post', op: 'revive', rollMin: 6 }] }], p: { trig: [{ on: 'move', if: { toBack: true }, ops: [{ op: 'heal', who: 'pick', n: 1 }] }] } },
  20: { s: [{ mods: { allRed: 1 } }, { mods: { allRed: 2 } }, { mods: { atk: 2 }, ops: [H(1)] }], p: { na: '補給フェイズの装備破棄／かんてい結果+1（モックに補給フェイズ・かんていはない）' } },
  21: { s: [{}, { mods: { hit: 2, def: 2, agi: -2 } }, { mods: { atk: 2, agi: 2 }, ops: [{ at: 'post', op: 'discard', who: 'foe', n: 1 }] }], p: { trig: [{ on: 'move', if: { partnerAttr: 'ゆみ' }, ops: [{ op: 'self', mods: { agi: 3 } }] }], na: 'かんてい結果+1（モックにかんていはない）' } },
  22: { s: [{}, { mods: { agi: 2, def: 2 } }, { ops: [{ at: 'post', op: 'dmg', to: 'target', n: 'cost' }] }], p: { trig: [{ on: 'start', if: { allies: ['ゆみ', 2] }, once: 'game', ops: [{ op: 'sp', n: 1, syncAttr: 'ゆみ' }] }] } },
  23: { s: [{ mods: { atk: 1 }, cond: { allies: ['ふし', 3] } }, { mods: { atk: 2, def: 2 } }, { mods: { atk: 4 } }], p: { trig: [{ on: 'start', if: { bothAttr: ['ふし', 3] }, once: 'game', ops: [{ op: 'discard', who: 'own', n: 1, then: [{ op: 'sp', n: 1 }] }] }] } },
  24: { s: [{}, { mods: { agi: 3 } }, { mods: { atk: 3, agi: 3 }, ops: [{ at: 'hit', op: 'apFoe', n: -2 }] }], p: { mods: [{ if: { round: 5 }, atk: 1, def: 1 }] } },
  25: { s: [{}, { mods: { atk: 1, ap: 1 } }, { mods: { atk: 4, ct: 4 }, cond: { even: true } }], p: { na: '味方りゅう死亡時SPを2つ得る（モックにざいほうはない）' } },
  26: { s: [{ hits: 2, mods: { atk: -1 } }, { mods: { def: 2 } }, { mods: { atk: 3, hit: 3 } }], p: { mods: [{ if: { spMin: 2 }, atk: 1, def: 1 }] } },
  27: { s: [{}, { mods: { def: 4 } }, { mods: { atk: 3, agi: 3 } }], p: { na: '死亡時に味方へ装備（モックにそうびはない）' } },
  28: { s: [{}, { ops: [{ at: 'use', op: 'discard', who: 'any', n: 1 }] }, { mods: { atk: -2, ap: -2 }, ops: [{ at: 'use', op: 'heal', who: 'self', n: 3 }] }], p: { roundLoss: 1 } },
  29: { s: [{}, { mods: { atk: 1, agi: 1, ap: 1 } }, { mods: { atk: 2 }, ops: [{ at: 'post', op: 'dmg', to: 'target', n: 1, rollMin: 5 }] }], p: { mods: [{ if: { agiHigher: true }, def: 1 }] } },
  30: { s: [{ mods: { def: 1 } }, { mods: { red: 2 } }, { mods: { atk: 2 }, ops: [{ at: 'hit', op: 'heal', who: 'self', n: 2 }] }], p: { na: 'ターン終了まで味方のダメージ-1（反転効果。モックには未確定状態がない）' } },
  31: { s: [{}, { ops: [{ at: 'use', op: 'discard', who: 'any', n: 1 }] }, { hits: 3, mods: { atk: -2, hit: -2 } }], p: { trig: [{ on: 'crit', ops: [{ op: 'bonusAttack', skill: 2 }] }] } },
  32: { s: [{ mods: { hit: 1 } }, { ops: [{ at: 'hit', op: 'heal', who: 'self', n: 2 }] }, { ops: [{ at: 'post', op: 'steal', n: 2 }] }], p: { trig: [{ on: 'hit', ops: [{ op: 'sp', n: 1 }] }] } },
  33: { s: [{}, { mods: { red: 1 }, dur2: true }, { ops: [{ at: 'post', op: 'dmg', to: 'foeBack', n: 1 }] }], p: { trig: [{ on: 'move', if: {}, ops: [{ op: 'allies', attr: 'ゆみ', mods: { def: 1 } }] }] } },
  34: { s: [{}, { mods: { def: 2, agi: 2 } }, { set: { atk: 'agi' } }], p: { na: '通常攻撃を回避する（反転効果。モックには未確定状態がない）' } },
  35: { s: [{}, { mods: { def: 2 }, dur2: true }, { mods: { atk: 1, agi: 1 } }], p: { indRed: { n: 1, perTurn: 1 }, toWatch: true } },
  36: { s: [{}, { mods: { def: 4 } }, { mods: { ct: 7 } }], p: { mods: [{ if: { oppCostLE: 2 }, def: 1 }] } },
  37: { s: [{}, { mods: { agi: 3 }, noInd: true }, { mods: { atk: 3, hit: 3 }, cond: { even: true } }], p: { mods: [{ if: { even: true, allies: ['りゅう', 2] }, agi: 2 }] } },
  38: { s: [{}, { mods: { red: 'dead' } }, { mods: { hit: 5 } }], p: { lich: 13 } },
  39: { s: [{ ops: [{ at: 'post', op: 'dmg', to: 'target', n: 2, rollMin: 6 }] }, { mods: { agi: 5 } }, { critSet: { atk: 9 } }], p: { mods: [{ agi: 1, def: 1, ct: 4 }], note: 'モックにそうびはないので、常に「何も装備していない」状態＝この効果は常に有効' } },
  40: { s: [{}, { mods: { agi: 3 }, noInd: true }, { hits: 2, spDiscount: { hpLE: 5, n: 2 } }], p: { trig: [{ on: 'move', if: {}, ops: [{ op: 'self', noInd: true }] }] } },
  41: { s: [{}, { mods: { agi: 4 }, ops: [{ at: 'post', op: 'swap' }] }, { mods: { atk: 2, hit: 2 } }], p: { shield: { ap: 1, red: 1, perTurn: 2 } } },
  42: { s: [{ ops: [{ at: 'use', op: 'gain', n: 1 }] }, { mods: { atk: 2, red: 2 } }, { ops: [{ at: 'post', op: 'dmg', to: 'foeFront', n: 1 }] }], p: { mods: [{ if: { oppCostLE: 3 }, def: 1 }] } },
  43: { s: [{ hits: 3, set: { atk: 1 } }, { ops: [{ at: 'use', op: 'heal', who: 'all', n: 1 }] }, { ops: [{ at: 'post', op: 'dmg', to: 'foeAcross', n: 'watchAttr', attr: 'ゆみ' }] }], p: { trig: [{ on: 'move', if: { toFront: true, partnerAttr: 'ゆみ' }, once: 'turn', ops: [{ op: 'dmg', to: 'foeAcross', n: 1 }] }] } },
  44: { s: [{}, { mods: { atk: -3 }, ops: [{ at: 'post', op: 'heal', who: 'self', n: 2 }] }, { setIf: { atk: 13, hpIn: [5, 10] } }], p: { trig: [{ on: 'anyDeath', if: { deadNotAttr: ['ふし', 'りゅう'] }, ops: [{ op: 'sp', n: 1 }] }] } },
  45: { s: [{ mods: { hit: 1 } }, { ops: [{ at: 'use', op: 'discard', who: 'own', n: 1, then: [{ op: 'heal', who: 'self', n: 2 }] }] }, { mods: { red: 4 } }], p: { vamp: true } },
  46: { s: [{ mods: { hit: 1 } }, { mods: { red: 2 } }, { ops: [{ at: 'roll', op: 'dmg', to: 'foeAll', n: 1 }] }], p: { trig: [{ on: 'damaged', if: { hpLE: 4 }, ops: [{ op: 'dmg', to: 'foeNonAttr:りゅう', n: 1 }] }] } },
};
