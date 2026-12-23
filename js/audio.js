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
    A.bgmGain.gain.value = A.bgm ? 0.5 : 0;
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
    // タイトル・デッキ構築：女神転生風。速い16分のシンセベース＋ドラム＋鋭いリード（Dマイナー）。1拍0.38秒×16拍
    title: {
      beat: 0.38, beats: 16,
      bar(t0, bar, dst, B) {
        const roots = [38, 34, 36, 33]; const S = B / 4;           // D Bb C A / 16分音符
        const bassPat = [0, 0, 12, 0, 0, 7, 0, 10, 0, 0, 12, 0, 7, 0, 10, 12];
        roots.forEach((r, c) => {
          const c0 = t0 + c * 4 * B, minor = [0, 3, 7, 12];
          bassPat.forEach((o, i) => { if (!(i % 4 === 1 && i !== 5 && o === 0)) tone(dst, { t: c0 + i * S, f: N(r + o), d: S * 1.6, v: 0.26, a: 0.003, type: 'sawtooth' }); });
          // 分散和音のアルペジオ（細かい上昇下降）
          for (let i = 0; i < 16; i++) tone(dst, { t: c0 + i * S, f: N(r + 24 + minor[[0, 1, 2, 3, 2, 1, 2, 3][i % 8]] + (bar % 2 ? 0 : 0)), d: S * 0.9, v: 0.045, a: 0.002, type: 'square' });
          // ドラム：キック1,3拍＋裏、スネア2,4拍、ハイハット8分
          [0, 2].forEach((b) => tone(dst, { t: c0 + b * B, f: 130, f2: 45, d: 0.18, v: 0.55, type: 'sine' }));
          tone(dst, { t: c0 + 2.5 * B, f: 130, f2: 45, d: 0.14, v: 0.4, type: 'sine' });
          [1, 3].forEach((b) => { noise(dst, { t: c0 + b * B, f: 2200, d: 0.14, v: 0.28, q: 0.7 }); tone(dst, { t: c0 + b * B, f: 220, f2: 140, d: 0.1, v: 0.15, type: 'triangle' }); });
          for (let h = 0; h < 8; h++) noise(dst, { t: c0 + h * B / 2, f: 8000, d: 0.035, v: h % 2 ? 0.05 : 0.09, ft: 'highpass' });
          tone(dst, { t: c0, f: N(r + 12), d: 4 * B, v: 0.05, a: 0.3, type: 'sawtooth' });
        });
        // リード：決めのリフ（2周に1回、上のオクターブ）
        const riff = bar % 2 ? [[0, 74], [1, 77], [2, 81], [3, 79], [4, 77], [6, 74], [8, 76], [9, 79], [10, 82], [12, 81], [14, 77]] : [[0, 81], [1.5, 79], [3, 77], [4, 74], [6, 77], [8, 79], [10, 76], [11, 74], [12, 72], [14, 74]];
        riff.forEach(([b, n]) => tone(dst, { t: t0 + b * B, f: N(n), d: B * 1.2, v: 0.1, a: 0.008, type: 'square' }));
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
    // 戦闘画面：速めで緊張感のある刻み（Eマイナー、8分のベース＋ドラム風ノイズ）。1拍0.3秒×16拍
    battle: {
      beat: 0.3, beats: 16,
      bar(t0, bar, dst, B) {
        const root = [40, 40, 36, 38][bar % 4];                  // E E C D
        for (let i = 0; i < 32; i++) tone(dst, { t: t0 + i * B / 2, f: N(root + (i % 8 === 6 ? 7 : i % 4 === 3 ? 12 : 0)), d: B * 0.45, v: 0.2, a: 0.004, type: 'sawtooth' });
        for (let b = 0; b < 16; b += 4) { tone(dst, { t: t0 + b * B, f: 110, f2: 45, d: 0.2, v: 0.5, type: 'sine' }); noise(dst, { t: t0 + (b + 2) * B, f: 1800, d: 0.12, v: 0.22, q: 0.8 }); }
        for (let b = 1; b < 16; b += 2) noise(dst, { t: t0 + b * B, f: 7000, d: 0.04, v: 0.07, ft: 'highpass' });
        const lead = [[0, 76], [1.5, 79], [3, 83], [4, 81], [6, 79], [8, 76], [9.5, 74], [11, 72], [12, 74], [14, 71]];
        lead.forEach(([b, n]) => tone(dst, { t: t0 + b * B, f: N(n + (bar % 2 ? 0 : 0)), d: B * 1.4, v: 0.09, a: 0.01, type: 'square' }));
        [[0, [52, 55, 59]], [8, [48, 52, 55]]].forEach(([b, ns]) => ns.forEach((n) => tone(dst, { t: t0 + b * B, f: N(n), d: 8 * B, v: 0.035, a: 0.4, type: 'triangle' })));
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
    const node = c.createGain(); node.gain.setValueAtTime(0, now); node.gain.linearRampToValueAtTime(1, now + 0.6); node.connect(A.bgmGain);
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
