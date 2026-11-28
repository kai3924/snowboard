// snow-contact.wav uses Ryding's CC0 "footsteps in snow" recording (Freesound 94337)
// via the five default_snow_footstep takes in Luanti's Minetest Game.
// https://freesound.org/people/Ryding/sounds/94337/  https://creativecommons.org/publicdomain/zero/1.0/
// Three granular loops followed by two transient takes. Times are in seconds.
const recording = new URL('./assets/snow-contact.wav', import.meta.url);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

function smooth(parameter, target, time, duration = 0.09) {
  parameter.setTargetAtTime(target, time, duration);
}

function windBuffer(context) {
  // A shared low band forms the main gusts. Independent higher bands move the
  // air across both ears, without the phase cancellation of decorrelated bass.
  const rate = 24000;
  const frames = rate * 9;
  const buffer = context.createBuffer(2, frames, rate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  let seed = 7299;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  let common = 0;
  let breezeLeft = 0;
  let breezeRight = 0;
  let highLeft = 0;
  let highRight = 0;
  for (let i = 0; i < frames; i++) {
    const a = random();
    const b = random();
    common = 0.971 * common + 0.029 * (a + b);
    breezeLeft = 0.86 * breezeLeft + 0.14 * a;
    breezeRight = 0.86 * breezeRight + 0.14 * b;
    highLeft = 0.6 * highLeft + 0.4 * a;
    highRight = 0.6 * highRight + 0.4 * b;
    const phase = i / frames * Math.PI * 2;
    const gust = 0.82 + 0.12 * Math.sin(phase * 2) + 0.06 * Math.sin(phase * 5 + 1.2);
    left[i] = gust * (1.85 * common + 0.58 * breezeLeft + 0.10 * highLeft);
    right[i] = gust * (1.85 * common + 0.58 * breezeRight + 0.10 * highRight);
  }
  // Splice out the filter's startup transient, using identical times for both channels.
  const fade = 2400;
  for (const channel of [left, right]) {
    for (let i = 0; i < fade; i++) {
      const f = i / fade;
      channel[frames - fade + i] = channel[frames - fade + i] * (1 - f) + channel[i] * f;
    }
  }
  return buffer;
}

export function createAudio() {
  let context;
  let master;
  let contactBus;
  let wind;
  let contact;
  let samples;
  let muted = false;
  let active = false;
  let lastState;
  let suspendTimer;

  function loop(buffer, start, end, destination, pan = false) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = start;
    source.loopEnd = end;
    const level = context.createGain();
    level.gain.value = 0;
    source.connect(level);
    const panner = pan && context.createStereoPanner ? context.createStereoPanner() : null;
    if (panner) level.connect(panner).connect(destination);
    else level.connect(destination);
    source.start(0, start);
    return { source, level, panner };
  }

  async function loadRecording() {
    // Leave the wind and UI operational on unsupported audio devices or interrupted downloads.
    try {
      const response = await fetch(recording);
      if (!response.ok) return;
      samples = await context.decodeAudioData(await response.arrayBuffer());
      contact = {
        groom: loop(samples, 0, 6, contactBus),
        powder: loop(samples, 6, 13, contactBus),
        edge: loop(samples, 13, 18, contactBus, true),
      };
      if (lastState) update(lastState);
    } catch {
      // Browsers with no output device can reject decoding even when the file was fetched.
    }
  }

  function initialise() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return false;
    context = new Audio();
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 3;
    limiter.connect(context.destination);
    master = context.createGain();
    master.gain.value = 0;
    master.connect(limiter);
    contactBus = context.createGain();
    contactBus.gain.value = 1;
    contactBus.connect(master);
    const airTone = context.createBiquadFilter();
    airTone.type = 'lowpass';
    airTone.frequency.value = 700;
    airTone.Q.value = 0.32;
    airTone.connect(master);
    const hp = context.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 53;
    hp.Q.value = 0.6;
    hp.connect(airTone);
    const air = windBuffer(context);
    wind = loop(air, 0.1, air.duration, hp);
    wind.tone = airTone;
    void loadRecording();
    return true;
  }

  function applyVolume(duration = 0.04) {
    if (context) smooth(master.gain, active && !muted ? 0.77 : 0, context.currentTime, duration);
  }

  function start() {
    clearTimeout(suspendTimer);
    try {
      if (!context && !initialise()) return;
      active = true;
      // Call resume directly from the pointer or keyboard handler, before any await.
      if (context.state !== 'running') void context.resume().catch(() => {});
      applyVolume();
      if (lastState) update(lastState);
    } catch {
      // A blocked device or exhausted context quota must never block starting the run.
    }
  }

  function update(state) {
    lastState = state;
    if (!context || !active) return;
    const now = context.currentTime;
    const speed = state.riding ? Math.max(0, state.speed || 0) : 0;
    const motion = state.airborne ? 0 : clamp(speed / 3.4, 0, 1);
    const rush = clamp(speed / 28, 0, 1.5);
    const edge = clamp(Math.abs(state.edge || 0), 0, 1);
    const powder = clamp(Number(state.powder) || 0, 0, 1);

    smooth(wind.level.gain, 0.055 + 0.29 * rush ** 1.5, now, 0.34);
    smooth(wind.tone.frequency, 640 + 2800 * rush, now, 0.27);
    smooth(wind.source.playbackRate, 0.81 + 0.46 * rush, now, 0.38);

    if (!contact) return;
    const { groom, powder: soft, edge: bite } = contact;
    const rub = motion * (0.10 + 0.25 * rush ** 0.6);
    smooth(groom.level.gain, rub * (1 - powder) * (1 + 0.19 * edge), now);
    smooth(groom.source.playbackRate, 0.75 + 0.38 * rush + 0.11 * edge, now, 0.14);
    smooth(soft.level.gain, powder * motion * (0.22 + 0.21 * rush + 0.12 * edge), now, 0.12);
    smooth(soft.source.playbackRate, 0.74 + 0.36 * rush, now, 0.15);
    smooth(bite.level.gain, motion * edge ** 1.32 * (0.23 + 0.30 * rush) * (1 - 0.64 * powder), now, 0.065);
    smooth(bite.source.playbackRate, 0.78 + 0.20 * rush + 0.32 * edge, now);
    if (bite.panner) smooth(bite.panner.pan, clamp(state.edge || 0, -1, 1) * 0.26, now, 0.12);
  }

  function oneShot(offset, duration, rate, level, when, cutoff) {
    const source = context.createBufferSource();
    source.buffer = samples;
    source.playbackRate.value = rate;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    filter.Q.value = 0.55;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(level, when + 0.012);
    gain.gain.setTargetAtTime(0, when + duration / rate * 0.5, duration / rate * 0.15);
    source.connect(filter).connect(gain).connect(master);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    source.start(when, offset);
    source.stop(when + duration / rate);
  }

  function impact(crashed) {
    if (!active || !context) return;
    const time = context.currentTime;
    if (samples) {
      oneShot(18, 0.43, crashed ? 0.74 : 1.13, crashed ? 0.94 : 0.60, time, crashed ? 10200 : 7200);
      if (crashed) {
        oneShot(18.5, 0.44, 0.66, 0.62, time + 0.13, 4150);
        oneShot(6.5, 0.85, 0.88, 0.46, time + 0.19, 2400);
      }
    }
    const body = context.createOscillator();
    const thud = context.createGain();
    body.frequency.setValueAtTime(crashed ? 88 : 96, time);
    body.frequency.exponentialRampToValueAtTime(39, time + 0.135);
    thud.gain.setValueAtTime(0, time);
    thud.gain.linearRampToValueAtTime(crashed ? 0.29 : 0.15, time + 0.009);
    thud.gain.exponentialRampToValueAtTime(0.0001, time + 0.23);
    body.connect(thud).connect(master);
    body.onended = () => { body.disconnect(); thud.disconnect(); };
    body.start(time);
    body.stop(time + 0.24);
  }

  return {
    start,
    update,
    setMuted(value) {
      muted = Boolean(value);
      applyVolume();
    },
    crash: () => impact(true),
    land: () => impact(false),
    pause() {
      active = false;
      applyVolume(0.025);
      clearTimeout(suspendTimer);
      suspendTimer = setTimeout(() => {
        if (!active && context?.state === 'running') void context.suspend().catch(() => {});
      }, 180);
    },
  };
}
