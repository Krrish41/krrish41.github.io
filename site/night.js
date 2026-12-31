// Decides how the night part of a page is shown: as a ride, as still scenes, or as it stands in the HTML.
import { slowLine } from './recordings.js';
import { ride } from './ride.js';
import { stillScenes, viewOf } from './scene.js';

export async function startNight() {
  const night = document.querySelector('.night');
  if (!night) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const intro = night.querySelector('.intro');
  const goal = document.getElementById(location.hash.slice(1));
  const from = scrollY;
  const answer = await fetch('/ride/manifest.json');
  if (!answer.ok) return;
  const manifest = await answer.json();
  const articles = [...night.querySelectorAll('.project')];
  // Each project needs a recording, and its screen has to be in every picture of its stop.
  const complete = article => {
    const sign = manifest.signs.indexOf(article.id);
    return article.querySelector('video') && Object.keys(manifest.sets).every(view => {
      const [first, last] = manifest.stops[view][sign] ?? [0, -1];
      return last >= first && manifest.corners[view].slice(first, last + 1).every(corners => corners[sign]);
    });
  };
  if (!articles.every(complete)) throw new Error('manifest.json lacks a screen');
  // Never move the page under somebody who is already reading further down.
  if (scrollY > innerHeight / 2 && !(goal && scrollY === from)) return;

  const weak = () => slowLine() || (navigator.deviceMemory ?? 8) < 4;
  const moves = () => intro && !weak() && !calm.matches;
  let now = null;
  const change = () => {
    const inView = articles.findLast(article => {
      const { top, bottom } = article.getBoundingClientRect();
      return top < innerHeight / 2 && bottom > innerHeight / 2;
    });
    now?.leave();
    const view = viewOf();
    now = view && (moves() ? ride : stillScenes)(night, manifest, articles, view);
    inView?.scrollIntoView({ behavior: 'instant' });
  };
  change();
  goal?.scrollIntoView({ behavior: 'instant' });

  let width = innerWidth;
  addEventListener('resize', () => {
    const view = viewOf();
    if (view === 'tall' && innerWidth === width) return; // on a phone the address bar comes and goes
    width = innerWidth;
    if (view === (now?.view ?? null)) now?.measure(); else change();
  });
  calm.addEventListener('change', change);
  navigator.connection?.addEventListener?.('change', () => {
    if (moves() && !night.classList.contains('ride') && scrollY < innerHeight / 2) change();
  });
}