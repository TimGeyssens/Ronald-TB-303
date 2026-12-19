import { BassVoice } from './voice.js';

class BassProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.voice = new BassVoice(sampleRate, options.processorOptions, (step, offset) => {
      this.port.postMessage({step, time: currentTime + offset / sampleRate});
    });
    this.port.onmessage = event => this.voice.message(event.data);
  }
  process(inputs, outputs) {
    this.voice.render(outputs[0][0]);
    return true;
  }
}
registerProcessor('bass-line', BassProcessor);
