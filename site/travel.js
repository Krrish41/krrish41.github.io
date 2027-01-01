// A link to another place on this page is a very quick ride there, not a jump. Whoever scrolls or presses a key in between stops it.
// While it lasts, no recording starts and no stop holds the camera. Then the document gets the event "arrive".
export const travel = { on: false };

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const smooth = t => t * t * (3 - 2 * t);

// Where the page has to stand, as the browser would do it.
function placeOf(goal) {
  const space = parseFloat(getComputedStyle(goal).scrollMarginTop) + (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);
  const end = document.documentElement.scrollHeight - innerHeight;
  return Math.min(end, Math.max(0, goal.getBoundingClientRect().top + scrollY - space));
}

export function startTravel() {
  let stop = () => {};
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href*="#"]:not(.skip)');
    if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || calm.matches) return;
    if (link.origin + link.pathname !== location.origin + location.pathname) return;
    const goal = document.getElementById(link.hash.slice(1));
    if (!goal) return;
    event.preventDefault();
    stop();

    const from = scrollY;
    const way = Math.abs(placeOf(goal) - from) / innerHeight;
    const time = 650 + 950 * (1 - Math.exp(-way / 8));
    const begin = performance.now();
    const hand = new AbortController();
    let frame = 0;
    stop = () => {
      cancelAnimationFrame(frame);
      hand.abort();
      stop = () => {};
      travel.on = false;
      document.dispatchEvent(new Event('arrive'));
    };
    const step = now => {
      const share = Math.min(1, Math.max(0, (now - begin) / time));
      // Asked again each time, because pictures on the way can still change their size.
      scrollTo({ top: from + (placeOf(goal) - from) * smooth(share), behavior: 'instant' });
      if (share < 1) { frame = requestAnimationFrame(step); return; }
      stop();
      location.hash = link.hash; // the browser does the rest: the address, the way back, and where the Tab key goes on
    };
    travel.on = true;
    frame = requestAnimationFrame(step);
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(type, () => stop(), { passive: true, signal: hand.signal });
  });
}
