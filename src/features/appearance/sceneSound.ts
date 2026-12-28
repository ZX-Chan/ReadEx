import type { Illustration } from './appearance';

// A changing bed of filtered stereo noise, with short local sounds on a
// different loop. Nothing runs on the render thread for each audio sample.
const RATE = 24000;
const TAU = 2 * Math.PI;

function field(ctx: BaseAudioContext) {
  const sound = ctx.createBuffer(2, Math.floor(RATE * 6.73), RATE);
  const left = sound.getChannelData(0);
  const right = sound.getChannelData(1);
  for (let i = 0; i < left.length; ++i) {
    const center = (Math.random() - .5) * 1.6;
    left[i] = center + Math.random() - .5;
    right[i] = center + Math.random() - .5;
  }
  return sound;
}

type Detail = 'rain' | 'pine' | 'snow' | 'sakura';

function details(ctx: BaseAudioContext, key: Detail) {
  const buffer = ctx.createBuffer(2, RATE * 19, RATE);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const bell = key === 'sakura';
  const fire = key === 'snow';
  const lake = key === 'pine';
  const count = bell ? 7 : fire ? 105 : lake ? 43 : 360;
  for (let event = 0; event < count; ++event) {
    const start = Math.floor((bell ? (event + Math.random() * .8) / count : Math.random()) * left.length);
    const pan = .27 + .46 * Math.random();
    const hz = bell ? [392, 493.88, 587.33, 783.99][Math.floor(Math.random() * 4)]
      : 330 + Math.random() * (lake ? 460 : fire ? 970 : 2100);
    const decay = (bell ? .66 : fire ? .011 : lake ? .044 : .021) * (.5 + Math.random());
    const strength = (bell ? .095 : fire ? .34 : .19) * (.1 + .9 * Math.random() ** 2);
    const attack = bell ? .022 : fire ? .0007 : .003;
    let crackle = 0;
    let attenuation = strength;
    const release = Math.exp(-1 / (decay * RATE));
    for (let j = 0; j < RATE * decay * 6; ++j) {
      const t = j / RATE;
      const angle = TAU * hz * t;
      const level = attenuation * Math.min(1, t / attack);
      attenuation *= release;
      if (!bell) crackle = .68 * crackle + .55 * (Math.random() - .5);
      const sample = bell ? Math.sin(angle) + .25 * Math.sin(2.008 * angle) + .12 * Math.sin(3.13 * angle)
        : fire ? 1.5 * crackle + .2 * Math.sin(angle)
          : .66 * Math.sin(angle * (1 + t * 1.2)) + crackle;
      // Wrap the tails so shimmering bells and drops cross the loop boundary.
      const i = (start + j) % left.length;
      left[i] += level * sample * (1 - pan);
      right[i] += level * sample * pan;
    }
  }
  return buffer;
}

export function playScenery(
  ctx: BaseAudioContext, scene: Illustration, volume: number, seconds: number, onEnd: () => void,
) {
  const sources: AudioScheduledSourceNode[] = [];
  const bus = ctx.createGain();
  const envelope = ctx.createGain();
  const output = ctx.createGain();
  bus.connect(envelope).connect(output).connect(ctx.destination);
  const noise = field(ctx);
  const modulate = (parameter: AudioParam, period: number, depth: number) => {
    const lfo = ctx.createOscillator();
    const amplitude = ctx.createGain();
    lfo.frequency.value = 1 / period;
    amplitude.gain.value = depth;
    lfo.connect(amplitude).connect(parameter);
    sources.push(lfo);
  };
  const layer = (level: number, period: number, depth: number) => {
    const node = ctx.createGain();
    node.gain.value = level;
    modulate(node.gain, period, level * depth * .68);
    modulate(node.gain, period * 1.683, level * depth * .32);
    node.connect(bus);
    return node;
  };
  const loop = (buffer: AudioBuffer, rate: number, target: AudioNode) => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rate;
    source.connect(target);
    sources.push(source);
  };
  const band = (low: number, high: number, level: number, period: number, depth: number) => {
    const hp = ctx.createBiquadFilter();
    const lp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = low;
    lp.frequency.value = high;
    hp.Q.value = lp.Q.value = -3;
    modulate(lp.frequency, period * 1.214, high * depth * .28);
    hp.connect(lp).connect(layer(level, period, depth));
    loop(noise, .82 + Math.random() * .25, hp);
  };
  const tone = (hz: number, level: number, period: number, drift = 0) => {
    const note = ctx.createOscillator();
    note.frequency.value = hz;
    if (drift) modulate(note.frequency, period * 1.36, drift);
    note.connect(layer(level, period, .75));
    sources.push(note);
  };
  switch (scene) {
    case 'pine':
      band(75, 510, 1, 8.8, .4);
      band(410, 2720, .23, 4.2, .62);
      break;
    case 'coast':
      band(44, 420, 1.13, 8.6, .67);
      band(280, 3950, .31, 8.9, .92);
      break;
    case 'sakura':
      band(100, 625, .87, 11.2, .38);
      band(560, 3170, .22, 7.8, .61);
      break;
    case 'orbit':
      band(64, 325, .47, 17.3, .5);
      tone(146.83, .085, 28);
      tone(220, .068, 19);
      tone(293.66, .048, 15.7);
      tone(329.63, .03, 24.6);
      tone(440.18, .015, 10.5);
      break;
    case 'rain':
      band(92, 1370, .56, 13, .16);
      band(690, 6200, .25, 17, .22);
      break;
    case 'snow':
      band(55, 385, 1.3, 11.6, .22);
      band(260, 1460, .32, 2.8, .42);
      break;
    case 'whale':
      band(55, 340, 1.3, 13, .4);
      band(235, 1070, .34, 9, .5);
      tone(151, .026, 12, 24);
      loop(details(ctx, 'pine'), .56, layer(.65, 9, .32));
      break;
    case 'cloud':
      band(90, 680, .83, 15, .5);
      band(420, 2900, .2, 7, .43);
      loop(details(ctx, 'sakura'), 1.36, layer(.5, 11, .35));
      break;
  }
  if (scene === 'pine' || scene === 'sakura' || scene === 'rain' || scene === 'snow') {
    loop(details(ctx, scene), 1, bus);
  }

  const start = ctx.currentTime;
  const trim = scene === 'coast' ? .76 : scene === 'orbit' ? 1.18 : 1;
  bus.gain.setValueAtTime(0, start).linearRampToValueAtTime(trim, start + .55);
  const gain = (value: number) => .38 * (Math.max(0, Math.min(value, 100)) / 100) ** 1.18;
  output.gain.value = gain(volume);
  for (const source of sources) source.start(start);
  sources[0].onended = () => {
    for (const source of sources) source.disconnect();
    output.disconnect();
    onEnd();
  };
  // Schedule a hard stop on the audio clock too. In a minimized window
  // setTimeout may be throttled for minutes.
  const finishIn = (duration: number, fade = 2) => {
    const now = ctx.currentTime;
    const end = now + Math.max(.01, duration);
    envelope.gain.cancelAndHoldAtTime(now);
    if (end - fade > now) envelope.gain.linearRampToValueAtTime(1, Math.min(now + .25, end - fade))
      .setValueAtTime(1, end - fade);
    envelope.gain.linearRampToValueAtTime(0, end);
    for (const source of sources) source.stop(end);
  };
  finishIn(seconds);
  return {
    finishIn,
    setVolume: (value: number) => output.gain.setTargetAtTime(gain(value), ctx.currentTime, .035),
    release: () => finishIn(.22),
  };
}
