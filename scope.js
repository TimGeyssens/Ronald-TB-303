import { BassVoice } from './voice.js';

export function makeScope(canvas, player, getNote) {
  const ctx = canvas.getContext('2d');
  let frame = 0;
  let cacheKey = '', preview;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  function draw() {
    frame = 0;
    const w = canvas.width, h = canvas.height;
    if (!w || !h) return;
    ctx.clearRect(0,0,w,h);
    const scale = w / Math.max(canvas.clientWidth,1);
    ctx.lineWidth = scale * .64;
    ctx.strokeStyle = '#7958429e';
    ctx.beginPath();
    const nx = Math.round(w/(h/2));
    ctx.setLineDash([scale*1.6, scale*2.7]);
    for (let x=1; x<nx; x++) {
      ctx.moveTo(x * w / nx,0);
      ctx.lineTo(x * w / nx,h);
    }
    for (let j=1; j<4; j++) {
      ctx.moveTo(0,h*j/4);
      ctx.lineTo(w,h*j/4);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#9b654863';
    ctx.beginPath(); ctx.moveTo(0,h/2); ctx.lineTo(w,h/2); ctx.stroke();

    let data, start, count;
    const note = getNote();
    const { sound, pattern } = player.getState();
    if (player.running && player.analyser && !reduced.matches) {
      data = player.buffer;
      player.analyser.getFloatTimeDomainData(data);
      count = Math.min(data.length-1, Math.round(.046 * player.ctx.sampleRate));
      start = data.length - count - 1;
      for(let i=start; i>Math.max(1,start - .014*player.ctx.sampleRate); --i) {
        if (data[i-1] < 0 && data[i] >= 0) { start = i; break; }
      }
    } else {
      const key = JSON.stringify([sound,note]);
      if (key !== cacheKey) {
        const voice = new BassVoice(24000,{ sound, pattern });
        voice.message({ type: 'note', note: {...note,slide:false} });
        preview = voice.render(new Float32Array(4000));
        cacheKey = key;
      }
      data = preview;
      count = Math.min(2900,Math.round(24000 * 3.6 / (440 * 2 ** ((note.pitch-69)/12))));
      start = 936;
    }
    const points = Math.max(100, Math.round(w*.85));
    ctx.lineWidth = scale * 1.6;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i=0; i<=points; i++) {
      const s = data[start + Math.floor(i * count / points)];
      const y = h * (.5 - s * .487);
      if (i===0) ctx.moveTo(0,y);
      else ctx.lineTo(w*i/points,y);
    }
    ctx.save();
    ctx.shadowColor = '#ff5e14';
    ctx.shadowBlur = 5 * scale;
    ctx.strokeStyle = '#ff6822';
    ctx.stroke();
    ctx.restore();
    ctx.lineWidth = .82 * scale; ctx.strokeStyle = '#ffad60'; ctx.stroke();
  }
  function invalidate() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  new ResizeObserver(() => {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    invalidate();
  }).observe(canvas);
  return invalidate;
}
