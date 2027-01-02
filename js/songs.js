// Milestone 94 (F35): how their instruments sound, and playing one song with a start and a stop. Shared by the world
// (sound.js, the Book) and the Chronicle at home and online (wiki-songs.js), so a song sounds the same everywhere.
// Everything is made here with Web Audio from the notes: there are no sound files.

/** the frequency of a step of a people's scale (another octave below 0 and above the last step) */
export function freqOf(s, step) {
  const n = s.steps.length, oct = Math.floor(step / n), i = ((step % n) + n) % n;
  return s.root * 2 ** (oct + s.steps[i] / 1200);
}
/** two seconds of noise: breath, wood and skin are made from it */
export function noise(ac) {
  const n = ac.sampleRate * 2, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

export function instruments(ac, noiseBuf) {
  function noiseBurst(dest, t, dur, type, f, q, peak, attack = .002) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf; const off = Math.random() * 1.5;
    const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(.0005, t + dur);
    s.connect(fl).connect(g).connect(dest); s.start(t, off, dur + .05);
    return fl;
  }
  const ks = new Map(); // Karplus-Strong buffers by frequency
  function pluck(f) {
    const k = Math.round(f); if (ks.has(k)) return ks.get(k);
    const sr = ac.sampleRate, n = Math.floor(sr * 1.4), b = ac.createBuffer(1, n, sr), d = b.getChannelData(0);
    const p = Math.max(2, Math.round(sr / f)), line = new Float32Array(p);
    for (let i = 0; i < p; i++) line[i] = Math.random() * 2 - 1;
    for (let i = 0, j = 0; i < n; i++, j = (j + 1) % p) { const nx = line[(j + 1) % p]; d[i] = line[j]; line[j] = (line[j] + nx) * .4985; }
    ks.set(k, b); if (ks.size > 80) ks.delete(ks.keys().next().value);
    return b;
  }
  /** one note on an instrument */
  function note(inst, f, t, dur, pan, gain, busNode, step = 0) {
    const g = ac.createGain(); g.gain.value = gain; const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(busNode);
    const end = t + dur;
    if (inst === 'voice') {
      const o = ac.createOscillator(), e = ac.createGain(), f1 = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(), vib = ac.createOscillator(), vg = ac.createGain();
      o.type = 'sawtooth'; o.frequency.value = f; f1.type = f2.type = 'bandpass'; f1.frequency.value = 650; f2.frequency.value = 1100; f1.Q.value = 5; f2.Q.value = 6;
      vib.frequency.value = 5.2; vg.gain.value = f * .012; vib.connect(vg).connect(o.frequency);
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(.5, t + .06); e.gain.setValueAtTime(.5, end - .06); e.gain.linearRampToValueAtTime(0, end);
      o.connect(f1).connect(e); o.connect(f2).connect(e); e.connect(g); o.start(t); o.stop(end + .02); vib.start(t); vib.stop(end + .02);
    } else if (inst === 'pipe') {
      const o = ac.createOscillator(), e = ac.createGain(); o.type = 'sine'; o.frequency.value = f * 2;
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(.35, t + .05); e.gain.setValueAtTime(.35, end - .05); e.gain.linearRampToValueAtTime(0, end);
      o.connect(e).connect(g); o.start(t); o.stop(end + .02);
      noiseBurst(g, t, Math.min(dur, .4), 'bandpass', f * 2, 3, .08, .04); // the breath
    } else if (inst === 'string') {
      const s = ac.createBufferSource(); s.buffer = pluck(f); const e = ac.createGain(); e.gain.value = .7;
      s.connect(e).connect(g); s.start(t); s.stop(t + Math.min(1.4, dur + .6));
    } else if (inst === 'drum') {
      // a drum knows no notes: high steps are the rim, low steps the middle
      const o = ac.createOscillator(), e = ac.createGain(), base = 70 + ((step % 3) + 3) % 3 * 25;
      o.frequency.setValueAtTime(base * 2.2, t); o.frequency.exponentialRampToValueAtTime(base, t + .12);
      e.gain.setValueAtTime(.9, t); e.gain.exponentialRampToValueAtTime(.001, t + .45);
      o.connect(e).connect(g); o.start(t); o.stop(t + .5);
      noiseBurst(g, t, .06, 'lowpass', 1200, .7, .3);
    } else if (inst === 'sticks') {
      noiseBurst(g, t, .04, 'bandpass', 1800 + (step % 5) * 250, 6, .9);
    } else {
      for (let i = 0; i < 3; i++) noiseBurst(g, t + i * .008, .03, 'bandpass', 1100, 1.2, .7); // clap
    }
  }
  return { note, noiseBurst };
}

/**
 * One song at a time. ready() gives { ac, note, dest } at a press (browsers only allow sound after one), or null when
 * there is no sound here. onchange hears every start and stop, also the end of a song.
 */
export function songPlayer(ready) {
  let now = null;   // { key, gain, ac, end, timer }
  const P = {
    onchange: () => {},
    /** the song that plays, or null */
    get playing() { return now?.key ?? null; },
    /** start this song; when it is the one that plays: stop it */
    toggle(key, song, scale, inst) {
      const same = now?.key === key; P.stop();
      if (same || !song?.notes?.length || !(song.tempo > 0) || !scale?.steps?.length) return;
      const r = ready(); if (!r) return;
      const { ac, note, dest } = r, gain = ac.createGain(), beat = 60 / song.tempo; gain.connect(dest);
      let t = ac.currentTime + .05;
      for (const [s, b] of song.notes) { note(inst, freqOf(scale, s), t, b * beat, 0, .9, gain, s); t += b * beat; }
      now = { key, gain, ac, end: t, timer: setInterval(() => { if (ac.currentTime > t) done(.6); }, 100) };
      P.onchange();
    },
    stop() { if (now) done(.03); },
  };
  /** let it fade in so many seconds: short after a stop, long enough for the last string at the end */
  function done(fade) {
    const n = now; now = null; clearInterval(n.timer);
    n.gain.gain.setTargetAtTime(0, n.ac.currentTime, fade / 3);
    setTimeout(() => n.gain.disconnect(), fade * 1000 + 200);
    P.onchange();
  }
  return P;
}
