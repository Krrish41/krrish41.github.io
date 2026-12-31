// The ride: scrolling moves along a road, and the recordings play on screens beside it. The pointer steers the lamp.
// It only rearranges what is on the page already.
import { startLamp } from './lamp.js';
import { takeOver } from './recordings.js';
import { around, fileOf, lay, place } from './scene.js';
import { startTitle } from './title.js';

const wayLength = 0.8; // in screens: from one stop to the next
const stopLength = 1.2;
const fadeLength = 0.25; // before and after a stop, while the text stands still
const openingLength = 0.45; // until the name and the opening are gone

export function ride(night, manifest, articles, view) {
  const set = manifest.sets[view];
  const stops = manifest.stops[view];
  const corners = manifest.corners[view];
  const listeners = new AbortController();
  const { signal } = listeners;
  const intro = night.querySelector('.intro');
  const opening = intro.querySelector('.opening');
  const poster = intro.querySelector('picture');

  const stage = document.createElement('div');
  stage.className = 'ride-stage';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d', { alpha: false });
  const bar = document.createElement('div');
  bar.className = 'ride-bar';
  const list = document.createElement('ol');
  const pause = document.createElement('button');
  pause.type = 'button';
  bar.append(list, pause);
  stage.append(poster, canvas);

  const signs = articles.map((article, i) => {
    const video = article.querySelector('video');
    const home = video.parentElement;
    const link = document.createElement('a');
    link.href = `#${article.id}`;
    link.innerHTML = `<span class="number">${i + 1}</span> <span class="title"></span>`;
    link.querySelector('.title').textContent = article.querySelector('h3').textContent;
    link.setAttribute('aria-label', link.textContent); // a phone shows only the number
    const item = document.createElement('li');
    item.append(link);
    list.append(item);
    video.controls = false;
    video.style.zIndex = articles.length - i; // the nearer screen covers the one behind it
    stage.append(video);
    return { article, video, home, link, show: takeOver(video) };
  });
  const more = document.querySelector('#more');
  const item = document.createElement('li');
  item.innerHTML = `<a href="#more">${more.querySelector('h2').textContent}</a>`;
  list.append(item);
  night.prepend(stage, bar);
  night.classList.add('dark', 'ride');

  // Frames: small files stay in memory, only a few of them are decoded.
  const files = new Array(set.count);
  const pictures = new Map();
  const most = view === 'tall' ? 8 : 16;
  const wanted = [];
  const legs = [0, ...stops.map(([, last]) => last), set.count - 1];
  const asked = new Set();
  let loading = 0;
  function askFor(leg, steps) {
    for (const step of steps) {
      const key = `${leg}/${step}`;
      if (leg >= legs.length - 1 || asked.has(key)) continue;
      asked.add(key);
      for (let n = legs[leg]; n <= legs[leg + 1]; n += step) if (!(n in files)) { files[n] = null; wanted.push({ n, step }); }
    }
    load();
  }
  // Next is what is near, and a rough row of pictures comes before a complete one.
  const cost = ({ n, step }) => (Math.abs(n - target) + 4) / step;
  function load() {
    while (loading < 6 && wanted.length) {
      const [{ n }] = wanted.splice(wanted.reduce((best, one, i) => (cost(one) < cost(wanted[best]) ? i : best), 0), 1);
      loading++;
      fetch(fileOf(view, n), { signal })
        .then(answer => (answer.ok ? answer.blob() : Promise.reject(new Error(answer.status))))
        .then(file => { files[n] = file; update(); })
        .catch(() => {})
        .finally(() => { loading--; load(); });
    }
  }
  const decoding = new Set();
  function decode(n) {
    if (!files[n] || pictures.has(n) || decoding.has(n)) return;
    decoding.add(n);
    createImageBitmap(files[n]).then(picture => {
      if (signal.aborted) return picture.close();
      pictures.set(n, picture);
      while (pictures.size > most) {
        const farthest = [...pictures.keys()].reduce((a, b) => (Math.abs(a - target) > Math.abs(b - target) ? a : b));
        pictures.get(farthest).close();
        pictures.delete(farthest);
      }
      update();
    }).catch(() => {}).finally(() => decoding.delete(n));
  }
  const nearest = (n, has) => {
    for (let d = 0; d < set.count; d++) {
      if (has(n - d)) return n - d;
      if (has(n + d)) return n + d;
    }
    return -1;
  };

  const sign = around(stops.flatMap((frames, i) => frames.map(frame => corners[frame][i])));
  let screen = 0;
  let box = { scale: 1, x: 0, y: 0 };
  let target = 0;
  let before = 0;
  let laid = -1;
  function measure() {
    screen = stage.clientHeight;
    signs.forEach(({ article }, i) => {
      article.style.top = `${(i * (wayLength + stopLength) + wayLength - fadeLength) * screen}px`;
      article.style.height = `${(stopLength + 2 * fadeLength + 1) * screen}px`;
    });
    night.style.height = `${(signs.length * (wayLength + stopLength) + wayLength + 1) * screen}px`;
    const width = stage.clientWidth;
    box = place(night, set, sign, width, screen);
    const sharp = Math.min(devicePixelRatio, 1.5, 1 / box.scale);
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(screen * sharp);
    laid = -1;
    title.measure(canvas, sharp);
    update();
  }

  // Way and stop have the same length for every project, whatever number of frames they have.
  function frameAt(position) {
    const n = Math.min(Math.floor(position / (wayLength + stopLength)), signs.length);
    const rest = position - n * (wayLength + stopLength);
    const mix = (from, to, t) => Math.round(from + (to - from) * Math.min(1, Math.max(0, t)));
    if (n === signs.length) return mix(legs[n], set.count - 1, rest / wayLength);
    return rest < wayLength ? mix(legs[n], stops[n][0], rest / wayLength) : mix(stops[n][0], stops[n][1], (rest - wayLength) / stopLength);
  }

  let waiting = 0;
  let drawn = '';
  let current = -2;
  function update() { waiting ||= requestAnimationFrame(draw); }
  const lamp = startLamp(stage, update, signal);
  const title = startTitle(intro, view, set, update, signal);

  function draw() {
    waiting = 0;
    const position = scrollY / screen;
    const end = signs.length * (wayLength + stopLength) + wayLength;
    target = frameAt(Math.min(end, Math.max(0, position)));

    const picture = nearest(target, n => pictures.has(n));
    if (picture >= 0 && position < end + 1) {
      const gone = Math.min(1, Math.max(0, position / openingLength));
      const light = lamp.at(position > end - 1.2 ? (end - position) / 1.2 : 1); // it goes out when the morning comes
      const now = [picture, gone, light.x, light.y, light.power, title.ready()].join();
      if (now !== drawn) {
        drawn = now;
        const sharp = canvas.width / stage.clientWidth;
        context.setTransform(sharp, 0, 0, sharp, 0, 0);
        context.drawImage(pictures.get(picture), box.x, box.y, set.width * box.scale, set.height * box.scale);
        lamp.shine(context, light, stage.clientWidth, box.y + set.height * 0.45 * box.scale);
        if (gone < 1) title.draw(context, { picture, gone, light, box });
        stage.dataset.drawn = picture;
      }
      if (picture !== laid) {
        laid = picture;
        signs.forEach(({ video }, i) => {
          const points = corners[picture][i];
          video.toggleAttribute('data-lit', Boolean(points)); // screens far ahead are still switched off
          if (points) lay(video, points, box, box.y);
        });
      }
    }
    const ahead = target >= before ? 1 : -1;
    before = target;
    const best = nearest(target, n => files[n]);
    if (best >= 0) decode(best);
    for (let d = 1; d <= most / 3; d++) decode(target + d * ahead);

    if (scrollY > 0) {
      const leg = Math.min(legs.findLastIndex(first => first <= target), legs.length - 2);
      askFor(leg, [8, 4, 1]);
      askFor(leg + 1, [8, 4, 1]);
      if (leg) askFor(leg - 1, [8]);
    }

    opening.style.opacity = Math.max(0, 1 - position / openingLength);
    opening.toggleAttribute('data-far', position >= openingLength);
    signs.forEach((sign, i) => {
      const from = i * (wayLength + stopLength) + wayLength;
      const away = Math.max(from - position, position - from - stopLength, 0);
      const shown = Math.max(0, 1 - away / fadeLength);
      if (shown === sign.shown) return;
      sign.shown = shown;
      sign.article.style.opacity = shown;
      sign.article.toggleAttribute('data-far', shown === 0);
    });
    // On a phone the list has only numbers, which say nothing beside the opening.
    bar.toggleAttribute('data-gone', position > end - 0.5 || (view === 'tall' && position < openingLength));
    const at = signs.findIndex((_, i) => {
      const from = i * (wayLength + stopLength) + wayLength;
      return position > from - 0.2 && position < from + stopLength + 0.1;
    });
    if (at !== current) {
      current = at;
      signs.forEach(({ link, show }, i) => {
        if (i === at) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current');
        show(i === at);
      });
      name();
    }
  }

  function name() {
    const video = signs[current]?.video;
    pause.hidden = !video?.querySelector('source'); // a project can have only a still picture
    pause.textContent = video?.paused === false ? 'Pause' : 'Play';
  }
  for (const { video, article } of signs) {
    video.addEventListener('play', name, { signal });
    video.addEventListener('pause', name, { signal });
    // Somebody who comes with the keyboard sees the stop that has the focus.
    article.addEventListener('focusin', () => {
      if (!article.hasAttribute('data-far')) return;
      scrollTo({ top: parseFloat(article.style.top) + screen * (fadeLength + 0.1), behavior: 'instant' });
    }, { signal });
  }
  opening.addEventListener('focusin', () => {
    if (opening.hasAttribute('data-far')) scrollTo({ top: 0, behavior: 'instant' });
  }, { signal });
  pause.addEventListener('click', () => {
    const video = signs[current]?.video;
    if (video?.paused) video.play().catch(() => {}); else video?.pause();
  }, { signal });
  addEventListener('scroll', update, { passive: true, signal });

  askFor(0, [8]);
  measure();
  return {
    view,
    measure,
    leave() {
      listeners.abort();
      cancelAnimationFrame(waiting);
      for (const picture of pictures.values()) picture.close();
      for (const { article, video, home, show } of signs) {
        show(false);
        video.controls = Boolean(video.querySelector('source'));
        video.removeAttribute('style');
        video.removeAttribute('data-lit');
        article.removeAttribute('style');
        article.removeAttribute('data-far');
        home.prepend(video);
        show(null);
      }
      intro.prepend(poster);
      opening.removeAttribute('style');
      opening.removeAttribute('data-far');
      stage.remove();
      bar.remove();
      night.classList.remove('dark', 'ride');
      night.removeAttribute('style');
    },
  };
}