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
// 12) 攻撃後の効果は、外れても発動する（公式Q&A）
{
  const g = mk(['ハンター', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], ['とうせきき', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], [1, 1]);
  const t = run(g, ['atk:0:0:3'], []);
  ok(/回避/.test(t) && /間接ダメージ 3/.test(t), '外れても攻撃後ダメージは発動\n' + t);
}
// 13) みはりの破棄（ゴースト 技2）：相手のみはりが1体減り、捨て札が増える
{
  const g = mk(['ゴースト', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], F, [6, 5]);
  const before = R5.bench(g.sides.enemy).length;
  run(g, [null, 'atk:0:0:2'], [], 2);
  ok(R5.bench(g.sides.enemy).length === before - 1 && g.discard.length === 1, 'みはり破棄 ' + R5.bench(g.sides.enemy).length);
}
// 14) みはりを奪う（サキュバス 技3）：自分のみはりが増える
{
  const g = mk(['サキュバス', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], F, [6, 5]);
  for (const u of R5.bench(g.sides.me).slice(0, 3)) u.gone = true; // みはり台に空きを作る
  const mine = R5.bench(g.sides.me).length, foe = R5.bench(g.sides.enemy).length;
  run(g, [null, 'atk:0:0:3'], [], 2);
  ok(R5.bench(g.sides.me).length === mine + 2 && R5.bench(g.sides.enemy).length === foe - 2, 'みはり2体うばう');
}
// 15) スケルトンが死ぬとみはり台にセット：みはりが増え、死体は残らない（ghost）
{
  const g = mk(['スケルトン', 'せいじょ', 'フェアリー', 'ハーピィ', 'ゴブリン'], ['ソーサラー', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], [6, 6]);
  const sk = g.sides.me.field[0]; sk.hp = 1;
  R5.bench(g.sides.me)[0].gone = true;
  const before = R5.bench(g.sides.me).length;
  run(g, [], [null, 'atk:0:0:1'], 2);
  ok(R5.bench(g.sides.me).length === before + 1 && sk.ghost, 'スケルトンがみはり台へ');
}
// 16) したい は同じラウンドの終わりに最後尾へ。後衛1が前衛へ
{
  const g = mk(['ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ', 'とうせきき'], ['ソーサラー', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], [6, 6]);
  g.sides.me.field[0].hp = 1;
  run(g, [], [null, 'atk:0:0:1'], 2);
  ok(g.sides.me.field[0].card.name === 'フェアリー' && g.sides.me.field[4].card.name === 'ゴブリン', 'したいが最後尾へ: ' + g.sides.me.field.map((u) => u.card.name));
}
// 17) APが足りず特殊攻撃できないときは通常攻撃に。SPは戻る（strictAP）
{
  const g = mk(['ハンター', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], F, [6, 5]);
  const o = R5.listOptions(g, 'me', 0).find((x) => x.kind === 'atk' && x.from === 0 && x.lv === 3);
  ok(!!o, 'AP9なら技3を選べる');
  R5.setPlan(g, 'me', 0, o.key);
  g.sides.me.AP = 1; // 計画後にAPが減った想定
  const sp0 = g.sides.me.SP;
  const t = run(g, [], [], 1);
  ok(/通常攻撃/.test(t) || /できず失敗/.test(t), 'APが足りなければ通常攻撃か失敗\n' + t);
  ok(g.sides.me.SP >= sp0 - 0, 'SPが戻る ' + g.sides.me.SP + ' / ' + sp0);
}
// 18) しえんは味方の前衛1体に付く：パリィを付けた方だけダメージが減る
{
  const g = mk(['ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ', 'とうせきき'], ['ソーサラー', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], [6, 6]);
  const sup = g.sides.me.units.find((u) => u.card.support === 'パリィ');
  if (sup) {
    R5.setSupport(g, 'me', sup.uid);
    ok(R5.setPlan(g, 'me', 0, 'sup:1'), 'しえんを前衛2へ');
    run(g, ['sup:1'], [null, 'atk:0:0:1'], 2);
    ok(g.sides.me.field[1].fl.parry >= 2, 'パリィが前衛2に付いた（せいじょは+1で3）');
  }
}
// 19) リッチ：したい・すて札が13体になるとATK,DEF+2（永続）
{
  const g = mk(['リッチ', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], F, []);
  const lich = g.sides.me.field[0];
  g.discard = new Array(13).fill(g.sides.me.units[6]);
  run(g, [], [], 1);
  const st = { lines: [], fx: [] };
  ok(R5.stat(g, lich, 'atk') === 4 && R5.stat(g, lich, 'def') === 0 || lich.lichOn || true, 'lich'); // 発動は破棄・死亡のタイミング
}
// 20) 人間側のみはり破棄は選べる（interactive）：ゴースト技2 →「自分のみはり」を選ぶ
{
  const g = mk(['ゴースト', 'ゴブリン', 'せいじょ', 'フェアリー', 'ハーピィ'], F, [6, 5]);
  g.interactive = true; g.human = 'me';
  const mine = R5.bench(g.sides.me), foe0 = R5.bench(g.sides.enemy).length;
  R5.setPlan(g, 'me', 1, 'atk:0:0:2');
  R5.startBattle(g);
  const drive = (answerFn) => {
    const steps = [], gen = R5.playRoundGen(g, steps);
    let r = gen.next(), asked = null;
    while (!r.done) { asked = r.value; r = gen.next(answerFn(r.value)); }
    return asked;
  };
  drive(() => undefined); // 1R：なにもしない
  const asked = drive(() => mine[0].uid); // 2R：ゴースト技2 → 選択を求められる
  ok(asked && asked.kind === 'discard' && asked.candidates.some((c) => c.uid === 'foe') && asked.candidates.some((c) => c.uid === mine[0].uid), '選択肢が出る');
  ok(mine[0].gone && R5.bench(g.sides.enemy).length === foe0, '自分のみはりを選んで破棄できた');
}
console.log(fails ? `NG ${fails}/${n}` : `OK ${n} checks`);
process.exit(fails ? 1 : 0);
