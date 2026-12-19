import { BassVoice } from './voice.js';

export class Player {
  constructor(getState, error) {
    this.getState = getState;
    this.error = error;
    this.events = [];
    this.request = 0;
    this.running = false;
  }
  async init() {
    const ctx = this.ctx;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 4096;
    this.buffer = new Float32Array(this.analyser.fftSize);
    this.analyser.connect(ctx.destination);
    if (ctx.audioWorklet && window.AudioWorkletNode) {
      try {
        await ctx.audioWorklet.addModule(new URL('./processor.js', import.meta.url));
        this.node = new AudioWorkletNode(ctx, 'bass-line', {
          numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1],
          processorOptions: this.getState()
        });
        this.node.port.onmessage = ({ data }) => this.queue(data);
        this.post = data => this.node.port.postMessage(data);
      } catch {
        // Older WebViews can have partial AudioWorklet support.
      }
    }
    if (!this.node) {
      this.node = ctx.createScriptProcessor(1024, 0, 1);
      const voice = new BassVoice(ctx.sampleRate, this.getState(),
        (step, offset) => this.queue({ step, time: this.base + offset / ctx.sampleRate }));
      this.post = data => voice.message(data);
      this.node.onaudioprocess = evt => {
        this.base = evt.playbackTime;
        voice.render(evt.outputBuffer.getChannelData(0));
      };
    }
    this.node.connect(this.analyser);
  }
  queue(event) {
    if (!this.running) return;
    if (this.events.length > 32) this.events.shift();
    this.events.push(event);
  }
  position() {
    const ctx = this.ctx;
    const time = ctx.currentTime - (ctx.outputLatency || 0);
    let step = -1;
    while (this.events.length && this.events[0].time <= time) step = this.events.shift().step;
    return step;
  }
  async play(type, note, duration) {
    const id = ++this.request;
    clearTimeout(this.sleep);
    this.running = type === 'start';
    try {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
        this.ready = this.init();
      }
      const resume = this.ctx.state !== 'running' ? this.ctx.resume() : null;
      await Promise.all([this.ready, resume]);
      if (id !== this.request) return;
      this.events.length = 0;
      this.post({type, note, duration, state: this.getState()});
      if (note) this.rest((duration || .24) * 1000 + 300);
    } catch (e) {
      this.running = false;
      this.error(e);
    }
  }
  update() {
    this.post?.({type: 'update', state: this.getState()});
  }
  stop() {
    ++this.request;
    this.running = false;
    this.events.length = 0;
    this.post?.({type: 'stop'});
    this.rest(240);
  }
  rest(ms) {
    clearTimeout(this.sleep);
    this.sleep = setTimeout(() => {
      if (this.ctx?.state === 'running') this.ctx.suspend().catch(() => {});
    }, ms);
  }
}

// Warm up one complete pattern so a slide crossing the loop boundary is heard.
export function renderWav(state, bars = 1) {
  const sr = 48000;
  const length = 240 * sr / state.sound.bpm;
  const voice = new BassVoice(sr, state);
  voice.message({type: 'start'});
  voice.render(new Float32Array(Math.round(length)));
  const samples = voice.render(new Float32Array(Math.round(length * bars)));
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const data = new DataView(bytes);
  const ascii = (pos, str) => [...str].forEach((ch, n) => data.setUint8(pos+n, ch.charCodeAt(0)));
  const short = (pos, x) => data.setUint16(pos, x, true);
  const word = (pos, x) => data.setUint32(pos, x, true);
  ascii(0,'RIFF'); word(4,bytes.byteLength - 8); ascii(8,'WAVEfmt ');
  word(16, 16); short(20,1); short(22,1); word(24,sr);
  word(28,sr*2); short(32,2); short(34,16); ascii(36,'data');
  word(40,bytes.byteLength - 44);
  for (let i=0; i<samples.length; ++i) {
    const edge = Math.min(1, i / 52, (samples.length - i - 1) / 52);
    data.setInt16(44 + 2*i, Math.round(32767 * samples[i] * edge), true);
  }
  return new Blob([bytes], {type:'audio/wav'});
}
