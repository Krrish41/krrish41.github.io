// The last scene. "About" stays where it is, the camera dives through the map down to the road,
// and there is a fifth screen, on which the visitor writes. GitHub and LinkedIn are the signs beside it.
import { startBreeze } from './breeze.js';
import { openFilm, pointsAt } from './film.js';
import { mostDetail } from './ride.js';
import { around, fileOf, lay, place, screenSize } from './scene.js';
import { travel } from './travel.js';
import { startCamera } from './way.js';

const ownWay = 0.3; // windows that the visitor scrolls by himself, then the camera goes on alone
const way = 0.7; // windows that he can scroll in all
const quick = 0.55; // seconds that the scene takes at least to come through the map, also when the camera did not ride
const clear = { wide: 0.52, tall: 0.42 }; // the share of the film until "About" is away. Before 0.4 and 0.33 there is only mist, and the window would be empty
const textSizes = [132, 104, 84, 66]; // on a screen of 1280 x 800, the first one at which the text fits
const boardWidth = 600;
const noLamp = { x: 0, y: 0, radius: 1, power: 0 }; // it is morning

const smooth = t => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
const lengthOf = ([x0, y0], [x1, y1]) => Math.hypot(x1 - x0, y1 - y0);

// The only place from which the page opens another program. A test stops the event, otherwise a window would open on its computer.
function openMail(address) {
  if (dispatchEvent(new CustomEvent('openmail', { detail: address, cancelable: true }))) location.href = address;
}

// The message goes to the visitor's own mail program. Without this file the form does the same.
export function startForm() {
  const form = document.querySelector('.contact form');
  if (!form) return;
  const field = form.querySelector('textarea');
  const address = document.querySelector('.address a');
  const copy = document.querySelector('.address button');
  const answer = form.querySelector('[role=status]');
  const hint = answer.textContent;

  form.addEventListener('submit', event => {
    event.preventDefault();
    const { subject, body } = Object.fromEntries(new FormData(form));
    openMail(`${form.action}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
    answer.textContent = 'If nothing opens, copy the address below.';
  });
  field.addEventListener('input', () => {
    const text = field.value.length < field.maxLength ? hint : 'The screen is full. Go on in your mail program.';
    if (text !== answer.textContent) answer.textContent = text;
  });
  copy.hidden = false;
  copy.addEventListener('click', () => {
    const say = text => {
      copy.textContent = text;
      setTimeout(() => { copy.textContent = 'Copy'; }, 2500);
    };
    // Where the browser refuses, the address is marked, so that the visitor can copy it himself.
    navigator.clipboard.writeText(address.textContent).then(() => say('Copied'), () => getSelection().selectAllChildren(address));
  });
}

export function contactScene(manifest, view, kind, mayMove) {
  const name = `contact-${view}`;
  const set = manifest.sets[name];
  const moves = mayMove && set?.count > 1;
  const section = document.querySelector('.contact');
  if (!set || !section) return null;
  const corners = manifest.corners[name];
  const last = set.count - 1;
  const [screen, ...boards] = ['letter', 'sign-1', 'sign-2'].map(name => corners[last][name]);
  const map = document.querySelector('.map');
  const about = map.querySelector('.about');
  const stage = section.firstElementChild;
  const form = section.querySelector('form');
  const field = form.querySelector('textarea');
  const send = form.querySelector('button');
  const links = [...section.querySelectorAll('.links a')];
  const listeners = new AbortController();
  const { signal } = listeners;
  const picture = moves ? document.createElement('canvas') : Object.assign(new Image(set.width, set.height), { loading: 'lazy', alt: '', src: fileOf(name, last) });
  const context = moves && picture.getContext('2d');
  if (moves) picture.setAttribute('aria-hidden', 'true');
  stage.prepend(picture);
  section.dataset.scene = moves ? 'ride' : 'still';

  const breeze = moves && startBreeze(stage, picture, { name, set, changed: () => update() }, signal);
  const camera = startCamera(set.count);
  if (!moves) camera.jump(last);
  let film = null;
  let box = { scale: 1, x: 0, y: 0 };
  let height = 0;
  let waiting = 0;
  let before = 0;
  let drawn = '';
  let moving = false;
  let seen = 0; // how far the visitor sees the dive, 0 to 1. Without a picture it does not begin
  const update = () => { waiting ||= requestAnimationFrame(draw); };
  const placeNow = () => -section.getBoundingClientRect().top / height;

  function measure() {
    height = stage.clientHeight;
    const width = stage.clientWidth;
    if (moves) {
      // "About" stops in the middle of the window, or with its end at the lower edge. There the scene begins.
      const tall = about.offsetHeight;
      const top = Math.min((height - tall) / 2, height - tall - 24);
      about.style.top = `${top}px`;
      about.style.scrollMarginTop = `${Math.max(0, top - 24)}px`;
      map.style.paddingBottom = `${way * height}px`;
      section.style.marginTop = `${-way * height - tall - top}px`;
      section.style.height = `${(1 + way) * height}px`;
      section.style.scrollMarginTop = `${-way * height}px`;
    }
    box = place(section, set, around([screen, ...boards]), width, height);
    if (moves) {
      const sharp = Math.min(devicePixelRatio, mostDetail / box.scale);
      picture.width = Math.round(width * sharp);
      picture.height = Math.round(height * sharp);
      breeze.measure(width, height, sharp);
    } else {
      Object.assign(picture.style, { width: `${set.width * box.scale}px`, transform: `translate(${box.x}px, ${box.y}px)` });
      picture.style.setProperty('--cut', `${-box.y}px`); // what lies above the window, so that the haze begins at its edge
    }
    // --k: how many pixels of the flat screen or board make one pixel of the window
    const k = (points, flat) => flat / (lengthOf(points, points.slice(2)) * box.scale);
    form.style.setProperty('--k', k(screen, screenSize.width));
    links.forEach((link, i) => {
      const points = boards[i];
      link.style.setProperty('--k', k(points, boardWidth));
      const tall = boardWidth * lengthOf(points, points.slice(6)) / lengthOf(points, points.slice(2));
      link.size = { width: boardWidth, height: Math.round(tall) };
      Object.assign(link.style, { width: `${boardWidth}px`, height: `${link.size.height}px` });
    });
    drawn = '';
    fit();
    if (!moves) return hang({ n: last, mix: 0 });
    update();
  }

  // Screen and signs are real text, laid onto their places in the picture.
  function hang(spot) {
    const on = (element, name, size) => {
      const points = pointsAt(corners, spot, name);
      if (points) lay(element, points, box, box.y, size);
      return Boolean(points);
    };
    on(form, 'letter');
    links.forEach((link, i) => on(link, `sign-${i + 1}`, link.size));
  }

  function draw(time) {
    waiting = 0;
    const position = placeNow();
    film ??= openFilm(name, set, kind, signal, update);
    if (scrollY > 0) film.finish();
    if (!film.complete() && map.getBoundingClientRect().top < height) film.load();
    if (position < -2.5) { film.rest(); breeze.hide(); camera.jump(0); seen = 0; return; }
    const own = Math.max(0, Math.min(1, position / ownWay)) * last * 0.06;
    const goal = travel.on ? last * Math.min(1, Math.max(0, position / way)) : position >= ownWay ? last : Math.round(own);
    const seconds = before ? (time - before) / 1000 : 1 / 60;
    camera.pace = set.count * (position > way - 0.05 ? 1.25 : 0.6); // at the end of the page nobody wants to wait
    // If the film is not there yet, the scene begins with its last picture. Until that one is there as well, "About" stays.
    const late = goal === last && camera.at < last * 0.5 && !film.complete();
    if (late && film.get(last)) camera.jump(last);
    const going = late ? false : camera.step(goal, seconds, travel.on);
    const at = Math.min(last, Math.max(0, camera.at));
    film.want(at, camera.speed);
    const spot = film.spot(at, Math.abs(camera.speed) / (set.count * 0.5), goal);
    const still = film.still.share(goal, going || late, time);
    if (still && still < 1) update();
    if (still === 1 && breeze.draw(time, { number: goal, still: film.still.picture(goal), box, light: noLamp, pool: noLamp, name: null })) update();
    else breeze.hide();
    const now = [spot.n, spot.mix, still].join();
    if (spot.n >= 0 && now !== drawn) {
      drawn = now;
      const sharp = picture.width / stage.clientWidth;
      context.setTransform(sharp, 0, 0, sharp, 0, 0);
      film.paint(context, spot, box);
      if (still) film.still.paint(context, goal, still, box);
      hang(spot);
      stage.dataset.drawn = spot.n;
    }
    const most = Math.min(0.05, seconds) / quick;
    const wish = spot.n < 0 ? 0 : Math.min(at, spot.n + 1) / last; // on a slow computer the film comes later than the camera, and "About" waits for it
    seen += Math.min(most, Math.max(-most, wish - seen));
    if (seen !== wish) update();
    before = going || seen !== wish ? time : 0;
    // The visitor goes down through the map: it comes closer and dissolves.
    const share = seen / clear[view];
    const dive = smooth(share);
    picture.style.opacity = smooth((share - 0.4) / 0.6);
    about.style.transform = dive ? `scale(${1 + dive * 0.9})` : '';
    about.style.opacity = dive ? 1 - smooth((share - 0.55) / 0.45) : '';
    stage.toggleAttribute('data-here', dive > 0.5);
    const lit = seen > 0.86;
    if (lit && !stage.hasAttribute('data-lit')) greet();
    stage.toggleAttribute('data-lit', lit);
    if (going) update();
    else if (moving) makeRoom(); // somebody can tap the field before the camera has arrived
    moving = going;
  }

  // The screen is switched on, and the invitation is written letter by letter, as the visitor's own words will be.
  const invitation = field.placeholder;
  let writing = 0;
  function greet() {
    clearInterval(writing);
    let letters = 0;
    field.placeholder = '';
    writing = setInterval(() => {
      field.placeholder = invitation.slice(0, ++letters);
      if (letters >= invitation.length) clearInterval(writing);
    }, 45);
  }

  function fit() {
    for (const size of textSizes) {
      field.style.fontSize = `${size}px`;
      if (field.scrollHeight <= field.clientHeight) break;
    }
  }
  field.addEventListener('input', fit, { signal });

  // The keyboard of a phone covers half of the window. The scene moves up until the button stands above it.
  const eye = window.visualViewport;
  let up = 0;
  function makeRoom() {
    let wish = 0;
    if (eye && form.contains(document.activeElement)) {
      const now = -parseFloat(getComputedStyle(stage).translate.split(' ')[1]) || 0; // it may still be on its way up
      const seen = eye.offsetTop + eye.height;
      const room = form.getBoundingClientRect().top + now - eye.offsetTop - 8;
      wish = Math.max(0, Math.min(send.getBoundingClientRect().bottom + now + 12 - seen, room));
    }
    if (Math.abs(wish - up) < 1) return;
    up = wish;
    stage.style.translate = up ? `0 ${-up}px` : '';
  }
  if (eye) for (const type of ['resize', 'scroll']) eye.addEventListener(type, makeRoom, { signal });
  form.addEventListener('focusin', makeRoom, { signal });
  form.addEventListener('focusout', () => setTimeout(makeRoom), { signal });

  if (moves) {
    addEventListener('scroll', update, { passive: true, signal });
    document.addEventListener('arrive', update, { signal });
    // Somebody who comes with the keyboard sees what has the focus.
    stage.addEventListener('focusin', () => {
      if (placeNow() < ownWay) scrollTo({ top: section.getBoundingClientRect().top + scrollY + way * height, behavior: 'instant' });
    }, { signal });
  }
  const sizes = new ResizeObserver(() => { if (moves) measure(); });
  sizes.observe(about);
  measure();

  return {
    measure,
    leave() {
      listeners.abort();
      sizes.disconnect();
      cancelAnimationFrame(waiting);
      clearInterval(writing);
      field.placeholder = invitation;
      picture.remove();
      delete section.dataset.scene;
      for (const name of ['data-drawn', 'data-here', 'data-lit']) stage.removeAttribute(name);
      for (const element of [map, about, section, stage, form, field, ...links]) element.removeAttribute('style');
    },
  };
}
