// The ride: scrolling moves along a road, and the recordings play on screens beside it. The pointer steers the lamp.
// It only rearranges what is on the page already.
import { openFilm, pointsAt } from './film.js';
import { startLamp } from './lamp.js';
import { takeOver } from './recordings.js';
import { rehearse } from './rehearse.js';
import { around, lay, place } from './scene.js';
import { startTitle } from './title.js';
import { travel } from './travel.js';
import { block, catchAt, goalOf, lengthOf, passing, startCamera } from './way.js';

const openingShare = 0.4; // of the first way, until the name and the opening are gone
const hidden = 0.002; // nobody can see that
export const mostDetail = 1.6; // the single pictures have up to so many points for each point of the film

export function ride(night, manifest, articles, view, kind) {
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
    return { article, panel: article.querySelector('.panel'), video, home, link, show: takeOver(video) };
  });
  const more = document.querySelector('#more');
  const item = document.createElement('li');
  item.innerHTML = `<a href="#more">${more.querySelector('h2').textContent}</a>`;
  list.append(item);
  night.prepend(stage, bar);
  night.classList.add('dark', 'ride');

  const last = set.count - 1;
  const leg = stops[1] - stops[0];
  const sign = around(stops.map((n, i) => corners[n][i]));
  const end = lengthOf(stops);
  const camera = startCamera(leg * 0.45);
  const film = openFilm(view, set, kind, signal, () => update());
  let screen = 0;
  let box = { scale: 1, x: 0, y: 0 };
  function measure() {
    const first = !screen;
    screen = stage.clientHeight;
    signs.forEach(({ article }, i) => {
      article.style.top = `${(i * block + catchAt) * screen}px`;
      article.style.height = `${(block + 1) * screen}px`;
    });
    night.style.height = `${(end + 1) * screen}px`;
    const width = stage.clientWidth;
    box = place(night, set, sign, width, screen);
    const sharp = Math.min(devicePixelRatio, mostDetail / box.scale);
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(screen * sharp);
    title.measure(canvas, sharp);
    drawn = '';
    if (first) camera.jump(goalOf(scrollY / screen, stops, set.count));
    update();
  }

  let waiting = 0;
  let before = 0;
  let drawn = '';
  let current = -2;
  function update() { waiting ||= requestAnimationFrame(draw); }
  const lamp = startLamp(stage, update, signal);
  const title = startTitle(intro, view, set, update, signal);


  function draw(time) {
    waiting = 0;
    const position = scrollY / screen;
    const goal = (travel.on ? passing : goalOf)(position, stops, set.count);
    const moves = camera.step(goal, before ? (time - before) / 1000 : 1 / 60, travel.on);
    before = moves ? time : 0;
    const at = Math.min(last, Math.max(0, camera.at));
    if (position < end + 2) film.want(at, camera.speed); else film.rest();

    const gone = Math.min(1, at / (stops[0] * openingShare));
    const spot = film.spot(at, Math.abs(camera.speed) / (leg * 0.5));
    if (spot.n >= 0 && position < end + 1) {
      const light = lamp.at(Math.min(1, (last - at) / (leg * 0.5))); // it goes out when the morning comes
      const still = film.still.share(goal, moves, time);
      if (still && still < 1) update();
      const now = [spot.n, spot.mix, still, gone, light.x, light.y, light.power, title.ready()].join();
      if (now !== drawn) {
        drawn = now;
        const sharp = canvas.width / stage.clientWidth;
        context.setTransform(sharp, 0, 0, sharp, 0, 0);
        film.paint(context, spot, box);
        if (still) film.still.paint(context, goal, still, box);
        lamp.shine(context, light, stage.clientWidth, box.y + set.height * 0.45 * box.scale);
        if (gone < 1) title.draw(context, { picture: spot.n + Math.round(spot.mix), gone, light, box });
        stage.dataset.drawn = spot.n;
        signs.forEach(({ video }, i) => {
          const points = pointsAt(corners, spot, i);
          video.toggleAttribute('data-lit', Boolean(points)); // screens far ahead are still switched off
          if (points) lay(video, points, box, box.y);
        });
      }
    }

    opening.style.opacity = 1 - gone;
    opening.toggleAttribute('data-far', gone === 1);
    signs.forEach((sign, i) => {
      // The text comes in the last moments of the ride to its screen and goes as soon as the camera leaves.
      // Not quite zero, so that the browser prepares the text while the camera stands still, and not in the middle of a glide.
      const shown = Math.max(hidden, 1 - Math.abs(at - stops[i]) / (leg * 0.14));
      if (shown === sign.shown) return;
      sign.shown = shown;
      sign.panel.style.opacity = shown;
      sign.article.toggleAttribute('data-far', shown === hidden);
    });
    // On a phone the list has only numbers, which say nothing beside the opening.
    bar.toggleAttribute('data-gone', position > end - 0.5 || (view === 'tall' && gone < 1));
    if (moves) update();
    // The recording starts when the camera has arrived. The browser needs a moment to start a video, and during the glide everybody would see that.
    const near = stops.findIndex((n, i) => !travel.on && goal === n && Math.abs(at - n) < (current === i ? leg * 0.1 : 0.6));
    if (near !== current) {
      current = near;
      signs.forEach(({ link, show }, i) => {
        if (i === near) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current');
        show(i === near);
      });
      name();
    }
  }

  function name() {
    const video = signs[current]?.video;
    pause.hidden = !video?.querySelector('source'); // a project can have only a still picture
    pause.textContent = video?.paused === false ? 'Pause' : 'Play';
  }
  // The first time that the browser draws a screen in a new way, it stops for a moment: half transparent, or with a moving picture.
  // So each of these happens once while the camera stands still.
  const thin = element => {
    element.style.opacity = 0.99;
    setTimeout(() => { element.style.opacity = ''; }, 250);
  };
  setTimeout(() => { thin(signs[0].video); thin(bar); }, 1200);
  rehearse(document.querySelectorAll('.map, .contact'), signal);
  for (const { video, article } of signs) {
    video.addEventListener('playing', () => thin(video), { once: true, signal });
    video.addEventListener('play', name, { signal });
    video.addEventListener('pause', name, { signal });
    // Somebody who comes with the keyboard sees the stop that has the focus.
    article.addEventListener('focusin', () => {
      if (!article.hasAttribute('data-far')) return;
      scrollTo({ top: parseFloat(article.style.top) + screen * 0.5, behavior: 'instant' });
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
  document.addEventListener('arrive', update, { signal });

  measure();
  return {
    view,
    measure,
    leave() {
      listeners.abort();
      cancelAnimationFrame(waiting);
      for (const { article, panel, video, home, show } of signs) {
        show(false);
        video.controls = Boolean(video.querySelector('source'));
        video.removeAttribute('style');
        video.removeAttribute('data-lit');
        article.removeAttribute('style');
        panel.removeAttribute('style');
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