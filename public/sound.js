// Бит собирается из шума и синусов, голос берётся у самого телефона. Файлов нет.
window.createSound = () => {
  let audio = null, bus = null, timers = [], speech = window.speechSynthesis || null;
  const sound = { on: false };

  // Браузеры разрешают звук только после касания.
  function unlock() {
    try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume(); } catch { /* останется текст */ }
  }
  let warmed = false;
  addEventListener('pointerdown', () => {
    unlock();
    if (!warmed && speech) { warmed = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speech.speak(u); }
  });

  const russian = () => (speech?.getVoices() || []).filter(v => /^ru/i.test(v.lang));
  sound.hasVoice = () => russian().length > 0;

  function hit(kind, at) {
    const gain = audio.createGain(); gain.connect(bus);
    if (kind === 'kick') {
      const o = audio.createOscillator(); o.frequency.setValueAtTime(135, at); o.frequency.exponentialRampToValueAtTime(42, at + .13);
      gain.gain.setValueAtTime(.95, at); gain.gain.exponentialRampToValueAtTime(.001, at + .3); o.connect(gain); o.start(at); o.stop(at + .32); return;
    }
    const length = kind === 'snare' ? .17 : .045, buffer = audio.createBuffer(1, audio.sampleRate * length, audio.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const noise = audio.createBufferSource(), filter = audio.createBiquadFilter();
    noise.buffer = buffer; filter.type = 'highpass'; filter.frequency.value = kind === 'snare' ? 1400 : 7500;
    gain.gain.value = kind === 'snare' ? .4 : .13; noise.connect(filter).connect(gain); noise.start(at);
  }
  function bass(freq, at, length) {
    const o = audio.createOscillator(), g = audio.createGain(), f = audio.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.value = 260;
    g.gain.setValueAtTime(.34, at); g.gain.exponentialRampToValueAtTime(.001, at + length); o.connect(f).connect(g).connect(bus); o.start(at); o.stop(at + length);
  }
  function beat(from, total, step) {
    if (!audio || audio.state !== 'running') return;
    bus = audio.createGain(); bus.gain.value = .5; bus.connect(audio.destination);
    const zero = audio.currentTime + .05 - from / 1000, s = step / 1000, notes = [49, 49, 58.3, 43.7];
    for (let i = 0; i * step < total; i++) {
      const t = zero + i * s, late = audio.currentTime;
      if (t > late) { hit(i % 2 ? 'snare' : 'kick', t); hit('hat', t); if (i % 2 === 0) bass(notes[(i >> 2) % 4], t, s * 1.6); }
      if (t + s / 2 > late) { hit('hat', t + s / 2); if (i % 4 === 1) hit('kick', t + s / 2); }
    }
  }
  function say(text, look, space) {
    if (!speech) return;
    const u = new SpeechSynthesisUtterance(text), voices = russian(), lady = look.body === 1;
    const wanted = voices.filter(v => (lady ? /milena|irina|svetlana|female|alena|катя|елена/i : /yuri|pavel|dmitry|male\b|юрий|павел/i).test(v.name));
    u.lang = 'ru-RU'; if (voices.length) u.voice = wanted[0] || voices[look.hair % voices.length];
    u.pitch = Math.max(.1, Math.min(2, [lady ? 1.15 : .85, .35, 1.9, .1][look.voice] + [.35, 0, -.12][look.age]));
    // Обычная скорость около 14 знаков в секунду: подгоняем, чтобы успеть до следующей строчки.
    u.rate = Math.max(.9, Math.min(1.7, text.length / 14 / (space / 1000 - .25)));
    speech.speak(u);
  }
  sound.stop = () => {
    timers.forEach(clearTimeout); timers = []; speech?.cancel();
    if (bus) { bus.disconnect(); bus = null; }
  };
  // Все телефоны считают от startedAt сервера, поэтому выступление идёт одновременно.
  sound.perform = ({ text, cues, beatMs, elapsed, look }) => {
    sound.stop();
    if (!sound.on) return;
    unlock();
    beat(elapsed, cues.at(-1), beatMs);
    text.forEach((line, i) => {
      const wait = cues[i] - elapsed;
      if (wait > -200) timers.push(setTimeout(() => { speech?.cancel(); say(line.text, look, cues[i + 1] - cues[i]); }, Math.max(0, wait)));
    });
  };
  sound.preview = look => { unlock(); speech?.cancel(); say('Раз, раз. Проверка микрофона.', look, 2400); };
  sound.bell = () => {
    unlock(); if (!audio) return;
    [[660, 0], [523, .42]].forEach(([f, t]) => { const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + t; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.16, at); g.gain.exponentialRampToValueAtTime(.001, at + .9); o.connect(g).connect(audio.destination); o.start(at); o.stop(at + .9); });
  };
  return sound;
};
