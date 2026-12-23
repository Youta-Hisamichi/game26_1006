/* 5Round モック：BGM・効果音（WebAudioで合成。音声ファイル不要・file://で動く）
   BGM＝古いダンジョンRPG風の暗いマイナー調（ドローン＋ゆっくりしたアルペジオ＋低いベース）。 */
(function () {
  'use strict';
  const A = { bgm: true, sfx: true, vol: 0.6, ctx: null, master: null, bgmGain: null, sfxGain: null, timer: null, step: 0, next: 0, playing: false };

  function ensure() {
    if (!A.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      A.ctx = new AC();
      A.master = A.ctx.createGain(); A.master.connect(A.ctx.destination);
      A.bgmGain = A.ctx.createGain(); A.sfxGain = A.ctx.createGain();
      A.bgmGain.connect(A.master); A.sfxGain.connect(A.master);
      applyVol();
    }
    if (A.ctx.state === 'suspended') A.ctx.resume();
    return true;
  }
  function applyVol() {
    if (!A.ctx) return;
    A.master.gain.value = A.vol;
    A.bgmGain.gain.value = A.bgm ? 0.65 : 0;
    A.sfxGain.gain.value = A.sfx ? 1.8 : 0;
  }

  /* ---- 1音 ---- */
  function tone(dest, o) {
    const c = A.ctx, t = o.t || c.currentTime;
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + o.d);
    const v = o.v == null ? 0.2 : o.v, a = o.a == null ? 0.005 : o.a;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
    osc.connect(g); g.connect(dest);
    osc.start(t); osc.stop(t + o.d + 0.05);
  }
  function noise(dest, o) {
    const c = A.ctx, t = o.t || c.currentTime, n = Math.floor(c.sampleRate * o.d);
    const buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const fl = c.createBiquadFilter(); fl.type = o.ft || 'bandpass';
    fl.frequency.setValueAtTime(o.f, t); if (o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t + o.d);
    fl.Q.value = o.q || 1;
    const g = c.createGain(); g.gain.setValueAtTime(o.v == null ? 0.3 : o.v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
    src.connect(fl); fl.connect(g); g.connect(dest); src.start(t);
  }

  /* ---- 効果音 ---- */
  const SFX = {
    click() { tone(A.sfxGain, { f: 660, f2: 520, d: 0.06, v: 0.08, type: 'square' }); },
    atk() { noise(A.sfxGain, { f: 3500, f2: 500, d: 0.18, v: 0.35, q: 0.8 }); tone(A.sfxGain, { f: 520, f2: 140, d: 0.16, v: 0.12, type: 'sawtooth' }); },
    hit() { noise(A.sfxGain, { f: 900, f2: 200, d: 0.2, v: 0.6, q: 0.7, ft: 'lowpass' }); tone(A.sfxGain, { f: 180, f2: 50, d: 0.22, v: 0.5, type: 'square' }); },
    crit() { SFX.hit(); noise(A.sfxGain, { f: 6000, f2: 1200, d: 0.35, v: 0.35, q: 0.6, ft: 'highpass' });
      tone(A.sfxGain, { f: 880, f2: 1760, d: 0.25, v: 0.15, type: 'square', t: A.ctx.currentTime + 0.05 }); },
    zero() { tone(A.sfxGain, { f: 300, f2: 240, d: 0.14, v: 0.15, type: 'triangle' }); noise(A.sfxGain, { f: 2500, d: 0.08, v: 0.15, ft: 'highpass' }); },
    miss() { noise(A.sfxGain, { f: 1200, f2: 4500, d: 0.22, v: 0.2, q: 1.2 }); },
    heal() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(A.sfxGain, { f, d: 0.22, v: 0.12, type: 'triangle', t: A.ctx.currentTime + i * 0.07 })); },
    guard() { tone(A.sfxGain, { f: 220, f2: 330, d: 0.16, v: 0.18, type: 'square' }); noise(A.sfxGain, { f: 2200, d: 0.1, v: 0.25, q: 4 }); },
    move() { tone(A.sfxGain, { f: 330, f2: 660, d: 0.14, v: 0.1, type: 'triangle' }); },
    sup() { [392, 523.25, 587.33].forEach((f, i) => tone(A.sfxGain, { f, d: 0.16, v: 0.11, type: 'square', t: A.ctx.currentTime + i * 0.06 })); },
    die() { tone(A.sfxGain, { f: 260, f2: 40, d: 0.7, v: 0.3, type: 'sawtooth' }); noise(A.sfxGain, { f: 700, f2: 120, d: 0.6, v: 0.35, ft: 'lowpass' }); },
    start() { [196, 261.63, 329.63, 392].forEach((f, i) => tone(A.sfxGain, { f, d: 0.25, v: 0.13, type: 'square', t: A.ctx.currentTime + i * 0.09 })); },
    win() { [392, 392, 392, 523.25, 659.25, 783.99].forEach((f, i) => tone(A.sfxGain, { f, d: 0.32, v: 0.16, type: 'square', t: A.ctx.currentTime + [0, .14, .28, .45, .65, .85][i] })); },
    lose() { [329.63, 311.13, 293.66, 220].forEach((f, i) => tone(A.sfxGain, { f, d: 0.6, v: 0.18, type: 'triangle', t: A.ctx.currentTime + i * 0.35 })); },
  };

  /* ---- BGM：2曲（タイトル／戦闘）。曲ごとに専用ゲインを持ち、切り替え時にフェードする ---- */
  const N = (n) => 440 * Math.pow(2, (n - 69) / 12);            // MIDIノート→Hz
  const TRACKS = {
    // タイトル：壮大。ゆっくり広がる金管風の和音、ティンパニ、低い合唱風パッド、雄大な旋律（Dマイナー）。1拍0.75秒×16拍
    title: {
      beat: 0.75, beats: 16,
      bar(t0, bar, dst, B) {
        const ch = [[0, [50, 57, 62, 65]], [4, [46, 53, 58, 62]], [8, [43, 50, 55, 58]], [12, [45, 52, 57, 61]]];
        ch.forEach(([b, ns]) => ns.forEach((n, i) => {
          tone(dst, { t: t0 + b * B, f: N(n), d: 4.2 * B, v: 0.07, a: 0.9, type: 'sawtooth' });                 // 金管風
          tone(dst, { t: t0 + b * B, f: N(n + 12), d: 4.2 * B, v: 0.045 - i * 0.004, a: 1.4, type: 'sine' });    // 合唱風
        }));
        [[0, 26], [4, 22], [8, 19], [12, 21]].forEach(([b, n]) => tone(dst, { t: t0 + b * B, f: N(n + 12), d: 4 * B, v: 0.3, a: 0.2, type: 'sawtooth' }));
        // ティンパニ（各和音の頭と、小節終わりのロール）
        [0, 4, 8, 12].forEach((b) => tone(dst, { t: t0 + b * B, f: 95, f2: 55, d: 0.7, v: 0.5, type: 'sine' }));
        for (let i = 0; i < 6; i++) tone(dst, { t: t0 + 14 * B + i * 0.12, f: 85, f2: 60, d: 0.3, v: 0.12 + i * 0.05, type: 'sine' });
        // 雄大な旋律
        const mel = bar % 2 ? [[0, 74], [2, 77], [3, 81], [4, 79], [6, 77], [8, 74], [10, 72], [12, 73], [14, 74]] : [[0, 69], [2, 74], [3, 77], [4, 77], [6, 74], [8, 70], [10, 74], [12, 76], [14, 73]];
        mel.forEach(([b, n]) => { tone(dst, { t: t0 + b * B, f: N(n), d: 2.4, v: 0.085, a: 0.15, type: 'sawtooth' }); tone(dst, { t: t0 + b * B, f: N(n + 12), d: 1.8, v: 0.035, a: 0.1, type: 'sine' }); });
        noise(dst, { t: t0, f: 200, d: 1.2, v: 0.08, ft: 'lowpass' });
      },
    },
    // デッキ構築（キャラ選択）：薄暗い地下の拠点。やわらかい和音パッドと、ゆっくり爪弾く小さな旋律（Aマイナー寄り）。低いうなり音は使わない。1拍0.7秒×16拍
    builder: {
      beat: 0.7, beats: 16, gain: 2.4,
      bar(t0, bar, dst, B) {
        const ch = [[0, [57, 60, 64]], [4, [53, 57, 60]], [8, [55, 59, 62]], [12, [52, 56, 59]]];   // Am F G E
        ch.forEach(([b, ns]) => ns.forEach((n) => tone(dst, { t: t0 + b * B, f: N(n), d: 4.4 * B, v: 0.05, a: 1.2, type: 'triangle' })));
        ch.forEach(([b, ns]) => tone(dst, { t: t0 + b * B, f: N(ns[0] - 24), d: 3.6 * B, v: 0.11, a: 0.4, type: 'sine' }));
        // 爪弾く旋律（ハープのような減衰音、少し遅れて反響）
        const mel = bar % 2 ? [[0, 76], [1, 72], [2, 69], [4, 77], [5, 72], [6, 69], [8, 74], [9, 71], [10, 67], [12, 68], [13, 71], [14, 76]] : [[0, 69], [1, 72], [2, 76], [4, 72], [5, 77], [6, 81], [8, 79], [9, 74], [10, 71], [12, 76], [13, 71], [14, 68]];
        mel.forEach(([b, n]) => { const t = t0 + b * B; tone(dst, { t, f: N(n), d: 1.3, v: 0.08, a: 0.005, type: 'triangle' }); tone(dst, { t: t + 0.35, f: N(n), d: 0.9, v: 0.03, a: 0.005, type: 'triangle' }); });
        noise(dst, { t: t0 + 7 * B, f: 140, d: 1.2, v: 0.03, ft: 'lowpass' });
      },
    },
    // 行動プラン中：ウィザードリィ風。低い鼓動のようなパルス＋不気味な反復音形＋ときおり響く単音（Aマイナー、ゆっくり）。1拍0.5秒×16拍
    plan: {
      beat: 0.5, beats: 16,
      bar(t0, bar, dst, B) {
        const roots = [33, 34, 33, 32]; const mel = [[0, 69], [2, 72], [3, 71], [6, 68], [8, 69], [10, 76], [11, 75], [14, 71]];
        roots.forEach((r, c) => {
          const c0 = t0 + c * 4 * B;
          for (let i = 0; i < 8; i++) tone(dst, { t: c0 + i * B / 2, f: N(r + 24 + [0, 3, 7, 3, 0, 3, 7, 10][i] + (c === 1 ? 0 : 0)), d: B * 0.4, v: 0.055, a: 0.004, type: 'square' });
          tone(dst, { t: c0, f: N(r), d: 4 * B, v: 0.3, a: 0.1, type: 'sawtooth' });
          tone(dst, { t: c0, f: 60, f2: 40, d: 0.25, v: 0.4, type: 'sine' }); tone(dst, { t: c0 + 2 * B, f: 60, f2: 40, d: 0.25, v: 0.3, type: 'sine' });
          noise(dst, { t: c0 + 3 * B, f: 150, d: 0.5, v: 0.07, ft: 'lowpass' });
        });
        mel.forEach(([b, n]) => tone(dst, { t: t0 + b * B, f: N(n + (bar % 2 ? 0 : -12) + 12), d: 1.3, v: 0.08, a: 0.02, type: 'triangle' }));
        [[0, [45, 48, 52]], [8, [44, 47, 52]]].forEach(([b, ns]) => ns.forEach((n) => tone(dst, { t: t0 + b * B, f: N(n), d: 8 * B, v: 0.04, a: 1.5, type: 'sine' })));
      },
    },
    // 戦闘画面：ドラクエ＋ウィザードリィ風。疾走する弦の16分刻み、オクターブで駆けるベース、重めのドラム、勇壮だが暗い旋律（Eマイナー：Em C Am B）。1拍0.3秒×16拍
    battle: {
      beat: 0.3, beats: 16,
      bar(t0, bar, dst, B) {
        const S = B / 4;
        const prog = [[40, [64, 67, 71]], [36, [64, 67, 72]], [33, [64, 69, 72]], [35, [63, 66, 71]]];
        prog.forEach(([r, tri], c) => {
          const c0 = t0 + c * 4 * B;
          for (let i = 0; i < 16; i++) tone(dst, { t: c0 + i * S, f: N(tri[[0, 1, 2, 1][i % 4]] + (i % 8 > 3 ? 12 : 0)), d: S * 0.85, v: 0.04, a: 0.003, type: 'sawtooth' });   // 弦の16分刻み
          for (let i = 0; i < 8; i++) tone(dst, { t: c0 + i * B / 2, f: N(r + (i % 2 ? 12 : 0)), d: B * 0.42, v: 0.24, a: 0.004, type: 'sawtooth' });                       // 駆けるオクターブベース
          [0, 2].forEach((b) => tone(dst, { t: c0 + b * B, f: 120, f2: 45, d: 0.2, v: 0.55, type: 'sine' }));
          tone(dst, { t: c0 + 2.5 * B, f: 120, f2: 45, d: 0.16, v: 0.35, type: 'sine' });
          [1, 3].forEach((b) => { noise(dst, { t: c0 + b * B, f: 2400, d: 0.16, v: 0.3, q: 0.7 }); tone(dst, { t: c0 + b * B, f: 200, f2: 120, d: 0.1, v: 0.14, type: 'triangle' }); });
          for (let h = 0; h < 8; h++) noise(dst, { t: c0 + h * B / 2, f: 8000, d: 0.03, v: h % 2 ? 0.04 : 0.07, ft: 'highpass' });
        });
        const A_ = [[0, 76, 1], [1, 79, 1], [2, 83, 2], [4, 84, 1.5], [5.5, 83, 0.5], [6, 79, 2], [8, 81, 1.5], [9.5, 84, 0.5], [10, 88, 2], [12, 87, 1.5], [13.5, 83, 0.5], [14, 78, 2]];
        const B_ = [[0, 83, 1], [1, 79, 1], [2, 76, 2], [4, 84, 1], [5, 79, 1], [6, 76, 2], [8, 81, 1], [9, 84, 1], [10, 88, 1], [11, 86, 1], [12, 83, 1.5], [13.5, 87, 0.5], [14, 90, 2]];
        (bar % 2 ? B_ : A_).forEach(([b, n, d]) => { tone(dst, { t: t0 + b * B, f: N(n), d: d * B * 0.95, v: 0.1, a: 0.01, type: 'square' }); tone(dst, { t: t0 + b * B, f: N(n - 12), d: d * B * 0.95, v: 0.035, a: 0.02, type: 'sawtooth' }); });
        for (let i = 0; i < 4; i++) noise(dst, { t: t0 + 15 * B + i * S, f: 3000, d: 0.08, v: 0.12 + i * 0.03, q: 0.8 });   // 小節終わりのスネアロール
      },
    },
  };
  function pump() {
    const T = A.cur; if (!A.playing || !T) return;
    const tr = TRACKS[T.name];
    while (A.next < A.ctx.currentTime + 1.5) { tr.bar(A.next, A.step++, T.node, tr.beat); A.next += tr.beats * tr.beat; }
  }
  function setTrack(name) {
    A.want = name;
    if (!A.bgm || !ensure() || !TRACKS[name]) return;
    if (A.playing && A.cur && A.cur.name === name) return;
    const c = A.ctx, now = c.currentTime;
    if (A.cur) { const old = A.cur.node; old.gain.cancelScheduledValues(now); old.gain.setValueAtTime(old.gain.value, now); old.gain.linearRampToValueAtTime(0, now + 0.5); setTimeout(() => old.disconnect(), 800); }
    const node = c.createGain(); node.gain.setValueAtTime(0, now); node.gain.linearRampToValueAtTime(TRACKS[name].gain || 1, now + 0.6); node.connect(A.bgmGain);
    A.cur = { name, node }; A.playing = true; A.next = now + 0.15; A.step = 0;
    pump(); if (!A.timer) A.timer = setInterval(pump, 400);
  }
  function startBGM() { setTrack(A.want || 'title'); }
  function stopBGM() {
    A.playing = false; clearInterval(A.timer); A.timer = null;
    if (A.cur && A.ctx) { const n = A.cur.node, now = A.ctx.currentTime; n.gain.cancelScheduledValues(now); n.gain.setValueAtTime(n.gain.value, now); n.gain.linearRampToValueAtTime(0, now + 0.3); setTimeout(() => n.disconnect(), 500); }
    A.cur = null;
  }

  window.R5Audio = {
    state: A,
    sfx(name) { if (!A.sfx || !ensure()) return; try { (SFX[name] || SFX.click)(); } catch (e) { /* 音が鳴らなくても進行に影響させない */ } },
    config(c) { Object.assign(A, c); applyVol(); if (A.ctx) { if (A.bgm) startBGM(); else stopBGM(); } },
    unlock() { if (!ensure()) return; if (A.bgm) startBGM(); },
    track: setTrack, startBGM, stopBGM,
  };
})();
