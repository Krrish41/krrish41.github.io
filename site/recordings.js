// Plays the recording that is in view and marks the line of its cue sheet or its caption.
// Without this file the videos still have their own controls, and each line of a cue sheet opens the video at its moment.

import { travel } from './travel.js';

const blocks = [...document.querySelectorAll(':is(.recording, .screen):has(source)')].map(block => ({
  block,
  video: block.querySelector('video'),
  cues: [...block.querySelectorAll('[data-at]')].map(line => ({ line, at: Number(line.dataset.at) })),
}));
const plays = new Map(blocks.map(({ video }) => [video, { visible: 0, stopped: false, ownPauses: 0 }]));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const connection = navigator.connection;
export const slowLine = () => Boolean(connection?.saveData) || /2g|3g/.test(connection?.effectiveType ?? '');
const staysStill = () => calm.matches || slowLine(); // the still picture and the play button remain

let chosen = null;
let pointedAt = null;
function pauseByItself(video) {
  if (video.paused) return;
  plays.get(video).ownPauses++; // each one is reported later, and there can be several before the first report
  video.pause();
}
function playMostVisible() {
  if (travel.on) return; // nobody sees a recording that passes in a quarter of a second
  const weight = ([video, { visible }]) => visible + (video === pointedAt ? 1 : 0);
  // One that already plays may stand half outside, for example because the visitor started it there.
  const enough = video => (video === chosen && !video.paused ? 0.25 : 0.6);
  const next = [...plays].filter(([video, state]) => state.visible > enough(video) && !state.stopped).sort((a, b) => weight(b) - weight(a))[0]?.[0] ?? null;
  if (next === chosen) return;
  const last = chosen;
  chosen = next;
  if (last) pauseByItself(last);
  if (next && !staysStill()) next.play().catch(() => {}); // the browser may forbid it, the button is still there
}

// While the computer is busy, the browser takes a fast connection for a slow one and corrects that later.
connection?.addEventListener?.('change', () => {
  if (chosen?.paused && !plays.get(chosen).stopped && !staysStill()) chosen.play().catch(() => {});
});

document.addEventListener('arrive', playMostVisible);

const observer = new IntersectionObserver(entries => {
  for (const { target, intersectionRatio } of entries) plays.get(target).visible = intersectionRatio;
  playMostVisible();
}, { threshold: [0, 0.3, 0.61, 0.8, 1] });

for (const { block, video, cues } of blocks) {
  const state = plays.get(video);

  const markCue = () => {
    const current = cues.findLast(({ at }) => at <= video.currentTime + 0.1);
    for (const cue of cues) {
      if (cue === current) cue.line.setAttribute('aria-current', 'true');
      else cue.line.removeAttribute('aria-current');
    }
  };
  markCue();
  video.addEventListener('timeupdate', markCue);
  video.addEventListener('seeking', markCue);

  // Somebody who pressed pause wants it to stay that way.
  video.addEventListener('pause', () => {
    if (state.ownPauses) state.ownPauses--;
    else state.stopped = true;
  });
  video.addEventListener('play', () => {
    if (video.paused) return; // the event comes late, another one plays by now
    state.stopped = false;
    if (state.shown === false) return pauseByItself(video); // it comes late, too, and the visitor has gone on to the next stop
    chosen = video;
    for (const other of blocks) if (other.video !== video) pauseByItself(other.video);
  });

  for (const { line, at } of cues) {
    line.addEventListener('click', event => {
      if (!line.href || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      const jump = () => { video.currentTime = at; };
      if (video.readyState) jump();
      else video.addEventListener('loadedmetadata', jump, { once: true });
      video.play().catch(() => {});
    });
  }
  if (block.matches('.screen')) {
    ownButton(video);
    block.addEventListener('pointerenter', () => { pointedAt = video; playMostVisible(); });
    block.addEventListener('pointerleave', () => { pointedAt = null; });
  }
  observer.observe(video);
}

// One round button instead of the controls of the browser. The answer gives the controls back.
export function ownButton(video) {
  if (!plays.has(video)) return () => {};
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'play';
  const name = video.getAttribute('aria-label').split(',')[0];
  const label = () => {
    button.toggleAttribute('data-playing', !video.paused);
    button.setAttribute('aria-label', `${video.paused ? 'Play' : 'Pause'} the recording of ${name}`);
  };
  const toggle = () => { if (video.paused) video.play().catch(() => {}); else video.pause(); };
  label();
  video.controls = false;
  video.addEventListener('play', label);
  video.addEventListener('pause', label);
  video.addEventListener('click', toggle);
  button.addEventListener('click', toggle);
  video.after(button);
  return () => {
    video.removeEventListener('play', label);
    video.removeEventListener('pause', label);
    video.removeEventListener('click', toggle);
    button.remove();
    video.controls = true;
  };
}

// The ride and the list of small things decide by themselves which recording is in view:
// call the answer with true, false, or null to give it back.
export function takeOver(video) {
  if (!plays.has(video)) return () => {}; // only a still picture
  observer.unobserve(video);
  const state = plays.get(video);
  const show = visible => {
    state.shown = visible === null ? null : Boolean(visible);
    if (visible === null) return observer.observe(video);
    state.visible = visible ? 1 : 0;
    playMostVisible();
  };
  show(false);
  return show;
}