// The ride: scrolling moves along a road, and the recordings play on screens beside it. The pointer steers the lamp.
// It only rearranges what is on the page already.
import { startBreeze } from './breeze.js';
import { openFilm, pointsAt } from './film.js';
import { startLamp } from './lamp.js';
import { showPoster, takeOver } from './recordings.js';
import { rehearse } from './rehearse.js';
import { around, isPhone, lay, place } from './scene.js';
import { startTitle } from './title.js';
import { travel } from './travel.js';
import { block, catchAt, lastWay, lengthOf, opening as openingAt, passing, startCamera, startWay } from './way.js';

const openingShare = 0.4; // of the first way, until the name and the opening are gone
const hidden = 0.002; // nobody can see that
const mapAt = 0.3; // windows before the end of the ride, where the map comes into the window
const finger = 48; // pixels, the smallest area to tap
export const mostDetail = 2; // the largest stills have so many points for each point of the film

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
    // The list below says the same to the keyboard and to a screen reader.
    const far = document.createElement('a');
    Object.assign(far, { className: 'far', href: link.href, hidden: true, tabIndex: -1 });
    far.setAttribute('aria-hidden', 'true');
    far.append(Object.assign(document.createElement('span'), { textContent: article.querySelector('h3').textContent }));
    for (const [type, on] of [['pointerenter', true], ['pointerleave', false]]) far.addEventListener(type, () => video.toggleAttribute('data-called', on));
    stage.append(far);
    return { article, panel: article.querySelector('.panel'), video, home, link, far, show: takeOver(video) };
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
  const camera = startCamera(leg * 0.45, leg * 0.6);
  const goalOf = startWay(stops, set.count);
  const breeze = startBreeze(stage, canvas, { name: view, set, changed: () => update() }, signal);
  const film = openFilm(view, set, kind, signal, () => update(), poster.querySelector('img'));
  let screen = 0;
  let box = { scale: 1, x: 0, y: 0 };
  let boxes = [box, box]; // at the opening, and from the first screen on
  const boxAt = at => {
    const share = Math.min(1, at / stops[0]);
    const near = share * share * (3 - 2 * share);
    const [a, b] = boxes;
    return near === 1 ? b : { scale: a.scale + (b.scale - a.scale) * near, x: a.x + (b.x - a.x) * near, y: a.y + (b.y - a.y) * near };
  };
  function measure() {
    const first = !screen;
    screen = stage.clientHeight;
    signs.forEach(({ article }, i) => {
      article.style.top = `${(i * block + catchAt) * screen}px`;
      article.style.height = `${(block + 1) * screen}px`;
    });
    night.style.height = `${(end + 1) * screen}px`;
    const width = stage.clientWidth;
    boxes = [place(night, set, sign, width, screen, false), place(night, set, sign, width, screen)];
    box = boxAt(Math.max(0, camera.at));
    const sharp = Math.min(devicePixelRatio, mostDetail / boxes[1].scale);
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(screen * sharp);
    title.measure(canvas, sharp);
    breeze.measure(width, screen, sharp);
    drawn = '';
    if (first) camera.jump(goalOf(scrollY / screen, 0));
    update();
  }

  let waiting = 0;
  let before = 0;
  let drawn = '';
  let current = -2;
  let leap = 0; // the farthest place on the page since the camera was put to the end of the ride, otherwise 0
  let cover = 0; // how much of the last picture can be seen then
  let posterless = true; // the screens that nobody can see in the first view
  let mapIsNext = false;
  let hurries = false; // back to the opening, for somebody who didn't come slowly
  function update() { waiting ||= requestAnimationFrame(draw); }
  const lamp = startLamp(stage, update, signal);
  const title = startTitle(intro, view, set, update, signal);

  // A click on a screen that is still far away is the quick way there. Its area is large enough for a finger.
  let standing = '';
  function offerFarScreens(number, goal) {
    const now = number < 0 ? '' : [number, box.scale, box.x, box.y].join();
    if (now === standing) return;
    standing = now;
    signs.forEach(({ far, video }, i) => {
      const points = now && goal !== stops[i] && corners[number][i];
      far.hidden = !points;
      if (!points) return video.removeAttribute('data-called');
      const area = around([points]);
      const [left, top, right, bottom] = [area.left * box.scale + box.x, area.top * box.scale + box.y, area.right * box.scale + box.x, area.bottom * box.scale + box.y];
      const [width, height] = [Math.max(finger, right - left), Math.max(finger, bottom - top)];
      Object.assign(far.style, { left: `${(left + right - width) / 2}px`, top: `${(top + bottom - height) / 2}px`, width: `${width}px`, height: `${height}px` });
    });
  }

  function draw(time) {
    waiting = 0;
    const position = scrollY / screen;
    if (leap) leap = position < leap - 0.05 ? 0 : Math.max(leap, position);
    const goal = leap ? last : travel.on ? passing(position, stops, set.count) : goalOf(position, camera.at);
    const morning = position > end - lastWay;
    const seconds = before ? (time - before) / 1000 : 1 / 60;
    const home = position < openingAt && camera.at > goal;
    hurries = home && (hurries || camera.at - goal > stops[0] * 0.9);
    camera.pace = leg * (morning ? 1.5 : home ? 1 : 0.45); // at the end when the map comes, and nobody waits for the name in the sky
    if (morning && !mapIsNext) {
      mapIsNext = true;
      // The still pictures of the whole map, so that whoever rushes through it finds no empty screen.
      for (const picture of document.querySelectorAll('.map .screen img')) Object.assign(picture, { fetchPriority: 'low', loading: 'eager' });
    }
    const moves = camera.step(goal, seconds, travel.on || hurries);
    before = moves ? time : 0;
    const at = Math.min(last, Math.max(0, camera.at));
    box = boxAt(at);
    if (position < end + 2) film.want(at, camera.speed); else film.rest();
    if (posterless && (at > 0.5 || film.patient())) {
      posterless = false;
      for (const { video } of signs) showPoster(video);
      film.finish();
    }

    const gone = Math.min(1, at / (stops[0] * openingShare));
    const still = film.still.share(goal, moves, time);
    const spot = still === 1 ? { n: goal, mix: 0 } : film.spot(at, Math.abs(camera.speed) / (leg * 0.5), goal);
    // Whoever scrolls faster than the camera rides would come to the map with a picture of the night behind it. So the last picture,
    // which is only mist, fades in, at the latest when the map is there. The camera waits there until the visitor scrolls back.
    if (!leap && morning && goal - spot.n > leg * (position > end - mapAt ? 0.15 : 0.4) && film.get(last)) {
      leap = position;
      cover = 0;
    }
    if (leap && cover < 1) {
      camera.jump(last);
      breeze.hide();
      const next = Math.min(1, Math.max(cover + seconds / 0.25, (position - end + lastWay) / (lastWay - mapAt)));
      const sharp = canvas.width / stage.clientWidth;
      context.setTransform(sharp, 0, 0, sharp, 0, 0);
      context.globalAlpha = (next - cover) / (1 - cover); // it lies on what was drawn before
      film.paint(context, { n: last, mix: 0 }, box);
      context.globalAlpha = 1;
      cover = next;
      before = time;
      signs.forEach(({ video }) => video.removeAttribute('data-lit'));
      update();
    } else if (spot.n >= 0 && position < end + 1 && !film.still.awaited(goal)) {
      const light = lamp.at(Math.min(1, (last - at) / (leg * 0.5))); // it goes out when the morning comes
      if (still && still < 1) update();
      const pool = lamp.pool(light, stage.clientWidth, box.y + set.height * 0.45 * box.scale);
      const blows = still === 1 && breeze.draw(time, { number: goal, still: film.still.picture(goal), box, light, pool, name: gone ? null : title.opening() });
      if (blows) update(); else breeze.hide();
      const now = blows ? `breeze at ${spot.n}, name ${title.ready() > 0}` : [spot.n, spot.mix, still, gone, light.x, light.y, light.power, title.ready(), box.scale].join();
      if (now !== drawn) {
        drawn = now;
        const sharp = canvas.width / stage.clientWidth;
        context.setTransform(sharp, 0, 0, sharp, 0, 0);
        if (still < 1) film.paint(context, spot, box);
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

    offerFarScreens(moves || !stage.dataset.drawn ? -1 : spot.n, goal);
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
    stage.toggleAttribute('data-leap', leap && cover < 1);
    bar.toggleAttribute('data-gone', position > end - 0.5 || (view === 'tall' && gone < 1));
    if (moves) update();
    // The recording starts when the camera has arrived. The browser needs a moment to start a video, and during the glide everybody would see that.
    const near = stops.findIndex((n, i) => !travel.on && goal === n && Math.abs(at - n) < (current === i ? leg * 0.1 : 1.2));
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
  if (!isPhone()) rehearse(document.querySelectorAll('.map, .contact'), signal); // a second map is too much for the memory of a phone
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
        video.removeAttribute('data-called');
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