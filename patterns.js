import { defaults } from './voice.js';

// The first slot is separate from the eight user banks, including on upgrade.
// One bar of the 303 part in Da Funk. ! marks accents and ~ glides into the next step.
export const DA_FUNK = 0;
const factory = [
  'G1 A#3 G2~ F3 D#2!~ C#1! C#1!~ C#2! D#3~ D#1 F3~ G3!~ G#1 G1~ C1~ G2~',
  'C2! C2 - C3~ G2 C2! D#2 - C2! - A#2~ C3 G2! D#2 - C2',
  'F2! - F2 G#2~ C3! F2 - D#2 F2! C3~ F3 - G#2 G2! - C2',
  'A1! A2~ E2 G2 - A1! C3 - E2! A1 A1~ G2 A2! - G2 E2',
  'D2! - - D2 A2!~ C3 A2 - D3! - D2 F2~ G2 A2! C3~ A2',
  'E2! E2 B2~ G2 E2! - E3 - D3! E2 - G2 B2!~ A2 E2 -',
  'G1! G2~ A#2 - D2! G2 F2 G1 D3! - C3~ A#2 G2! G1 D2 -',
  'C2! G2 - G2~ A#2! - C3 G2~ F2 C2! - C2 D#2!~ G2 C2 -',
  'B1! B1 F#2 - B2! A2~ G2 E2 B1! - D2 F#2~ A2! B2 - B1'
];

export const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
export const noteName = p => names[p % 12] + (Math.floor(p/12) - 1);
export const bankName = n => n === DA_FUNK ? 'DF' : (n <= 4 ? 'A' : 'B') + ((n - 1) % 4 + 1);
const funk = Object.freeze({ ...defaults, bpm: 111, cutoff: 40, resonance: 81, env: 68, decay: 36, accent: 76 });
export const defaultSound = index => index === DA_FUNK ? funk : defaults;
export function getAudioState(state) {
  return {
    sound: { ...state.sound, drive: state.index === DA_FUNK ? .74 : 0 },
    pattern: state.patterns[state.index]
  };
}
export const blank = () => ({ pitch: 36, on: false, accent: false, slide: false });
export function original(n) {
  return factory[n].split(' ').map(item => {
    const m = item.match(/^([A-G]#?)(\d)/);
    if (!m) return blank();
    return { pitch: names.indexOf(m[1]) + 12 * (+m[2] + 1), on: true,
      accent: item.includes('!'), slide: item.includes('~') };
  });
}
export function generate() {
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const root = pick([33,34,36,36,38,40,41,43]);
  const intervals = pick([[0,0,3,5,7,10,12,15],[0,0,1,3,7,10,12,13],[0,0,3,7,7,10,12]]);
  const riff = Array.from({length: 4}, (_,i) => i ? pick(intervals) : 0);
  const a = Array.from({length:16}, (_,i) => ({
    on: i % 4 === 0 || Math.random() > .27,
    pitch: root + (i < 4 || Math.random() < .46 ? riff[i % 4] : pick(intervals)),
    accent: !i || Math.random() < (i % 4 === 0 ? .65 : .16),
    slide: false
  }));
  a.forEach((s,i) => {
    const next = a[(i+1) % 16];
    s.accent = s.on && s.accent;
    s.slide = s.on && next.on && next.pitch !== s.pitch && Math.random() < .36;
  });
  return a;
}
export function fresh() {
  return {
    sound: { ...funk }, standbySound: { ...defaults },
    index: DA_FUNK, patterns: factory.map((_,n) => original(n))
  };
}

// A1–B4 still share a patch. The named riff has its own patch and tempo.
// Volume is always carried over to avoid a level jump when changing banks.
export function switchBank(state, index) {
  const count = state.patterns.length;
  const next = ((index % count) + count) % count;
  if ((next === DA_FUNK) !== (state.index === DA_FUNK)) {
    const current = state.sound;
    state.sound = { ...state.standbySound, volume: current.volume };
    state.standbySound = current;
  }
  state.index = next;
}

function validSound(sound) {
  return sound && Object.keys(defaults).every(k => {
    const v = sound[k];
    if (k === 'waveform') return ['saw','square'].includes(v);
    return Number.isInteger(v) && (k === 'bpm' ? (v >= 40 && v <= 250) : (v >= 0 && v <= 100));
  });
}
function validPattern(p) {
  return Array.isArray(p) && p.length === 16 && p.every(n =>
    n && Number.isInteger(n.pitch) && n.pitch >= 24 && n.pitch <= 72 &&
    ['on','accent','slide'].every(k => typeof n[k] === 'boolean'));
}
export function restoreState(key, previousKey, storage) {
  try {
    const db = storage ?? localStorage;
    const saved = db.getItem(key);
    const state = JSON.parse(saved ?? db.getItem(previousKey));
    if (!state || !Array.isArray(state.patterns) || !state.patterns.every(validPattern) ||
        !validSound(state.sound) || !Number.isInteger(state.index) ||
        state.index < 0 || state.index >= state.patterns.length) return fresh();
    if (saved === null && state.patterns.length === factory.length - 1) {
      // Only select the new initial pattern on the first launch after upgrading.
      const upgraded = fresh();
      upgraded.patterns = [original(DA_FUNK), ...state.patterns];
      upgraded.standbySound = state.sound;
      upgraded.sound.volume = state.sound.volume;
      return upgraded;
    }
    return state.patterns.length === factory.length && validSound(state.standbySound) ? state : fresh();
  } catch {
    return fresh();
  }
}
