/* 技・特性の個別テスト（サイコロの目を固定して結果を確認）。 node tests/skills.js */
require('../js/data.js'); require('../js/skills.js'); require('../js/engine.js'); require('../js/ai.js');
const R5 = globalThis.R5;
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.error('FAIL:', msg); } };
const byName = (nm) => R5.CARDS.find((c) => c.name === nm).id;
const FILL = [3, 4, 2, 5, 1, 6, 4, 3, 6, 6, 1, 1];
const dice = (seq) => { let i = 0, j = 0; return () => { const v = i < seq.length ? seq[i++] : FILL[j++ % FILL.length]; return (v - 1) / 6 + 0.01; }; };

// me: field 名前5枚 / enemy: field 名前5枚。deck は不足分を適当に埋める
function mk(meNames, enNames, seq, opts) {
  const fill = (names) => {
    const ids = names.map(byName), deck = ids.slice();
    for (const c of R5.CARDS) { if (deck.length >= 12) break; if (!deck.includes(c.id)) deck.push(c.id); }
    return { deck, field: ids };
  };
  const g = R5.createGame({ me: fill(meNames), enemy: fill(enNames), rng: dice(seq), options: opts || {} });
  g.sides.me.AP = 9; g.sides.enemy.AP = 9; g.sides.me.SP = 20; g.sides.enemy.SP = 20;
  return g;
}
function run(g, meActs, enActs, rounds) {
  const set = (k, acts) => acts.forEach((key, r) => key && ok(R5.setPlan(g, k, r, key), `${k} plan r${r} ${key}`));
  set('me', meActs); set('enemy', enActs);
  R5.startBattle(g);
  const lines = [];
  for (let r = 0; r < (rounds || 5) && !g.over; r++) {
    const res = R5.playRound(g);
    for (const s of res.steps) for (const l of s.lines) lines.push(l.text.replace(/<[^>]+>/g, ''));
    if (res.over || res.turnEnded) break;
  }
  return lines.join('\n');
}
const F = ['ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ', 'とうせきき']; // コスト5

// 1) 技のSPコストはカードデータ通り
{
  const g = mk(['ファイター', 'ドワーフ', 'ゴブリン', 'せいじょ', 'フェアリー'], F, []);
  const o = R5.listOptions(g, 'me', 2).filter((x) => x.kind === 'atk' && x.from === 0 && x.to === 0);
  ok(o.length === 3 && o.map((x) => x.sp).join() === '0,1,2', 'ファイターのSP 0,1,2: ' + o.map((x) => x.sp));
}
// 2) 2回攻撃（ソーサラー 技3）
{
  const g = mk(['ソーサラー', 'ゴブリン', 'ゴブリン', 'せいじょ', 'フェアリー'].slice(0, 2).concat(['せいじょ', 'フェアリー', 'ハーピィ']), F, [], {});
  // ゴブリンは同名2枚いるので 5 枚: ソーサラー,ゴブリン,せいじょ,フェアリー,ハーピィ (コスト3+1+1+1+1=7)
  const t = run(g, [null, 'atk:0:0:3'], [], 3);
  ok((t.match(/回目のこうげき/g) || []).length === 2, '2回攻撃で判定が2回\n' + t);
}
// 3) ハンター: 攻撃後、コスト分(3)の間接ダメージ
{
  const g = mk(['ハンター', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], ['とうせきき', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], [6, 5]);
  const t = run(g, ['atk:0:0:3'], []);
  ok(/間接ダメージ 3/.test(t), 'ハンター技3 間接3\n' + t);
}
// 4) ワーウルフ技3: 命中時、相手のAP-2
{
  const g = mk(['ワーウルフ', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], ['とうせきき', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], [6, 5]);
  const before = g.sides.enemy.AP;
  run(g, [null, 'atk:0:0:3'], []);
  ok(g.sides.enemy.AP === before - 2 + 1, 'ワーウルフ AP-2(+ターン終了の+1) ' + g.sides.enemy.AP);
}
// 5) DEF+2 の技はダメージを減らす（ファイター技2 vs 相手攻撃）。先に相手が攻撃(AGI高い)
{
  const g = mk(['ファイター', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], ['ソーサラー', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], [6, 5, 6, 5]);
  const t = run(g, [null, 'atk:0:0:2'], [null, 'atk:0:0:1']);
  const m = t.match(/ダメージ：ATK(\d+) − DEF(\d+)/g) || [];
  ok(m.length >= 1 && /DEF2/.test(m.join()), 'DEF+2が効いている\n' + t);
}
// 6) 偶数ラウンド条件（ドラゴンパピー技3 ATK+3）: 1R=奇数→ボーナスなし / 2R=偶数→+3
{
  const mkG = () => mk(['ドラゴンパピー', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], ['とうせきき', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], [6, 5, 6, 5]);
  const t1 = run(mkG(), [null, null, 'atk:0:0:3'], []);
  const t2 = run(mkG(), [null, 'atk:0:0:3'], []);
  ok(/ATK2 − DEF/.test(t1), '3R(奇数)は補正なし\n' + t1);
  ok(/ATK5 − DEF/.test(t2), '2Rは+3\n' + t2);
}
// 7) 開始時シナジー: ファイター+けん2体 → SP+1（ターン1開始時）
{
  const g = mk(['ファイター', 'シーフ', 'せいじょ', 'フェアリー', 'ハーピィ'], F, []);
  const sp = g.sides.me.SP;
  run(g, [], [], 1);
  ok(g.sides.me.SP === sp + 1, 'ファイターのSP+1: ' + g.sides.me.SP);
}
// 8) ドラゴンゾンビ: ラウンド終了時HP-1（1までは減るが死なない）
{
  const g = mk(['ドラゴンゾンビ', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], F, []);
  run(g, [], [], 3);
  const z = g.sides.me.field.find((u) => u.card.name === 'ドラゴンゾンビ');
  ok(z.hp === 9, 'HP12→9: ' + z.hp);
}
// 9) ハーピィ: 回避時に正面へ間接ダメージ1
{
  const g = mk(['ゴブリン', 'せいじょ', 'フェアリー', 'ゴブリン', 'せいじょ'].slice(0, 0).concat(['フェアリー', 'せいじょ', 'ゴブリン', 'せいじょ', 'ゴブリン']), ['ハーピィ', 'ゴブリン', 'せいじょ', 'フェアリー', 'ゴブリン'], [1, 1]);
  const t = run(g, ['atk:0:0:1'], []);
  ok(/間接ダメージ 1/.test(t) && /回避/.test(t), 'ハーピィ回避反撃\n' + t);
}
// 10) さむらい: HP5以下で ひえん のSP-2
{
  const g = mk(['さむらい', 'ゴブリン', 'せいじょ', 'フェアリー'].concat(['ハーピィ']), F, []);
  const u = g.sides.me.field[0];
  const sp0 = R5.listOptions(g, 'me', 1).find((x) => x.kind === 'atk' && x.from === 0 && x.lv === 3).sp;
  u.hp = 4;
  const sp1 = R5.listOptions(g, 'me', 1).find((x) => x.kind === 'atk' && x.from === 0 && x.lv === 3).sp;
  ok(sp0 === 4 && sp1 === 2, `ひえんSP ${sp0}→${sp1}`);
}
// 11) ビショップ 技2: 味方全体ダメージ-2
{
  const g = mk(['ビショップ', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], ['ソーサラー', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], [6, 5, 6, 5]);
  const t = run(g, [null, 'atk:0:0:2'], [null, 'atk:0:0:1']);
  ok(/ダメージ軽減/.test(t), '全体ダメージ軽減\n' + t);
}
// 12) 攻撃後の効果は外れたら発動しない（ハンター技3、1,1で外す）
{
  const g = mk(['ハンター', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], ['とうせきき', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], [1, 1]);
  const t = run(g, ['atk:0:0:3'], []);
  ok(/回避/.test(t) && !/間接ダメージ/.test(t), '外れたら攻撃後ダメージなし\n' + t);
}
console.log(fails ? `NG ${fails}/${n}` : `OK ${n} checks`);
process.exit(fails ? 1 : 0);
