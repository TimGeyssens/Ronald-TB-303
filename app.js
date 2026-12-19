import { Player, renderWav } from './player.js';
import {
  DA_FUNK, defaultSound, switchBank, bankName, names, noteName, blank, generate,
  original, restoreState, getAudioState
} from './patterns.js';
import { makeScope } from './scope.js';

const el = id => document.getElementById(id);
const limit = (v, min, max) => Math.min(max, Math.max(min, v));
const saveKey = 'bassline-303:machine:v2';
let state = restoreState(saveKey, 'bassline-303:machine:v1');
let selected = 0, currentStep = -1;
let upperC = false;
const pattern = () => state.patterns[state.index];
const active = () => pattern()[selected];
const isFunk = () => state.index === DA_FUNK;
const audioState = () => getAudioState(state);
const player = new Player(audioState, e => {
  console.error(e);
  stop();
  notify('Geen geluid beschikbaar. Controleer of je browser audio mag afspelen.');
});
const drawScope = makeScope(el('scope'), player, () =>
  active().on ? active() : pattern().find(s => s.on) || active());
let noticeTimer, saveTimer, hasWarned = false;
function notify(msg) {
  clearTimeout(noticeTimer);
  el('notice').textContent = msg;
  el('notice').classList.add('show');
  noticeTimer = setTimeout(() => el('notice').classList.remove('show'), 2600);
}
function save() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(saveKey, JSON.stringify(state)); }
  catch {
    if (!hasWarned) notify('Deze browser kan je wijzigingen niet lokaal bewaren.');
    hasWarned = true;
  }
}
window.addEventListener('pagehide', () => { save(); player.stop(); });
window.addEventListener('pageshow', event => { if (event.persisted) stop(); });
const past = [], future = [];
let lastKind = '', lastTime = 0;
const snapshot = () => JSON.stringify([state, selected, upperC]);
function change(mutate, kind = '') {
  const before = snapshot();
  mutate();
  if (before === snapshot()) return;
  const time = performance.now();
  if (!kind || lastKind !== kind || (!kind.startsWith('drag:') && time - lastTime > 480)) {
    past.push(before);
    if (past.length > 100) past.shift();
  }
  lastKind = kind; lastTime = time;
  future.length = 0;
  refresh();
}
function travel(from, to) {
  if (!from.length) return;
  to.push(snapshot());
  [state, selected, upperC] = JSON.parse(from.pop());
  lastKind = '';
  refresh();
}
el('undoEdit').onclick = () => travel(past, future);
el('redoEdit').onclick = () => travel(future, past);

function hear() {
  if (active().on && !player.running) player.play('note', {...active()});
}
function select(index, play = true) {
  selected = (index + 16) % 16;
  upperC = false;
  lastKind = '';
  renderedNotes = null;
  paintNotes();
  drawScope();
  if (play) hear();
}
function stepAction(i) {
  if (i === selected) toggle('on');
  else select(i);
}
function toggle(k) {
  if (k !== 'on' && !active().on) return;
  change(() => {active()[k] = !active()[k];});
  if (k !== 'slide') hear();
}
function setNote(semitone) {
  const octave = limit(Math.floor(active().pitch / 12) - (upperC ? 1 : 0), 2, 5);
  change(() => {
    active().pitch = octave * 12 + semitone;
    active().on = true;
    upperC = semitone === 12;
  });
  hear();
}
function octaveShift(delta) {
  const next = active().pitch + 12 * delta;
  if (next < 24 || next > 72) return;
  change(() => {active().pitch = next; active().on = true; upperC = upperC && next > 24;});
  hear();
}
el('rest').onclick = () => toggle('on');
el('accentStep').onclick = () => toggle('accent');
el('slideStep').onclick = () => toggle('slide');
el('octDown').onclick = () => octaveShift(-1);
el('octUp').onclick = () => octaveShift(1);

const steps = [], keys = [];
for (let g=0; g<4; g++) {
  const group = document.createElement('div');
  group.className = 'group';
  el('steps').append(group);
  for (let s=0; s<4; s++) {
    const i = g*4+s;
    const key = document.createElement('button');
    key.className = 'step';
    key.innerHTML = '<span class="num">'+(i+1)+'</span><i class="bulb"></i><span class="cap"><span></span><i class="acc-mark"></i><i class="slide-mark"></i></span>';
    key.onclick = () => stepAction(i);
    key.oncontextmenu = event => {
      event.preventDefault();
      select(i, false); toggle('on');
    };
    group.append(key);
    steps.push(key);
  }
}
const keyMap = 'awsedftgyhujk';
for (let i=0; i<13; i++) {
  const key = document.createElement('button');
  const label = names[i%12];
  const black = label.endsWith('#');
  key.className = 'key cap ' + (black ? 'dark' : 'light');
  key.style.setProperty('--col', [1,2,3,4,5,7,8,9,10,11,12,13,15][i]);
  key.textContent = label;
  key.title = label + ' (' + keyMap[i].toUpperCase()+')';
  key.setAttribute('aria-label',i===12 ? 'Hoge C' : label);
  key.onclick = () => setNote(i);
  el('keys').append(key); keys.push(key);
}
function paintNotes() {
  for (const [i, node] of steps.entries()) {
    const note = pattern()[i], pos = i===selected;
    const text = note.on ? noteName(note.pitch) : '–';
    node.classList.toggle('muted', !note.on);
    node.classList.toggle('selected', pos);
    node.setAttribute('aria-pressed', pos);
    node.setAttribute('aria-label', 'Stap ' + (i+1) + ', ' + (note.on ? text + (note.accent?', accent':'') + (note.slide?', slide':'') : 'rust'));
    node.title = pos ? (note.on ? 'Maak van deze stap een rust' : 'Zet deze noot aan') : 'Bewerk stap '+(i+1);
    node.querySelector('.bulb').classList.toggle('on',note.on);
    node.querySelector('.cap span').textContent = text;
    node.querySelector('.acc-mark').style.visibility = note.on && note.accent ? 'visible':'hidden';
    node.querySelector('.slide-mark').style.visibility = note.on && note.slide ? 'visible':'hidden';
  }
  const note = active();
  const pitch = note.pitch === 72 || upperC ? 12 : note.pitch % 12;
  keys.forEach((key, semitone) => key.setAttribute('aria-pressed', note.on && pitch===semitone));
  for (const [id, on] of [['rest', !note.on], ['accentStep',note.on && note.accent], ['slideStep',note.on && note.slide]]) {
    el(id).previousElementSibling.classList.toggle('on',on);
    el(id).setAttribute('aria-pressed',on);
    el(id).disabled = id!=='rest' && !note.on;
  }
  el('octUp').disabled = note.pitch > 60;
  el('octDown').disabled = note.pitch < 36;
}
function setPlayhead(i) {
  if (i === currentStep) return;
  steps[currentStep]?.classList.remove('current');
  currentStep = i;
  steps[currentStep]?.classList.add('current');
}
let frame, lastFrame = 0;
function move(now) {
  if (!player.running) return;
  if (player.ctx) {
    const i = player.position();
    if (i >= 0) setPlayhead(i);
  }
  if (now - lastFrame > 30) { drawScope(); lastFrame = now; }
  frame = requestAnimationFrame(move);
}
function transportState(running) {
  el('run').setAttribute('aria-pressed', running);
  el('run').setAttribute('aria-label', running ? 'Stop' : 'Start');
  el('runLamp').classList.toggle('on', running);
}
function stop() {
  cancelAnimationFrame(frame);
  player.stop(); setPlayhead(-1);
  transportState(false); drawScope();
}
function run() {
  if (player.running) return stop();
  player.play('start');
  transportState(player.running);
  frame = requestAnimationFrame(move);
}
el('run').onclick = run;

// LEDs for tempo and pattern number. Each position is an actual seven-segment digit.
const litSegments = ['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
const segments = [
  '3,1 19,1 17,3.8 5,3.8',
  '20,2 20,17.4 18.5,19 17,17.2 17,5.2',
  '20,38 20,22.6 18.5,21 17,22.8 17,34.8',
  '3,39 19,39 17,36.2 5,36.2',
  '2,38 2,22.6 3.5,21 5,22.8 5,34.8',
  '2,2 2,17.4 3.5,19 5,17.2 5,5.2',
  '4.4,20 6,18.5 16,18.5 17.6,20 16,21.5 6,21.5'
];
function showDigits(node, value) {
  if (node.dataset.value === value) return;
  node.dataset.value = value;
  node.innerHTML = [...value].map(c => {
    const set = ({A:'abcefg', B:'cdefg', D:'bcdeg', F:'aefg'})[c] ?? litSegments[c] ?? '';
    const svg = segments.map((s,n) => '<polygon points="'+s+'" class="'+(set.includes('abcdefg'[n]) ? 'lit':'')+'"/>').join('');
    return '<svg viewBox="0 0 22 40" xmlns="http://www.w3.org/2000/svg">'+svg+'</svg>';
  }).join('');
}
function bpm(value) {
  const num = limit(Math.round(value),40,250);
  if (!Number.isFinite(num)) return;
  change(() => { state.sound.bpm = num; },'tempo');
  el('tempoEdit').value = state.sound.bpm;
}
const bpmInput = el('tempoEdit');
bpmInput.onfocus = () => bpmInput.select();
bpmInput.onblur = () => {
  if (/^\d+$/.test(bpmInput.value.trim())) bpm(Number(bpmInput.value));
  bpmInput.value = state.sound.bpm;
};
bpmInput.onkeydown = event => {
  if (event.key === 'Enter' || event.key === 'Escape') {
    if (event.key === 'Escape') bpmInput.value = state.sound.bpm;
    bpmInput.blur();
  } else if (['ArrowDown','ArrowUp'].includes(event.key)) {
    event.preventDefault();
    bpm(state.sound.bpm + (event.key==='ArrowDown' ? -1 : 1));
  }
};
function hold(button, action) {
  let timer, interval, repeated = false;
  function cancel() {clearTimeout(timer);clearInterval(interval);}
  button.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    repeated = false;
    button.setPointerCapture(e.pointerId);
    timer = setTimeout(() => {
      repeated = true; action(); interval = setInterval(action,80);
    },350);
  });
  button.onlostpointercapture = cancel;
  button.onpointerup = cancel;
  button.onpointercancel = cancel;
  button.onclick = event => {
    if (!repeated || !event.detail) action();
    repeated = false;
  };
  window.addEventListener('blur',cancel);
}
hold(el('slower'), () => bpm(state.sound.bpm - 1));
hold(el('faster'), () => bpm(state.sound.bpm + 1));
el('tempoDisplay').addEventListener('wheel', e => {
  e.preventDefault(); bpm(state.sound.bpm-Math.sign(e.deltaY));
}, {passive:false});

function bank(index) {
  switchBank(state, index);
  selected = 0; upperC = false; lastKind = '';
  refresh();
}
el('prevPattern').onclick = () => bank(state.index-1);
el('nextPattern').onclick = () => bank(state.index+1);
function replacePattern(notes) {
  change(() => {
    state.patterns[state.index] = notes;
    selected = 0; upperC = false;
  });
}
el('randomize').onclick = () => replacePattern(generate());
el('wave').onclick = () => change(() => {
  state.sound.waveform = state.sound.waveform === 'saw' ? 'square':'saw';
});

// Rotary encoders respond to drags, mouse wheels and keyboard input.
const parameters = [
  ['tuning','Tuning','Stemming'],['cutoff','Cutoff Freq','Afsnijfrequentie'],
  ['resonance','Resonance','Resonantie'],['env','Env Mod','Filtermodulatie'],
  ['decay','Decay','Uitsterftijd'],['accent','Accent','Sterkte van de accenten'],
  ['volume','Volume','Hoofdvolume']
];
function dialScale() {
  let d = '';
  for (let i=0; i<=40; i++) {
    const rotation = i * 6.75 - 135;
    const r = i%4 === 0;
    d += '<path transform="rotate('+rotation+' 50 50)" stroke-width="'+(r?1.84:1.04)+'" d="M50 0v'+(r ? 8:4.15)+'"/>';
  }
  return '<svg class="scale" viewBox="0 0 100 100">'+d+'</svg>';
}
function setDial(id, value, kind=id) {
  const v = limit(Math.round(value),0,100);
  if (v !== state.sound[id]) change(() => {state.sound[id] = v;},kind);
}
function dialText(id,v) {
  if (id === 'tuning') return (v>50?'+':'')+(v-50)*2+' ct';
  return v+'%';
}
const dials = {};
for (const [id,label,desc] of parameters) {
  const node = document.createElement('div');
  dials[id] = node;
  node.className = 'dial'; node.tabIndex = 0;
  node.setAttribute('role','slider');
  node.setAttribute('aria-valuemin','0');
  node.setAttribute('aria-valuemax','100');
  node.setAttribute('aria-label',label);
  node.setAttribute('aria-orientation','vertical');
  node.setAttribute('aria-description',desc+'. Sleep op of neer. Dubbelklik om te herstellen.');
  node.innerHTML = '<div class="label">'+label+'</div><div class="dial-body">'+dialScale()+
    '<div class="knob"><div class="knob-core"></div><div class="pointer"></div></div>'+
    '<span class="foot min">'+(id==='tuning'?'−':'0')+'</span><span class="foot max">'+(id==='tuning'?'+':'10')+
    '</span></div><div class="dialValue"></div>';
  el('dials').append(node);
  let drag, dismissTimer;
  function show() {
    clearTimeout(dismissTimer);
    node.classList.add('moving');
  }
  function hide() { dismissTimer=setTimeout(() => node.classList.remove('moving'),460); }
  node.onpointerdown = e => {
    if (drag || e.button !== 0) return;
    e.preventDefault();
    if (document.activeElement===bpmInput) bpmInput.blur();
    node.setPointerCapture(e.pointerId);
    drag = {x:e.clientX, y:e.clientY, value:state.sound[id],pointer:e.pointerId};
    show(); lastKind = '';
  };
  node.onpointermove = e => {
    if (!drag || e.pointerId!==drag.pointer) return;
    const delta = drag.y - e.clientY + (e.clientX - drag.x) * .66;
    drag.value = limit(drag.value + delta * (e.shiftKey ? .12 : .61),0,100);
    drag.x = e.clientX; drag.y = e.clientY;
    setDial(id,drag.value,'drag:'+id);
  };
  node.onlostpointercapture = () => {drag=null;hide();};
  node.ondblclick = () => {setDial(id,defaultSound(state.index)[id]);show();hide();};
  node.addEventListener('wheel', e => {
    e.preventDefault();
    setDial(id,state.sound[id] - Math.sign(e.deltaY) * (e.shiftKey ? 1:3));
    show();hide();
  },{passive:false});
  node.onkeydown = e => {
    const step = e.shiftKey ? 1 : 2;
    const delta = {ArrowUp:step,ArrowDown:-step,ArrowRight:step,ArrowLeft:-step,PageUp:10,PageDown:-10,Home:-100,End:100}[e.key];
    if (delta !== undefined) {
      e.preventDefault(); e.stopPropagation();
      setDial(id,state.sound[id]+delta);
    }
  };
}
let renderedNotes;
function refresh() {
  player.update();
  drawScope();
  const notesKey = JSON.stringify([pattern(),selected,upperC]);
  if (renderedNotes !== notesKey) {
    paintNotes();
    renderedNotes = notesKey;
  }
  for (const [id,node] of Object.entries(dials)) {
    const v = state.sound[id];
    if (node.getAttribute('aria-valuenow') === String(v)) continue;
    const num = dialText(id,v);
    node.style.setProperty('--angle', (v*2.7-135)+'deg');
    node.setAttribute('aria-valuenow',v);
    node.setAttribute('aria-valuetext',num);
    node.querySelector('.dialValue').textContent = num;
  }
  const square = state.sound.waveform === 'square';
  el('wave').setAttribute('aria-pressed', square);
  el('wave').title = square ? 'Blokgolf · klik voor zaagtand' : 'Zaagtand · klik voor blokgolf';
  el('wave').setAttribute('aria-label',el('wave').title);
  showDigits(el('tempoDigits'), String(state.sound.bpm).padStart(3,' '));
  if (document.activeElement !== bpmInput) bpmInput.value = state.sound.bpm;
  showDigits(el('patternDigits'),bankName(state.index));
  const currentName = isFunk() ? 'Da Funk · Daft Punk' : bankName(state.index);
  el('patternDisplay').setAttribute('aria-label','Patroon kiezen, nu '+currentName);
  el('patternDisplay').title = currentName+' · Klik om van patroon te wisselen';
  el('trackName').hidden = !isFunk();
  el('undoEdit').disabled = !past.length;
  el('redoEdit').disabled = !future.length;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save,125);
}

const dialog = el('dialog'), details = el('details');
function openDialog(title) {
  details.replaceChildren();
  el('dialogTitle').textContent = title;
  dialog.showModal();
  dialog.scrollTop = 0;
}
function action(text, callback, secondary=false) {
  const button = document.createElement('button');
  button.className = 'action' + (secondary ? ' secondary' : '');
  button.textContent = text;
  button.onclick = () => {dialog.close(); callback?.();};
  return button;
}
function confirm(title, text, cta, handler) {
  openDialog(title);
  const p = document.createElement('p'); p.textContent = text;
  const actions = document.createElement('div'); actions.className='actions';
  actions.append(action('Annuleren',null,true), action(cta,handler));
  details.append(p, actions);
}
el('dismiss').onclick = () => dialog.close();
dialog.addEventListener('click', event => {
  if (event.target!==dialog) return;
  const r = dialog.getBoundingClientRect();
  if (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) dialog.close();
});
el('patternDisplay').onclick = () => {
  openDialog('Patroon kiezen');
  const box = document.createElement('div');
  box.className='banks';
  state.patterns.forEach((p,i) => {
    const key = action(i === DA_FUNK ? 'Da Funk · Daft Punk' : bankName(i), () => bank(i), i!==state.index);
    if (i === DA_FUNK) key.classList.add('funkBank');
    key.setAttribute('aria-pressed', i===state.index);
    box.append(key);
  });
  const info = document.createElement('p');
  info.className='info';
  info.textContent = isFunk()
    ? 'Da Funk heeft een eigen tempo en klank met overdrive. Je kunt de riff hier terugzetten op 111 BPM.'
    : 'A1 tot en met B4 delen dezelfde klank en hetzelfde tempo. Wijzigingen blijven in deze browser bewaard.';
  const actions = document.createElement('div'); actions.className='actions';
  actions.append(action(isFunk() ? 'Herstel Da Funk' : 'Herstel beginpatroon '+bankName(state.index), () => {
    change(() => {
      state.patterns[state.index] = original(state.index);
      if (isFunk()) state.sound = {...defaultSound(DA_FUNK), volume:state.sound.volume};
      selected = 0; upperC = false;
    });
  },true));
  details.append(box,info,actions);
};
el('trackName').onclick = () => el('patternDisplay').click();
el('clearPattern').onclick = () => confirm('Patroon '+(isFunk() ? 'Da Funk' : bankName(state.index))+' wissen?',
  'Alle zestien stappen worden rusten. De andere patronen en je klank blijven behouden.',
  'Wissen',() => replacePattern(Array.from({length:16},blank)));
el('showHelp').onclick = () => {
  openDialog('Handleiding');
  details.append(el('manual').content.cloneNode(true));
  el('resetSound').onclick = () => {
    change(() => { state.sound = { ...defaultSound(state.index), bpm:state.sound.bpm, volume:state.sound.volume }; });
    dialog.close();
  };
};
el('export').onclick = () => {
  if (!pattern().some(n => n.on)) return notify('Voeg eerst een noot aan het patroon toe.');
  if (state.sound.volume === 0) return notify('Zet het volume hoger om een hoorbare loop te exporteren.');
  const url = URL.createObjectURL(renderWav(audioState()));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'TB-303-'+(isFunk() ? 'Da-Funk' : bankName(state.index))+'-'+state.sound.bpm+'bpm.wav';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url),60000);
};
window.addEventListener('keydown', e => {
  if (e.defaultPrevented || dialog.open || e.target===bpmInput || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (k === 'z' || k === 'y') {
      e.preventDefault();
      (e.shiftKey || k === 'y' ? el('redoEdit') : el('undoEdit')).click();
    }
    return;
  }
  if (k===' ') {
    e.preventDefault();
    if (!e.repeat) run();
    return;
  }
  const action = {
    arrowleft: () => select(selected-1),
    arrowright: () => select(selected+1),
    r: () => toggle('on'), v: () => toggle('accent'), b: () => toggle('slide'),
    '-':() => octaveShift(-1), '+':() => octaveShift(1), '=':() => octaveShift(1)
  }[k];
  if (typeof action === 'function') {
    e.preventDefault();
    if (!e.repeat || k==='arrowleft' || k==='arrowright') action();
  } else if (k.length===1 && keyMap.includes(k)) {
    e.preventDefault();
    const i = keyMap.indexOf(k);
    if (!e.repeat) {keys[i].classList.add('held'); setNote(i);}
  }
});
window.addEventListener('keyup', e => keys[keyMap.indexOf(e.key.toLowerCase())]?.classList.remove('held'));
window.addEventListener('blur', () => keys.forEach(key => key.classList.remove('held')));
refresh();
