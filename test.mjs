import assert from 'node:assert/strict';
import test from 'node:test';
import { BassVoice, defaults } from './voice.js';
import { fresh, generate, blank, DA_FUNK, getAudioState, bankName, switchBank, restoreState } from './patterns.js';
import { renderWav } from './player.js';

const sr = 48000;
const rms = data => Math.sqrt(data.reduce((sum,v) => sum + v * v,0) / data.length);
const patch = (pattern, overrides={}) => ({pattern,sound:{...defaults,...overrides}});
function start(config, sampleRate=sr, callback) {
  const voice = new BassVoice(sampleRate,config,callback);
  voice.message({type:'start'});
  return voice;
}

test('Each bank renders a full, audible 16-step cycle with a bounded signal', () => {
  for (const p of fresh().patterns) {
    for (const waveform of ['square','saw']) {
      const events = [];
      const config = patch(p,{waveform});
      const voice = start(config,sr,i=>events.push(i));
      const data = voice.render(new Float32Array(90000));
      assert.equal(p.length,16);
      assert.deepEqual(events,Array.from({length:16},(_,i)=>i));
      assert(data.every(v => Number.isFinite(v) && Math.abs(v)<1));
      assert(rms(data) > .05);
    }
  }
});

test('Audio-thread clock stays within one sample over successive blocks', () => {
  for (const rate of [44100,48000,96000]) {
    for (const bpm of [40,129,250]) {
      const block = new Float32Array(128);
      let offset = 0, count = 0;
      const voice = start(patch(generate(),{bpm}),rate,(step,n) => {
        assert(Math.abs(offset+n-count*rate*15/bpm)<1.001);
        assert.equal(step,count++%16);
      });
      while(count<24) { voice.render(block); offset+=block.length; }
    }
  }
});

test('Rests, volume and stop produce silence', () => {
  const notes = fresh().patterns[0];
  const config = patch(notes);
  for (const state of [patch(Array.from({length:16},blank)), patch(notes,{volume:0})]) {
    assert.equal(rms(start(state).render(new Float32Array(sr))),0);
  }
  const voice = start(config);
  voice.render(new Float32Array(2800));
  voice.message({type:'stop'});
  voice.render(new Float32Array(sr/4));
  assert(rms(voice.render(new Float32Array(1000))) < .00001);
});

test('Accents boost an isolated note and slide ties notes with real portamento', () => {
  const pitches = [36,48];
  const pair = pitches.map(pitch => ({...blank(),pitch,on:true}));
  const plain = start(patch(pair)).render(new Float32Array(2400));
  pair[0].accent = true;
  const accent = start(patch(pair)).render(new Float32Array(2400));
  assert(rms(accent)>rms(plain));
  pair[0].slide = true;
  const voice = start(patch(pair));
  voice.render(new Float32Array(6050));
  assert(voice.pitch>36 && voice.pitch<48);
  assert(voice.env<.5 && voice.held);
});

test('A continuously tied note still sounds across multiple loop boundaries', () => {
  const tied = fresh().patterns[0].map(n => ({...n,on:true,slide:true}));
  const voice = start(patch(tied));
  for (let i=0;i<6;i++) assert(rms(voice.render(new Float32Array(90000)))>.04);
});

test('Waveforms and the full range of filters produce finite, distinct signals', () => {
  const p = fresh().patterns[0];
  const wave = cfg => start(patch(p,cfg)).render(new Float32Array(24000));
  const baseline = wave({});
  for (const name of ['tuning','cutoff','resonance','env','accent','decay','volume']) {
    for (const setting of [0,100]) {
      const data = wave({[name]:setting});
      assert(data.every(v=>Number.isFinite(v) && Math.abs(v)<1));
      assert(rms(data.map((v,i)=>v-baseline[i]))>.001);
    }
  }
  const alternate = wave({waveform:'square'});
  assert(rms(baseline.map((v,i)=>v-alternate[i]))>.05);
});

test('WAV has the correct PCM headers, nonzero data and one bar at each tempo', async () => {
  for(const bpm of [40,128,157,250]) {
    const file = renderWav(patch(fresh().patterns[0],{bpm}));
    const wav = Buffer.from(await file.arrayBuffer());
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.toString('ascii',8,12),'WAVE');
    assert.equal(wav.readUInt32LE(24),sr);
    assert.equal(wav.readUInt16LE(34),16);
    assert.equal(wav.readUInt32LE(40),Math.round(240*sr/bpm)*2);
    assert.equal(wav.readUInt32LE(4),wav.length-8);
    assert(wav.subarray(44).some(b=>b));
    assert.equal(wav.readInt16LE(44),0);
    assert.equal(wav.readInt16LE(wav.length-2),0);
  }
});

test('Da Funk starts on DF, spans one bar, and has a slide across the boundary', async () => {
  const state = fresh();
  assert.equal(state.index, DA_FUNK);
  assert.equal(bankName(state.index), 'DF');
  const config = getAudioState(state);
  const { pattern, sound } = config;
  assert.equal(sound.bpm,111);
  assert.equal(pattern.length,16);
  assert.deepEqual(pattern.filter(s=>s.accent).length,5);
  assert.equal(pattern.filter(s=>s.slide).length,9);
  assert(pattern[15].slide);
  const n = Math.round(sr*240/sound.bpm);
  const data = start(config).render(new Float32Array(n*3));
  const dry = start({...config,sound:{...sound,drive:0}}).render(new Float32Array(n*3));
  assert(data.every(v=>Number.isFinite(v) && Math.abs(v)<1));
  assert(rms(data) > .1 && rms(data) < .45);
  assert(rms(data.map((v,i)=>v-dry[i]))>.04);
  const file = Buffer.from(await renderWav(config).arrayBuffer());
  assert.equal(file.byteLength,44+2*n);
  for (let i=100;i<n-100;i+=701) {
    assert.equal(file.readInt16LE(44+2*i),Math.round(data[n+i]*32767));
  }
});

test('Upgrading an existing library opens DF once and retains edited banks, patch and volume', () => {
  const previous = {
    index: 5, sound:{...defaults, volume:34, bpm:146, resonance:22}, patterns: fresh().patterns.slice(1)
  };
  previous.patterns[0][0].pitch = 39;
  previous.patterns[5][6] = blank();
  const records = new Map([['v1',JSON.stringify(previous)]]);
  const storage = {getItem: k => records.get(k) ?? null};
  const upgraded = restoreState('v2','v1',storage);
  assert.equal(upgraded.index,DA_FUNK);
  assert.equal(upgraded.sound.bpm,111);
  assert.equal(upgraded.sound.volume,34);
  assert.deepEqual(upgraded.patterns.slice(1),previous.patterns);
  assert.equal(bankName(1),'A1');
  assert.equal(bankName(8),'B4');
  upgraded.sound.bpm = 112;
  switchBank(upgraded,6);
  assert.equal(bankName(upgraded.index),'B2');
  assert.equal(getAudioState(upgraded).sound.drive,0);
  assert.deepEqual(upgraded.sound,previous.sound);
  records.set('v2',JSON.stringify(upgraded));
  const back = restoreState('v2','v1',storage);
  assert.deepEqual(back,upgraded);
  switchBank(back,DA_FUNK);
  assert.equal(back.sound.bpm,112);
  assert.deepEqual(JSON.parse(records.get('v1')),previous);
});
