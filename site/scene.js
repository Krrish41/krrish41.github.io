// The rendered road and the recordings on its screens. manifest.json says where the corners of each screen are in each picture.
import { ownButton } from './recordings.js';

export const screenSize = { width: 1280, height: 800 };
const rim = 16;
const phoneRim = 8;
export const isPhone = () => innerWidth < 640;

export const fileOf = (view, n) => `/ride/${view}/${String(n).padStart(4, '0')}.webp`;

// Windows that are too small for a screen with text beside it or below it get the plain page.
export function viewOf() {
  if (innerWidth < innerHeight) return innerHeight >= 560 ? 'tall' : null;
  return innerWidth >= 1100 && innerHeight >= 600 ? 'wide' : null;
}

// The largest area that is needed for these corners, in pixels of the picture.
export function around(corners) {
  return {
    left: Math.min(...corners.flatMap(points => [points[0], points[6]])),
    right: Math.max(...corners.flatMap(points => [points[2], points[4]])),
    top: Math.min(...corners.flatMap(points => [points[1], points[3]])),
    bottom: Math.max(...corners.flatMap(points => [points[5], points[7]])),
  };
}

// The picture fills the window. What is cut off is never a screen at which the ride stops.
// On a phone it is a little larger, so that the screen reaches almost from edge to edge, and all of the sky above it is shown.
export function place(element, set, sign, width, height, close = isPhone()) {
  let scale = Math.max(width / set.width, height / set.height);
  // A window that is a little smaller than the picture shows it pixel by pixel, which is sharper than any other size.
  const exact = 1 / devicePixelRatio;
  if (scale < exact && scale > exact * 0.93) scale = exact;
  const start = (size, full, first) => Math.min(0, Math.max((size - full * scale) / 2, rim - first * scale));
  const whole = value => Math.round(value * devicePixelRatio) / devicePixelRatio;
  const box = { scale, x: whole(start(width, set.width, sign.left)), y: whole(start(height, set.height, sign.top)) };
  if (close) {
    box.scale = scale = Math.max(scale, (width - 2 * phoneRim) / (sign.right - sign.left));
    box.x = whole((width - (sign.left + sign.right) * scale) / 2);
    box.y = 0;
  }
  const lengths = { '--sign-left': sign.left * scale + box.x, '--sign-right': sign.right * scale + box.x, '--sign-bottom': sign.bottom * scale + box.y, '--px': scale, '--x': box.x, '--y': box.y };
  for (const [name, value] of Object.entries(lengths)) element.style.setProperty(name, `${value}px`);
  return box;
}

export const lay = (element, points, { scale, x }, y, size = screenSize) => {
  element.style.transform = onto(points.map((value, k) => value * scale + (k % 2 ? y : x)), size);
};

// The matrix that puts a flat element exactly onto four corners: top left, top right, bottom right, bottom left.
function onto([x0, y0, x1, y1, x2, y2, x3, y3], { width, height }) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const all = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / all;
  const h = (dx1 * dy3 - dx3 * dy1) / all;
  return `matrix3d(${[
    (x1 - x0 + g * x1) / width, (y1 - y0 + g * y1) / width, 0, g / width,
    (x3 - x0 + h * x3) / height, (y3 - y0 + h * y3) / height, 0, h / height,
    0, 0, 1, 0,
    x0, y0, 0, 1,
  ].map(value => +value.toFixed(8)).join(',')})`;
}

// The same places as in the ride, each as one still picture of its own.
export function stillScenes(night, manifest, articles, view) {
  const set = manifest.sets[view];
  const scenes = articles.map(article => {
    const sign = manifest.signs.indexOf(article.id);
    const frame = manifest.stops[view][sign];
    const points = manifest.corners[view][frame][sign];
    const video = article.querySelector('video');
    const home = video.parentElement;
    const scene = document.createElement('div');
    scene.className = 'scene';
    const picture = Object.assign(new Image(set.width, set.height), { alt: '', loading: 'lazy', src: fileOf(view, frame) });
    article.prepend(scene);
    scene.append(picture, video);
    const giveBack = ownButton(video);
    return {
      measure() {
        const box = place(article, set, around([points]), article.clientWidth, article.clientHeight);
        Object.assign(picture.style, { width: `${set.width * box.scale}px`, transform: `translate(${box.x}px, ${box.y}px)` });
        lay(video, points, box, box.y);
      },
      leave() {
        giveBack();
        video.removeAttribute('style');
        article.removeAttribute('style');
        home.prepend(video);
        scene.remove();
      },
    };
  });
  night.classList.add('dark', 'still');
  const measure = () => scenes.forEach(scene => scene.measure());
  measure();
  return {
    view,
    measure,
    leave() {
      scenes.forEach(scene => scene.leave());
      night.classList.remove('dark', 'still');
    },
  };
}