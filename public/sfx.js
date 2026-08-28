/*
 * «صفقة» — تأثيرات صوتية مُولَّدة بـ Web Audio.
 * لا ملفات صوت: صفر تحميل، صفر تأخير، وتعمل بلا إنترنت بعد فتح الصفحة.
 * كل صوت قصير ومنخفض حتى لا يطغى على الكلام — الكلام هو اللعبة.
 */
(() => {
  'use strict';

  const STORE_MUTED = 'safqa.muted';
  let ctx = null;
  let master = null;
  let muted = localStorage.getItem(STORE_MUTED) === '1';
  let lastPlayAt = 0;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    return ctx;
  }

  /** iOS/Android لا يسمحان بالصوت قبل أول لمسة — نفكّ القفل عند أول تفاعل */
  function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }
  ['pointerdown', 'touchstart', 'keydown'].forEach((ev) =>
    document.addEventListener(ev, unlock, { passive: true }),
  );

  /** نغمة واحدة: تردد ثابت أو منزلق، بمغلّف يمنع الطقطقة */
  function tone({ freq, to, dur = 0.14, type = 'sine', gain = 0.18, at = 0 }) {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + at;
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  /** ضجيج قصير — للنقر والطقطقة */
  function noise({ dur = 0.06, gain = 0.06, at = 0, freq = 1400 }) {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + at;
    const frames = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, frames, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const env = c.createGain();
    env.gain.value = gain;
    src.connect(filter).connect(env).connect(master);
    src.start(t0);
  }

  const seq = (notes, opts = {}) =>
    notes.forEach((n, i) => tone({ ...opts, ...n, at: (n.at ?? 0) + i * (opts.step ?? 0.09) }));

  // ————— مكتبة الأصوات —————
  const SOUNDS = {
    // بداية جولة: ثلاث نغمات صاعدة — «انتبهوا، بدأنا»
    round: () => seq([{ freq: 523 }, { freq: 659 }, { freq: 880, dur: 0.3 }], { type: 'triangle', gain: 0.2, dur: 0.16, step: 0.11 }),
    // فتح السوق: نغمتان حادتان
    open: () => seq([{ freq: 784 }, { freq: 1047, dur: 0.22 }], { type: 'square', gain: 0.09, dur: 0.1, step: 0.08 }),
    // جلسة التفاوض: وتر دافئ هادئ يدعو للكلام
    talk: () => {
      [392, 494, 587].forEach((f, i) => tone({ freq: f, dur: 0.7, type: 'sine', gain: 0.09, at: i * 0.05 }));
    },
    // إغلاق السوق
    settle: () => seq([{ freq: 440 }, { freq: 330, dur: 0.32 }], { type: 'sine', gain: 0.13, dur: 0.16, step: 0.12 }),

    bid: () => tone({ freq: 660, to: 880, dur: 0.09, type: 'square', gain: 0.09 }),
    outbid: () => seq([{ freq: 494 }, { freq: 349, dur: 0.2 }], { type: 'sawtooth', gain: 0.09, dur: 0.11, step: 0.09 }),
    won: () => seq([{ freq: 523 }, { freq: 659 }, { freq: 784 }, { freq: 1047, dur: 0.34 }], { type: 'triangle', gain: 0.16, dur: 0.13, step: 0.075 }),
    lost: () => tone({ freq: 330, to: 180, dur: 0.28, type: 'sine', gain: 0.1 }),

    deal: () => seq([{ freq: 587 }, { freq: 587 }], { type: 'triangle', gain: 0.14, dur: 0.1, step: 0.14 }),
    dealOk: () => seq([{ freq: 523 }, { freq: 659 }, { freq: 784, dur: 0.3 }], { type: 'sine', gain: 0.15, dur: 0.12, step: 0.07 }),
    dealNo: () => tone({ freq: 220, to: 150, dur: 0.22, type: 'sawtooth', gain: 0.1 }),
    nudge: () => seq([{ freq: 880 }, { freq: 660 }], { type: 'sine', gain: 0.13, dur: 0.1, step: 0.11 }),

    // سر: رنّة عالية غامضة
    intel: () => seq([{ freq: 1319 }, { freq: 1760 }, { freq: 1568, dur: 0.4 }], { type: 'sine', gain: 0.1, dur: 0.14, step: 0.08 }),
    // حدث: انتفاخ منخفض مقلق
    event: () => {
      tone({ freq: 147, to: 98, dur: 0.75, type: 'sawtooth', gain: 0.11 });
      tone({ freq: 294, to: 196, dur: 0.6, type: 'sine', gain: 0.07, at: 0.05 });
    },
    coin: () => seq([{ freq: 1047 }, { freq: 1319, dur: 0.2 }], { type: 'triangle', gain: 0.1, dur: 0.07, step: 0.06 }),
    // آخر خمس ثوانٍ
    tick: () => noise({ dur: 0.04, gain: 0.05, freq: 2200 }),
    warn: () => tone({ freq: 392, to: 294, dur: 0.16, type: 'square', gain: 0.08 }),
    // النتائج
    fanfare: () => seq(
      [{ freq: 523 }, { freq: 659 }, { freq: 784 }, { freq: 1047 }, { freq: 784 }, { freq: 1047, dur: 0.6 }],
      { type: 'triangle', gain: 0.17, dur: 0.16, step: 0.13 },
    ),
    award: () => tone({ freq: 880, to: 1319, dur: 0.2, type: 'triangle', gain: 0.12 }),
  };

  function play(name) {
    if (muted) return;
    const fn = SOUNDS[name];
    if (!fn) return;
    // سقف أدنى بين الأصوات: عشر نغمات متزامنة تتحول إلى ضجيج
    const t = Date.now();
    if (name !== 'tick' && t - lastPlayAt < 45) return;
    lastPlayAt = t;
    try {
      if (!ensure()) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      fn();
    } catch { /* الصوت ترفيه لا أكثر — لا يُسقط اللعبة أبدًا */ }
  }

  window.SFX = {
    play,
    isMuted: () => muted,
    toggle() {
      muted = !muted;
      localStorage.setItem(STORE_MUTED, muted ? '1' : '0');
      if (!muted) play('bid');
      return muted;
    },
  };
})();
