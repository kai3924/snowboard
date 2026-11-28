import './style.css';
import { icon } from './icons.js';
import { createAudio } from './audio.js';
import { BASE_Z } from './resort.js';
import { gates, SLALOM_START, SLALOM_END } from './slalom.js';

const $ = selector => document.querySelector(selector);
const body = document.body;
const viewport = $('#viewport');
const modal = $('#modal');
const content = $('#dialog-content');
const startButton = $('#start');
const keys = new Set();
const held = new Set();
const audio = createAudio();
const supportsTouch = matchMedia('(pointer:coarse)').matches;
let mode = 'title', panel = '', world, worldPromise, lastFrame = 0, pendingStart = false;
let noticeTimer, drag = null, queuedPop=false;
let quality = readSetting('quality') === 'ultra' ? 'ultra' : 'high';
let muted = readSetting('muted') === 'true';
let hadLock = false;
const speedText = $('#speed'), remainingText = $('#distance'), surfaceText = $('#surface-status');
const scoreText = $('#score'), slalomStatus = $('#slalom-progress'), slalomCount = $('#slalom-count'), slalomClock = $('#slalom-clock');
const score = () => world.state.trickPoints + world.slalom.points;
for (const item of document.querySelectorAll('i[data-icon]')) item.innerHTML = icon(item.dataset.icon);

function readSetting(key) { try { return localStorage.getItem('ridgeline.'+key); } catch { return null; } }
function writeSetting(key,value) { try { localStorage.setItem('ridgeline.'+key,value); } catch {} }
function soundUI() {
  audio.setMuted(muted);
  const button = $('#sound-toggle');
  button.innerHTML = '<i data-icon>'+icon(muted?'mute':'sound')+'</i>';
  button.setAttribute('aria-label',muted?'Enable sound':'Mute sound');
  button.title = muted?'Enable sound':'Mute sound';
}
soundUI();

function setMode(value) { mode=value; body.dataset.mode=value; }
function clearInput() { keys.clear(); held.clear(); drag=null; queuedPop=false; }
function notify(message,ms=2400) {
  const el=$('#notice'); el.textContent=message; el.classList.add('visible');
  clearTimeout(noticeTimer); noticeTimer=setTimeout(()=>el.classList.remove('visible'),ms);
}
function loadWorld() {
  if (!worldPromise) worldPromise = import('./world.js').then(({createWorld})=>{
    world=createWorld(viewport,quality);
    world.render(0,'title');
    return world;
  }).catch(err=>{ worldPromise=undefined; console.error('Unable to start slope',err); throw err; });
  return worldPromise;
}
function lockMouse() {
  if (supportsTouch || !viewport.requestPointerLock || document.pointerLockElement) return;
  try { viewport.requestPointerLock()?.catch(()=>{}); } catch {}
}
function releaseMouse() { if (document.pointerLockElement) document.exitPointerLock?.(); }
function closePanel() { if(modal.open) modal.close(); panel=''; }
function showPanel(name) {
  panel=name;
  if (name==='controls') {
    content.innerHTML='<h2>Controls</h2><dl class="key-list"><div><dt>Carve left / right</dt><dd><kbd>←</kbd> <kbd>→</kbd></dd></div><div><dt>Brake</dt><dd><kbd>↓</kbd></dd></div><div><dt>Pop a jump</dt><dd><kbd>Space</kbd></dd></div><div><dt>Grab the board in the air</dt><dd><kbd>X</kbd></dd></div><div><dt>Look around</dt><dd><kbd>Mouse</kbd></dd></div><div><dt>Reset to the top</dt><dd><kbd>R</kbd></dd></div><div><dt>Pause</dt><dd><kbd>Esc</kbd></dd></div></dl><p class="dialog-note">Land your grabs cleanly and ride through the Lower Glades slalom gates to score.'+(supportsTouch?' Use the on-screen arrows to carve and drag the slope to look around.':'')+'</p>';
  } else if (name==='settings') {
    content.innerHTML='<h2>Settings</h2><div class="setting-line"><span>Graphics quality</span><div class="segmented" aria-label="Graphics quality"><button data-quality="high">High</button><button data-quality="ultra">Ultra</button></div></div><div class="setting-line"><span>Mountain audio</span><div class="segmented" aria-label="Mountain audio"><button data-sound="on">On</button><button data-sound="off">Off</button></div></div>';
    syncSettings();
  } else if (name==='paused') {
    content.innerHTML='<h2>Run paused.</h2><div class="pause-actions"><button class="primary" data-action="resume">Resume run <i data-icon>'+icon('arrow')+'</i></button><button class="secondary" data-action="restart">Restart at the top</button><button class="secondary" data-action="settings">Settings</button><button class="secondary" data-action="leave">Back to title</button></div>';
  } else if (name==='finished') {
    const points=score();
    const best=Math.max(points,Number(readSetting('bestScore'))||0);
    writeSetting('bestScore',best);
    const cleanSlalom=world.slalom.passed===gates.length
      ? `<p class="dialog-note">Clean slalom · ${world.slalom.elapsed.toFixed(1)} s</p>` : '';
    content.innerHTML=`<h2>Afterlight Base</h2><dl class="finish-stats"><div><dt>Run score</dt><dd>${points}</dd></div><div><dt>Best score</dt><dd>${best}</dd></div><div><dt>Gates</dt><dd>${world.slalom.passed} / ${gates.length}</dd></div></dl>${cleanSlalom}<div class="pause-actions finish-actions"><button class="primary" data-action="restart">Back to summit <kbd>R</kbd></button><button class="secondary" data-action="leave">Back to title</button></div>`;
  } else if (name==='error') {
    content.innerHTML='<h2>Slope unavailable</h2><p class="dialog-note">The 3D scene could not start. Enable hardware acceleration in your browser and try again.</p>';
  }
  if (!modal.open) modal.showModal();
}
function syncSettings() {
  for(const btn of content.querySelectorAll('[data-quality]')) btn.setAttribute('aria-pressed',String(quality===btn.dataset.quality));
  for(const btn of content.querySelectorAll('[data-sound]')) btn.setAttribute('aria-pressed',String((!muted)===(btn.dataset.sound==='on')));
}
function back() {
  if(mode==='paused' && panel!=='paused') showPanel('paused');
  else if(mode==='paused') resume();
  else if(mode==='finished') leave();
  else closePanel();
}
function pause() {
  if(mode!=='playing') return;
  setMode('paused'); clearInput(); audio.pause(); releaseMouse(); showPanel('paused');
}
function resume() {
  closePanel(); clearInput(); setMode('playing'); lastFrame=performance.now();
  audio.start(); lockMouse();
}
function resetRun() {
  world.reset(); clearInput(); updateHUD(); notify('Back at the summit');
}
function leave() {
  setMode('title'); closePanel(); releaseMouse(); audio.pause(); clearInput(); world.reset(); startButton.focus();
}
function updateHUD() {
  const {speed,z,powder,finished,blackRun,redRun,needleRun} = world.state;
  speedText.textContent=String(Math.round(speed*3.6));
  remainingText.textContent=String(Math.max(0,Math.ceil(z-BASE_Z)));
  scoreText.textContent=String(score());
  slalomStatus.hidden=z>-SLALOM_START+34 || z<-SLALOM_END;
  slalomCount.textContent=`${world.slalom.passed} / ${gates.length}`;
  slalomClock.textContent=`${world.slalom.elapsed.toFixed(1)} s`;
  surfaceText.textContent=finished ? 'Base area' : needleRun ? '◆◆ The Needle' : redRun ? 'Sundown Ridge' : blackRun ? '◆ Raven Chute' : powder ? 'Deep powder' : 'Groomed piste';
}
async function start() {
  if(pendingStart||mode!=='title') return;
  pendingStart=true; startButton.disabled=true; startButton.querySelector('span').textContent='Opening slope';
  audio.start(); lockMouse();
  try {
    await loadWorld();
    closePanel(); clearInput(); world.reset(); setMode('playing'); lastFrame=performance.now(); updateHUD();
    world.render(0,'playing');
    if(!supportsTouch) notify('Space to pop · X to grab in the air',3200);
  } catch { setMode('title'); releaseMouse(); audio.pause(); showPanel('error'); }
  finally { pendingStart=false; startButton.disabled=false; startButton.querySelector('span').textContent='Start run'; }
}
startButton.onclick=start;
$('#help').onclick=()=>showPanel('controls');
$('#options').onclick=()=>{ if(mode==='playing') pause(); showPanel('settings'); };
$('#sound-toggle').onclick=()=>{ muted=!muted; writeSetting('muted',muted); soundUI(); };
$('#pause').onclick=pause;
$('#close-modal').onclick=back;
modal.addEventListener('cancel',e=>{e.preventDefault();back();});
modal.addEventListener('click',e=>{
  if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)back();return;}
  const b=e.target.closest('button'); if(!b)return;
  if(b.dataset.quality){quality=b.dataset.quality;writeSetting('quality',quality);world?.setQuality(quality);syncSettings();}
  if(b.dataset.sound){muted=b.dataset.sound==='off';writeSetting('muted',muted);soundUI();syncSettings();}
  if(b.dataset.action==='resume')resume();
  if(b.dataset.action==='restart'){resetRun();resume();}
  if(b.dataset.action==='settings')showPanel('settings');
  if(b.dataset.action==='leave')leave();
});
window.addEventListener('keydown',e=>{
  if (mode==='finished' && e.code==='KeyR' && !e.repeat) {
    e.preventDefault(); resetRun(); resume(); return;
  }
  if(mode!=='playing') return;
  if(['ArrowLeft','ArrowRight','ArrowDown','KeyA','KeyD','KeyS','KeyR','Space','KeyX','Escape','KeyP'].includes(e.code)) {
    e.preventDefault(); keys.add(e.code);
    if(e.repeat)return;
    if(e.code==='KeyR')resetRun();
    if(e.code==='Space')queuedPop=true;
    if(e.code==='Escape'||e.code==='KeyP')pause();
  }
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',()=>{clearInput();if(mode==='playing')pause();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='playing')pause();});
document.addEventListener('pointerlockchange',()=>{
  const locked=document.pointerLockElement===viewport;
  if(hadLock&&!locked&&mode==='playing')pause();
  hadLock=locked;
});
document.addEventListener('mousemove',e=>{if(mode==='playing'&&document.pointerLockElement===viewport)world.look(e.movementX,e.movementY);});
viewport.addEventListener('pointerdown',e=>{ if(mode!=='playing')return; if(!supportsTouch)lockMouse(); if(!document.pointerLockElement){drag={id:e.pointerId,x:e.clientX,y:e.clientY};viewport.setPointerCapture(e.pointerId);} });
viewport.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId||document.pointerLockElement)return;world.look(e.clientX-drag.x,e.clientY-drag.y);drag.x=e.clientX;drag.y=e.clientY;});
viewport.addEventListener('lostpointercapture',()=>{drag=null;});
for(const b of document.querySelectorAll('[data-hold]')){
  b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);held.add(b.dataset.hold);});
  b.addEventListener('lostpointercapture',()=>held.delete(b.dataset.hold));
}
document.querySelector('[data-pop]').addEventListener('pointerdown',e=>{e.preventDefault();queuedPop=true;});
function tick(now) {
  requestAnimationFrame(tick);
  const dt=Math.min(Math.max(0,(now-lastFrame)/1000),.15);lastFrame=now;
  if(mode!=='playing'||!world)return;
  const left=keys.has('ArrowLeft')||keys.has('KeyA')||held.has('left');
  const right=keys.has('ArrowRight')||keys.has('KeyD')||held.has('right');
  const priorCrash=world.state.crash, priorTricks=world.state.trickPoints;
  const wasLanding=world.state.landing;
  world.update(dt,{
    turn:Number(right)-Number(left),brake:keys.has('ArrowDown')||keys.has('KeyS')||held.has('brake'),
    pop:queuedPop,grab:keys.has('KeyX')||held.has('grab'),
  });
  queuedPop=false;
  if (world.state.trickPoints>priorTricks) notify(`Grab landed  +${world.state.trickPoints-priorTricks}`,1600);
  else if (world.slalom.award) notify(`Gate  +${world.slalom.award}`,1050);
  if(!priorCrash&&world.state.crash){audio.crash();notify('Caught an edge · recovering',1600);}
  if(priorCrash&&!world.state.crash)audio.land();
  else if(!wasLanding&&world.state.landing)audio.land();
  world.render(dt,'playing');audio.update(world.state,dt);updateHUD();
  if (world.state.finished) {
    clearInput(); setMode('finished'); releaseMouse(); audio.pause();
    clearTimeout(noticeTimer); $('#notice').classList.remove('visible');
    showPanel('finished');
  }
}
window.addEventListener('resize',()=>{world?.resize();if(mode==='paused'||mode==='finished')world?.render(0,'paused');});
requestAnimationFrame(tick);
// Prepare the first frame while the rider reads the title, after the poster can paint.
window.addEventListener('load',()=>setTimeout(()=>{if(!worldPromise)loadWorld().catch(()=>{});},350));
