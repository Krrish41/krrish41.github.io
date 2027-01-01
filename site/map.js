// In the morning the road goes on as a road on a map, past the other projects. A dot rides along with the scrolling.
import { takeOver } from './recordings.js';

export function startMap() {
  const map = document.querySelector('.map');
  if (!map) return;
  const road = drawRoad(map);
  const list = showOneAtATime(map.querySelector('.small'));
  // The hills are loaded when the map comes near.
  const near = new IntersectionObserver(([{ isIntersecting }]) => {
    if (!isIntersecting) return;
    map.toggleAttribute('data-near', true);
    near.disconnect();
  }, { rootMargin: '100% 0px' });
  near.observe(map);
  new ResizeObserver(() => { list(); road(); }).observe(map);
}

function drawRoad(map) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'road');
  svg.setAttribute('aria-hidden', 'true');
  // The road comes out of the haze: at the top its colours are transparent.
  svg.innerHTML = ['edge', 'lane', 'line'].map(part => `<linearGradient id="road-${part}" class="${part}" gradientUnits="userSpaceOnUse" x2="0" y2="180"><stop stop-opacity="0"/><stop offset="1"/></linearGradient>
    <path class="${part}" stroke="url(#road-${part})"/>`).join('');
  const rider = document.createElement('span');
  rider.className = 'rider';
  map.prepend(svg, rider);
  const about = map.querySelector('.about');
  const screens = [...map.querySelectorAll('.screen')];
  let points = [];

  // The road goes through the gaps that the page leaves between a picture and its text.
  function measure() {
    const kept = about.style.cssText;
    about.style.cssText = 'position: static'; // the way to the contact holds it and makes it larger
    const home = map.getBoundingClientRect();
    const narrow = innerWidth < 992;
    const side = narrow ? 14 : -28;
    const gap = (element, a, b, shift = 0) => {
      const row = element.getBoundingClientRect();
      const [left, right] = [a, b].map(part => part?.getBoundingClientRect()).sort((one, two) => one.left - two.left);
      const x = left && right && left.right <= right.left ? (left.right + right.left) / 2 - home.left + shift : side;
      return { x, top: row.top - home.top, bottom: row.bottom - home.top };
    };
    const topOf = selector => map.querySelector(selector).getBoundingClientRect().top - home.top;
    const work = [...map.querySelectorAll('.elsewhere li')].map(item => gap(item, item.children[0], item.children[1]));
    work[0].top = topOf('.elsewhere h2'); // the heading stands on the same side as the text
    const rows = [
      ...(narrow ? [{ x: side, top: topOf('.tools h2'), bottom: topOf('.tools h2') }] : []),
      ...[...map.querySelectorAll('.tools .stop')].map(stop => gap(stop, stop.children[0], stop.children[1])),
      ...pairs([...map.querySelectorAll('.sites .stop')]).map(([a, b]) => ({ ...gap(a, a, b), bottom: (b ?? a).getBoundingClientRect().bottom - home.top })),
      gap(map.querySelector('.small ul'), map.querySelector('.small h3'), map.querySelector('.small[data-staged] .screen')),
      ...work,
      { ...gap(about.children[0], about.children[0], about.children[1]), bottom: home.height },
    ];
    // It ends in the haze above the last picture, before the next text.
    points = [{ x: home.width / 2, top: 0, bottom: 60 }, ...rows, { x: home.width / 2, top: home.height + 110, bottom: home.height + 115 }];
    // The sun rises while the page goes on, so the shadows of the signs get shorter.
    for (const screen of screens) screen.style.setProperty('--low', (1 - (screen.getBoundingClientRect().top - home.top) / home.height).toFixed(2));
    const path = points.map(({ x, top, bottom }, i) => {
      if (!i) return `M${x} ${top}V${bottom}`;
      const last = points[i - 1];
      const middle = (last.bottom + top) / 2;
      return `C${last.x} ${middle} ${x} ${middle} ${x} ${top}V${bottom}`;
    }).join('');
    for (const part of svg.querySelectorAll('path')) part.setAttribute('d', path);
    about.style.cssText = kept;
    follow();
  }

  function follow() {
    waiting = 0;
    if (!points.length) return;
    const y = innerHeight * 0.6 - map.getBoundingClientRect().top;
    const i = points.findLastIndex(({ top }) => top <= y);
    const here = points[Math.max(0, i)];
    const next = points[i + 1];
    let { x } = here;
    let turn = 0;
    if (next && y > here.bottom) {
      // The point of the curve at this height, found by halving.
      const share = (y - here.bottom) / (next.top - here.bottom);
      let from = 0;
      let to = 1;
      for (let step = 0; step < 14; step++) {
        const t = (from + to) / 2;
        if (1.5 * t * (1 - t) + t ** 3 < share) from = t; else to = t;
      }
      x = here.x + (next.x - here.x) * (3 * from ** 2 - 2 * from ** 3);
      const across = (next.x - here.x) * 6 * from * (1 - from);
      const down = (next.top - here.bottom) * (1.5 - 3 * from + 3 * from ** 2);
      turn = -Math.atan2(across, down);
    }
    rider.hidden = y < 0 || y > map.clientHeight;
    rider.style.setProperty('--lamp', Math.max(0, 1 - (y / map.clientHeight) * 1.4).toFixed(2)); // nobody needs a lamp in the sun
    rider.style.transform = `translate(${x}px, ${y}px) rotate(${turn}rad)`;
  }
  let waiting = 0;
  addEventListener('scroll', () => { waiting ||= requestAnimationFrame(follow); }, { passive: true });
  return measure;
}

const pairs = items => items.flatMap((item, i) => (i % 2 ? [] : [[item, items[i + 1]]]));

// With a mouse and enough room the small things share one screen. It shows the one that has the focus,
// was pointed at last or has come to the middle of the window.
function showOneAtATime(section) {
  const room = matchMedia('(min-width: 62rem) and (hover: hover)');
  const items = [...section.querySelectorAll('li:has(.screen)')].map(item => ({ item, video: item.querySelector('video') }));
  items.forEach(({ item }, i) => item.style.setProperty('--at', i / Math.max(1, items.length - 1)));
  let shows = null;
  let active = 0;
  let inView = false;
  let pointer = {};
  const update = () => {
    items.forEach(({ item }, i) => item.toggleAttribute('data-active', Boolean(shows) && i === active));
    shows?.forEach((show, i) => show(inView && i === active));
  };
  new IntersectionObserver(([{ isIntersecting }]) => { inView = isIntersecting; update(); }, { rootMargin: '-20% 0px' }).observe(section.querySelector('ul'));
  const choose = i => { active = i; update(); };
  let chosenAt = null; // where the page stood when the visitor chose
  const chooseByHand = i => { chosenAt = scrollY; choose(i); };
  const middle = new IntersectionObserver(entries => {
    if (scrollY === chosenAt) return; // the report comes late, it is about the scrolling before
    const entry = entries.find(({ isIntersecting }) => isIntersecting);
    if (entry && !section.matches(':has(:focus-visible)')) choose(items.findIndex(({ item }) => item === entry.target));
  }, { rootMargin: '-49% 0px -50% 0px' });
  items.forEach(({ item }, i) => {
    middle.observe(item);
    item.addEventListener('focusin', () => chooseByHand(i));
    item.addEventListener('pointermove', ({ screenX, screenY }) => {
      if (pointer.x === screenX && pointer.y === screenY) return; // the page has moved, not the mouse
      pointer = { x: screenX, y: screenY };
      chooseByHand(i);
    });
  });
  return () => {
    if (room.matches === Boolean(shows)) return;
    if (room.matches) shows = items.map(({ video }) => (video ? takeOver(video) : () => {}));
    else { shows.forEach(show => { show(false); show(null); }); shows = null; }
    section.toggleAttribute('data-staged', room.matches);
    update();
  };
}