// Plays the recordings that are in view and marks the line of their cue sheets or captions.
// Without this file the videos still have their own controls, and each line of a cue sheet opens the video at its moment.

import { travel } from './travel.js';

const blocks = [...document.querySelectorAll(':is(.recording, .screen):has(source)')].map(block => ({
  block,
  video: block.querySelector('video'),
  cues: [...block.querySelectorAll('[data-at]')].map(line => ({ line, at: Number(line.dataset.at) })),
}));
const plays = new Map(blocks.map(({ video }) => [video, { visible: 0, stopped: false, ownPauses: 0 }]));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wide = matchMedia('(min-width: 62rem)');
const connection = navigator.connection;
const verySlow = () => Boolean(connection?.saveData) || /2g/.test(connection?.effectiveType ?? '');
// A busy computer is often reported as "3g", because every answer takes long there. The number of megabits tells the two apart.
export const slowLine = () => verySlow() || (connection?.effectiveType === '3g' && !(connection.downlink > 1.5));
const staysStill = () => calm.matches || verySlow(); // the still picture and the play button remain

function pauseByItself(video) {
  if (video.paused) return;
  plays.get(video).ownPauses++; // each one is reported later, and there can be several before the first report
  video.pause();
}
function playWhatIsInView() {
  if (travel.on) return; // nobody sees a recording that passes in a quarter of a second
  // One that already plays goes on until almost all of it has left the window.
  const seen = [...plays].filter(([video, { visible, stopped }]) => !stopped && visible > (video.paused ? 0.35 : 0.1));
  // So many at the same time at most, the others follow as soon as there is room.
  const chosen = new Set(seen.sort(([, a], [, b]) => b.visible - a.visible).slice(0, wide.matches ? 4 : 2).map(([video]) => video));
  for (const video of plays.keys()) {
    if (!chosen.has(video)) pauseByItself(video);
    else if (video.paused && !staysStill()) video.play().catch(() => {}); // the browser may forbid it, the button is still there
  }
}

// While the computer is busy, the browser takes a fast connection for a slow one and corrects that later.
connection?.addEventListener?.('change', playWhatIsInView);
document.addEventListener('arrive', playWhatIsInView);

const observer = new IntersectionObserver(entries => {
  for (const { target, intersectionRatio } of entries) plays.get(target).visible = intersectionRatio;
  playWhatIsInView();
}, { threshold: [0, 0.11, 0.2, 0.36, 0.5, 0.65, 0.8, 1] });
// On the map the next recording is loaded shortly before it comes into view, so that it starts at once.
const soon = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting || staysStill() || travel.on) continue;
    target.preload = wide.matches ? 'auto' : 'metadata';
    soon.unobserve(target);
  }
}, { rootMargin: '40% 0px' });
// The still pictures of the large recordings that are not in the first view, see build.mjs.
const pictures = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) if (isIntersecting) showPoster(target);
}, { rootMargin: '50% 0px' });
for (const video of document.querySelectorAll('video[data-poster]')) pictures.observe(video);
export function showPoster(video) {
  if (!video.dataset.poster) return;
  video.poster = video.dataset.poster;
  delete video.dataset.poster;
  pictures.unobserve(video);
}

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
    if (state.shown === false) pauseByItself(video); // it comes late, too, and the visitor has gone on to the next stop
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
    soon.observe(video);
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
  soon.unobserve(video);
  pictures.unobserve(video);
  const state = plays.get(video);
  const show = visible => {
    state.shown = visible === null ? null : Boolean(visible);
    if (visible === null) {
      if (video.dataset.poster) pictures.observe(video);
      return observer.observe(video);
    }
    state.visible = visible ? 1 : 0;
    playWhatIsInView();
  };
  show(false);
  return show;
}