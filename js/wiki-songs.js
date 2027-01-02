// Milestone 94 (F35): the songs on the page Music of the Chronicle, at home and online. The notes and scales stand in the
// page itself (#songdata), nothing is asked of the Pi. Without this script, or without Web Audio, there are no buttons.
import { instruments, noise, songPlayer } from './songs.js';

const KEY = 'ae.songs.volume', Audio = window.AudioContext || window.webkitAudioContext;
const D = JSON.parse(document.getElementById('songdata').textContent);
const buttons = [...document.querySelectorAll('button[data-play]')], bar = document.getElementById('songvol'), slider = bar.querySelector('input');
try { const v = localStorage.getItem(KEY); if (v !== null && +v >= 0 && +v <= 1) slider.value = v; } catch { /* private window: as it is */ }

let kit = null, out = null;
const player = songPlayer(() => {
  if (!kit) {
    try {
      const ac = new Audio(), comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
      out = ac.createGain(); out.gain.value = +slider.value; out.connect(comp).connect(ac.destination);
      kit = { ac, note: instruments(ac, noise(ac)).note, dest: out };
    } catch { return null; }
  }
  kit.ac.resume?.();
  return kit;
});
player.onchange = () => { for (const b of buttons) { const on = b.dataset.play === player.playing; b.textContent = on ? '■ Stop' : '▶ Play'; b.setAttribute('aria-label', `${on ? 'Stop' : 'Play'} ${b.dataset.name}`); b.classList.toggle('on', on); } };
slider.oninput = () => { if (out) out.gain.setTargetAtTime(+slider.value, kit.ac.currentTime, .03); try { localStorage.setItem(KEY, slider.value); } catch { /* fine */ } };
for (const b of buttons) b.onclick = () => { const s = D.songs[b.dataset.play]; player.toggle(b.dataset.play, s, D.scales[s.scale], s.inst); };
addEventListener('pagehide', () => player.stop());
if (Audio) { player.onchange(); bar.hidden = false; for (const b of buttons) b.hidden = false; }
window.__songs = { get playing() { return player.playing; }, get kit() { return kit; } };
