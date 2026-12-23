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
    // タイトル・準備画面：ゆっくり、荘厳で不穏（Dマイナー、鐘のような高音）。1拍0.6秒×16拍
    title: {
      beat: 0.6, beats: 16,
      bar(t0, bar, dst, B) {
        [[0, [50, 57, 62]], [4, [46, 53, 58]], [8, [43, 50, 55]], [12, [45, 52, 57]]].forEach(([b, ns]) => ns.forEach((n) => tone(dst, { t: t0 + b * B, f: N(n), d: 4 * B, v: 0.07, a: 1.0, type: 'sine' })));
        [[0, 38], [4, 34], [8, 31], [12, 33]].forEach(([b, n]) => tone(dst, { t: t0 + b * B, f: N(n), d: 4 * B, v: 0.34, a: 0.15, type: 'sawtooth' }));
        // 鐘のようなメロディ（8拍でひとまとまり）
        const mel = bar % 2 ? [[0, 81], [2, 77], [4, 76], [6, 74], [8, 72], [10, 74], [12, 76]] : [[0, 74], [2, 77], [4, 81], [6, 79], [8, 77], [10, 76], [12, 74]];
        mel.forEach(([b, n]) => { tone(dst, { t: t0 + b * B, f: N(n), d: 2.2, v: 0.1, a: 0.01, type: 'sine' }); tone(dst, { t: t0 + b * B, f: N(n) * 2.01, d: 1.2, v: 0.03, a: 0.01, type: 'sine' }); });
        noise(dst, { t: t0, f: 160, d: 0.6, v: 0.06, ft: 'lowpass' });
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
