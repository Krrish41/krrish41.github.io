// Plays the recording that is in view and marks the line of its cue sheet.
// Without this file the videos still have their own controls, and each line opens the video at its moment.

const blocks = [...document.querySelectorAll('.recording')].map(block => ({
  video: block.querySelector('video'),
  cues: [...block.querySelectorAll('.cues a')].map(link => ({ link, at: Number(link.dataset.at) })),
}));
const plays = new Map(blocks.map(({ video }) => [video, { visible: 0, stopped: false }]));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const staysStill = () => calm.matches || navigator.connection?.saveData;

let chosen = null;
function playMostVisible() {
  const next = [...plays].filter(([, state]) => state.visible > 0.6 && !state.stopped).sort(([, a], [, b]) => b.visible - a.visible)[0]?.[0] ?? null;
  if (next === chosen) return;
  const last = chosen;
  chosen = next;
  last?.pause();
  if (next && !staysStill()) next.play().catch(() => {}); // the browser may forbid it, the button is still there
}

const observer = new IntersectionObserver(entries => {
  for (const { target, intersectionRatio } of entries) plays.get(target).visible = intersectionRatio;
  playMostVisible();
}, { threshold: [0, 0.3, 0.61, 0.8, 1] });

for (const { video, cues } of blocks) {
  const state = plays.get(video);

  const markCue = () => {
    const current = cues.findLast(({ at }) => at <= video.currentTime + 0.1);
    for (const cue of cues) {
      if (cue === current) cue.link.setAttribute('aria-current', 'true');
      else cue.link.removeAttribute('aria-current');
    }
  };
  video.addEventListener('timeupdate', markCue);
  video.addEventListener('seeking', markCue);

  // Somebody who pressed pause wants it to stay that way.
  video.addEventListener('pause', () => { if (video === chosen) state.stopped = true; });
  video.addEventListener('play', () => {
    state.stopped = false;
    for (const other of blocks) if (other.video !== video) other.video.pause();
  });

  for (const { link, at } of cues) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      chosen = video;
      const jump = () => { video.currentTime = at; };
      if (video.readyState) jump();
      else video.addEventListener('loadedmetadata', jump, { once: true });
      video.play().catch(() => {});
    });
  }
  observer.observe(video);
}
