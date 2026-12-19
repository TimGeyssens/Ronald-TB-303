// The same voice runs on the audio thread, in the compatibility player and in WAV renders.
export const defaults = Object.freeze({
  tuning: 50, cutoff: 37, resonance: 67, env: 64, decay: 44,
  accent: 72, volume: 68, waveform: 'saw', bpm: 128
});

const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const rate = (time, sr) => -Math.expm1(-1 / (time * sr));

function blep(phase, increment) {
  if (phase < increment) {
    const t = phase / increment;
    return t + t - t * t - 1;
  }
  if (phase > 1 - increment) {
    const t = (phase - 1) / increment;
    return t * t + t + t + 1;
  }
  return 0;
}

// Smooth bounded soft clipper, with unity slope around zero.
function sat(x) {
  x = clamp(x, -3, 3);
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
}

const bias = .065;
const biasOffset = sat(bias);

export class BassVoice {
  constructor(sampleRate, state, onStep = () => {}) {
    this.sr = sampleRate;
    this.onStep = onStep;
    this.setState(state);
    this.params = { ...this.target };
    this.step = -1;
    this.running = this.held = this.tied = false;
    this.clock = this.preview = 0;
    this.pitch = this.targetPitch = 36;
    this.phase = this.env = this.envSmooth = this.vca = this.amp = 0;
    this.accent = this.sweep = this.punch = 0;
    this.z1 = this.z2 = this.z3 = this.z4 = this.dc = 0;
    this.control = 0;
    this.driveLow = this.driveTone = 0;
    this.tighten = rate(1 / (2 * Math.PI * 200), sampleRate);
    this.toneRollOff = rate(1 / (2 * Math.PI * 4950), sampleRate);
    this.porta = rate(.031, sampleRate);
    this.rise = rate(.0016, sampleRate);
    this.release = rate(.010, sampleRate);
    this.attack = rate(.0011, sampleRate);
    this.recovery = rate(.046, sampleRate);
    this.punchDecay = Math.exp(-1 / (.126 * sampleRate));
    this.fall = Math.exp(-1 / (.94 * sampleRate));
    this.blockDC = rate(1 / (2 * Math.PI * 18), sampleRate);
    this.smooth = rate(.010 / 8, sampleRate);
    this.envelopeSpeed = this.fall;
  }
  setState({ sound, pattern }) {
    this.pattern = pattern;
    this.speed = sound.bpm / (15 * this.sr);
    this.target = {
      tune: sound.tuning / 50 - 1,
      freq: sound.cutoff * .01,
      q: sound.resonance * .01,
      mod: sound.env * .01,
      decay: sound.decay * .01,
      accent: sound.accent * .01,
      volume: sound.volume * .01,
      drive: clamp(sound.drive ?? 0, 0, 1),
      square: +(sound.waveform === 'square')
    };
  }
  message(data) {
    if (data.state) this.setState(data.state);
    switch (data.type) {
      case 'start':
        this.running = true;
        this.step = -1;
        this.clock = 1;
        this.preview = 0;
        this.tied = false;
        break;
      case 'stop':
        this.held = this.tied = this.running = false;
        this.preview = 0;
        this.step = -1;
        break;
      case 'note':
        if (!this.running) {
          this.tied = false;
          this.trigger(data.note);
          this.preview = Math.floor((data.duration || .24) * this.sr);
        }
        break;
      case 'release':
        if (!this.running) {
          this.held = false;
          this.preview = 0;
        }
        break;
    }
  }
  trigger(note) {
    if (!note || !note.on) {
      this.tied = this.held = false;
      return;
    }
    this.targetPitch = note.pitch;
    if (!this.tied) {
      this.pitch = note.pitch;
      this.amp = this.env = 1;
      this.accent = +note.accent;
      this.punch = this.accent;
    } else if (note.accent) {
      this.punch = 1;
      this.accent = 1;
    }
    this.held = true;
    this.tied = note.slide;
  }
  updateControl() {
    const a = this.smooth, p = this.params, t = this.target;
    p.tune += a * (t.tune - p.tune);
    p.freq += a * (t.freq - p.freq);
    p.q += a * (t.q - p.q);
    p.mod += a * (t.mod - p.mod);
    p.accent += a * (t.accent - p.accent);
    p.volume += a * (t.volume - p.volume);
    p.drive += a * (t.drive - p.drive);
    p.square += a * (t.square - p.square);
    p.decay += a * (t.decay - p.decay);

    // Slew pitch in semitones. A slide carries the old filter and amplifier envelopes.
    this.inc = 440 * Math.pow(2, (this.pitch + p.tune - 69) / 12) / this.sr;
    this.width = clamp(.478 - this.inc * this.sr * .00029, .33, .475);
    const decay = this.accent ? .076 : .046 * Math.pow(25, p.decay);
    this.envelopeSpeed = Math.exp(-1 / (decay * this.sr));
    this.accentRise = rate(.003 + .024 * p.q, this.sr);
    const octaves = 6.35 * p.freq + (this.pitch - 36) * .014
      + (this.envSmooth * (5.06 - p.freq) - .55) * p.mod
      + this.sweep * p.accent * 2.25;
    const hz = clamp(44 * Math.pow(2, octaves), 30, Math.min(11500, .34 * this.sr));
    const g = Math.tan(Math.PI * hz / this.sr);
    this.G = g / (1 + g);
    this.feedback = 3.92 * Math.pow(p.q, .82);
    this.compensate = 1 + this.feedback * .66;
  }
  render(output) {
    for (let n = 0; n < output.length; n++) {
      if (this.running) {
        if (this.clock >= 1) {
          this.clock -= 1;
          this.step = (this.step + 1) % this.pattern.length;
          this.trigger(this.pattern[this.step]);
          this.onStep(this.step, n);
        }
        if (this.clock >= .56 && !this.tied) this.held = false;
        this.clock += this.speed;
      } else if (this.preview > 0 && --this.preview === 0) {
        this.held = false;
      }
      this.pitch += this.porta * (this.targetPitch - this.pitch);
      if ((this.control++ & 7) === 0) this.updateControl();
      const p = this.params;
      this.envSmooth += this.attack * (this.env - this.envSmooth);
      this.env *= this.envelopeSpeed;
      // A fully tied loop never opens a new gate. Keep a sustain level
      // beneath the initial decay instead of letting the voice disappear.
      if (this.held) this.amp = Math.max(.6, this.amp * this.fall);
      this.punch *= this.punchDecay;
      const boost = this.accent * this.envSmooth;
      this.sweep += (boost > this.sweep ? this.accentRise : this.recovery) * (boost - this.sweep);
      const gain = this.held ? this.amp * (.64 + .57 * this.punch * p.accent) : 0;
      this.vca += (gain > this.vca ? this.rise : this.release) * (gain - this.vca);

      const phase = this.phase, d = this.inc;
      const jump = blep(phase, d);
      const saw = 2 * phase - 1 - jump;
      let edge = phase - this.width;
      if (edge < 0) edge += 1;
      const pulse = ((phase < this.width ? -1 : 1) - jump + blep(edge, d)) * .78;
      const signal = saw + (pulse - saw) * p.square;
      this.phase += d;
      if (this.phase >= 1) this.phase -= 1;

      // Four trapezoidal one-poles. Solve the instantaneous feedback term
      // before advancing the integrators, then saturate the input stage.
      const k = this.feedback, G = this.G, g2 = G * G;
      const memory = (1 - G) * (this.z4 + G * (this.z3 + G * (this.z2 + G * this.z1)));
      const drive = (signal * .96 - k * memory) / (1 + k * g2 * g2);
      const x = sat(drive);
      const a = (x - this.z1) * G, y1 = a + this.z1; this.z1 = y1 + a;
      const b = (y1 - this.z2) * G, y2 = b + this.z2; this.z2 = y2 + b;
      const c = (y2 - this.z3) * G, y3 = c + this.z3; this.z3 = y3 + c;
      const h = (y3 - this.z4) * G, y4 = h + this.z4; this.z4 = y4 + h;
      const bass = (y4 * .88 + y3 * .12) * this.compensate;
      this.dc += this.blockDC * (bass - this.dc);
      // Pedal after the amplifier. Emphasise upper harmonics before clipping,
      // then soften the top end and blend in some dry dynamics.
      const clean = sat((bass - this.dc) * this.vca * 1.65);
      this.driveLow += this.tighten * (clean - this.driveLow);
      const hot = 6.4 * (clean - .85 * this.driveLow);
      const clipped = sat(hot + bias) - biasOffset;
      this.driveTone += this.toneRollOff * (clipped - this.driveTone);
      output[n] = .94 * p.volume * (clean + p.drive * (.71 * this.driveTone - clean));
    }
    return output;
  }
}
