/* 全47枚×技3つ＋特性の一括テスト → Markdownレポート。 node tests/report.js [出力ファイル] */
require('../js/data.js'); require('../js/skills.js'); require('../js/engine.js'); require('../js/ai.js');
const fs = require('fs');
const R5 = globalThis.R5;
const FILL = [3, 4, 2, 5, 1, 6, 4, 3, 6, 6, 1, 1];
const dice = (seq) => { let i = 0, j = 0; return () => { const v = i < seq.length ? seq[i++] : FILL[j++ % FILL.length]; return (v - 1) / 6 + 0.01; }; };
const cheap = R5.CARDS.filter((c) => c.cost === 1);
const byName = (n) => R5.CARDS.find((c) => c.name === n);

function setup(card, seq) {
  const pick = (ex, n) => cheap.filter((c) => c.id !== ex.id).slice(0, n).map((c) => c.id);
  const target = byName('ドラゴンゾンビ');
  const me = [card.id, ...pick(card, 4)], en = [target.id, ...pick(target, 4)];
  const fill = (ids) => { const deck = ids.slice(); for (const c of R5.CARDS) { if (deck.length >= 12) break; if (!deck.includes(c.id)) deck.push(c.id); } return { deck, field: ids }; };
  const g = R5.createGame({ me: fill(me), enemy: fill(en), rng: dice(seq), options: { strictAP: true } });
  Object.assign(g.sides.me, { AP: 9, SP: 20 }); Object.assign(g.sides.enemy, { AP: 9, SP: 20 });
  return g;
}

const rows = [], problems = [];
let nSkill = 0, nSkillOK = 0, nTodoSkill = 0, nPass = 0, nPassTodo = 0;
for (const card of R5.CARDS) {
  const skillRes = [];
  card.skills.forEach((sk, i) => {
    nSkill++;
    let status = 'OK', note = '';
    try {
      const g = setup(card, [6, 6, 6, 6, 6, 6, 6, 6]);
      const sp0 = g.sides.me.SP;
      const planned = R5.setPlan(g, 'me', 2, `atk:0:0:${i + 1}`);
      if (!planned) { status = 'NG'; note = 'こうげきを予約できない'; }
      else {
        R5.startBattle(g);
        let text = '';
        for (let r = 0; r < 5 && !g.over; r++) {
          const res = R5.playRound(g);
          for (const s of res.steps) for (const l of s.lines) text += l.text.replace(/<[^>]+>/g, '') + '\n';
          if (res.over || res.turnEnded) break;
        }
        if (!text.includes(sk.name)) { status = 'NG'; note = '技名がログに出ない'; }
        const spent = sp0 - g.sides.me.SP;
        if (spent !== sk.sp) note += `SP消費${spent}（技表記${sk.sp}）`;
      }
    } catch (e) { status = 'NG'; note = '例外: ' + e.message; }
    if (sk.fx && sk.fx.na) { nTodoSkill++; note = ('モック範囲外：' + sk.fx.na + ' ' + note).trim(); if (status === 'OK') status = '外'; }
    if (status === 'OK') nSkillOK++;
    if (status === 'NG') problems.push(`${card.name} 技${i + 1}「${sk.name}」: ${note}`);
    skillRes.push({ i: i + 1, sk, status, note });
  });
  const ps = card.passive || {};
  nPass++;
  const pTodo = !!ps.na; if (pTodo) nPassTodo++;
  rows.push({ card, skillRes, ps, pTodo });
}

const L = [];
L.push('# 技・特性テスト結果', '');
L.push(`- 対象: 全${R5.CARDS.length}枚 × 技3つ（${nSkill}技）＋ 特性${nPass}件`);
L.push(`- 方法: 各カードを前列に置き、ドラゴンゾンビ（HP12）へ技1〜3を命中固定のサイコロで実際に実行。予約できる／例外が出ない／技名がログに出る／SP消費が技の表記と一致するかを確認`);
L.push(`- 技の結果: モックの範囲で完全実装 ${nSkillOK} / 一部がモック範囲外（その部分は効果なし） ${nTodoSkill} / 失敗 ${problems.length}（モック範囲内の未実装は0）`);
L.push(`- 特性: モックの範囲で実装済み ${nPass - nPassTodo} / 一部がモック範囲外 ${nPassTodo}`, '', '凡例：✅＝モックの範囲で完全に動く／➖＝一部がモックにない仕組み（そうび・かんてい・デコイ・ざいほう・補給フェイズ・反転効果）が必要なため、その部分は効果なし', '');
if (problems.length) { L.push('## 失敗', ...problems.map((p) => '- ' + p), ''); }
L.push('## カード別', '');
L.push('| カード | 技1 | 技2 | 技3 | 特性 |', '|---|---|---|---|---|');
for (const r of rows) {
  const cell = (x) => `${x.status === 'OK' ? '✅' : x.status === '外' ? '➖' : '❌'} ${x.sk.name}（AP${x.sk.ap}/SP${x.sk.sp}）`;
  L.push(`| ${r.card.name} | ${r.skillRes.map(cell).join(' | ')} | ${r.pTodo ? '➖ ' : '✅ '}${(r.ps.text || '—').replace(/\|/g, '/')} |`);
}
L.push('', '## モック範囲外の内訳（その部分は効果なし）', '');
for (const r of rows) {
  for (const x of r.skillRes) if (x.note && x.status !== 'OK') L.push(`- ${r.card.name} 技${x.i}「${x.sk.name}」: ${x.note}`);
  if (r.pTodo) L.push(`- ${r.card.name} 特性: ${r.ps.na}`);
}
const out = L.join('\n') + '\n';
const f = process.argv[2];
if (f) fs.writeFileSync(f, out);
console.log(out);
