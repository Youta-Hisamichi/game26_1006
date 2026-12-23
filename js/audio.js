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

  /* ---- BGM：Dm のフリジアン寄り。1拍=0.5秒、16拍で1周（32秒）---- */
  const BEAT = 0.5;
  const N = (n) => 440 * Math.pow(2, (n - 69) / 12);            // MIDIノート→Hz
  const ARP = [                                                   // [拍, ノート]  ゆっくりしたアルペジオ
    [0, 62], [1, 65], [2, 69], [3, 72], [4, 70], [5, 65], [6, 62], [7, 65],
    [8, 62], [9, 65], [10, 68], [11, 71], [12, 69], [13, 65], [14, 62], [15, 64],
  ];
  const BASS = [[0, 38], [4, 34], [8, 38], [12, 37]];             // D / Bb / D / C# の低音（重い響き）
  const PAD = [[0, [50, 53, 57]], [4, [46, 50, 53]], [8, [50, 53, 56]], [12, [49, 52, 57]]];
  function schedBar(t0, bar) {
    ARP.forEach(([b, n]) => tone(A.bgmGain, { t: t0 + b * BEAT, f: N(n + 12), d: 0.9, v: 0.13, a: 0.01, type: 'triangle' }));
    BASS.forEach(([b, n]) => tone(A.bgmGain, { t: t0 + b * BEAT, f: N(n), d: 3.6 * BEAT * 2, v: 0.32, a: 0.08, type: 'sawtooth' }));
    PAD.forEach(([b, ns]) => ns.forEach((n) => tone(A.bgmGain, { t: t0 + b * BEAT, f: N(n), d: 3.8 * BEAT, v: 0.05, a: 0.9, type: 'sine' })));
    if (bar % 2 === 1) [74, 72, 69].forEach((n, i) => tone(A.bgmGain, { t: t0 + (12 + i) * BEAT, f: N(n + 12), d: 1.4, v: 0.05, a: 0.05, type: 'square' })); // 遠くの旋律
    noise(A.bgmGain, { t: t0, f: 180, d: 0.4, v: 0.05, ft: 'lowpass' });
  }
  function pump() {
    if (!A.playing) return;
    while (A.next < A.ctx.currentTime + 1.5) { schedBar(A.next, A.step++); A.next += 16 * BEAT; }
  }
  function startBGM() {
    if (A.playing || !ensure()) return;
    A.playing = true; A.next = A.ctx.currentTime + 0.1; A.step = 0;
    pump(); A.timer = setInterval(pump, 500);
  }
  function stopBGM() { A.playing = false; clearInterval(A.timer); A.timer = null; }

  window.R5Audio = {
    state: A,
    sfx(name) { if (!A.sfx || !ensure()) return; try { (SFX[name] || SFX.click)(); } catch (e) { /* 音が鳴らなくても進行に影響させない */ } },
    config(c) { Object.assign(A, c); applyVol(); if (A.ctx) { if (A.bgm) startBGM(); else stopBGM(); } },
    unlock() { if (!ensure()) return; if (A.bgm) startBGM(); },
    startBGM, stopBGM,
  };
})();
