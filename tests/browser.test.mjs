// Uses dist/ like a visitor. Needs Microsoft Edge, or another browser with BROWSER_CHANNEL=chrome.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { chromium } from 'playwright-core';

const port = 5371;
const site = `http://localhost:${port}`;
const addresses = ['/', '/projects/space-cargo-runner/', '/projects/provenance-protocol/', '/nothing-here'];
let browser;
let server;

before(async () => {
  server = spawn(process.execPath, [path.resolve(import.meta.dirname, '..', 'scripts', 'serve.mjs'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(resolve => server.stdout.once('data', resolve));
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });
});
// Also after a failure, otherwise its page goes on and slows down all tests that follow.
afterEach(() => Promise.all(browser.contexts().map(context => context.close())));
after(async () => {
  await browser?.close();
  server?.kill();
});

// Nothing that a test does may open a program on this computer. Mail addresses end up in window.sent instead.
const keepMailInside = context => context.addInitScript(() => {
  window.sent = [];
  const keep = (event, address) => { event.preventDefault(); window.sent.push(address); };
  addEventListener('openmail', event => keep(event, event.detail));
  addEventListener('click', event => {
    const link = event.target.closest?.('a[href^="mailto:"]');
    if (link) keep(event, link.href);
  }, true);
});

// With plain: true the ride has no pictures to show, so the page keeps its simple form.
async function open(address, { plain, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
  await keepMailInside(context);
  // A busy computer looks like a slow connection, and then no video plays by itself.
  await context.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: undefined }));
  const page = await context.newPage();
  if (plain) await page.route('**/ride/manifest.json', route => route.fulfill({ status: 404 }));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => message.type() === 'error' && !message.text().includes('404') && errors.push(message.text()));
  await page.goto(site + address, { waitUntil: 'load' });
  return { page, errors, close: () => context.close() };
}
const firstVideo = page => page.locator('video').first();
const isPlaying = video => video.evaluate(async element => {
  const from = element.currentTime;
  await new Promise(resolve => setTimeout(resolve, 500));
  return !element.paused && element.currentTime !== from;
});

test('no page is wider than the window, from 360 to 1920 px', async () => {
  const { page, errors, close } = await open('/');
  for (const address of addresses) {
    await page.goto(site + address);
    for (const width of [360, 390, 768, 1000, 1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      // The page reacts to the new size within the next frame.
      assert.ok(await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => setTimeout(() => resolve(document.documentElement.scrollWidth <= innerWidth))))), `${address} at ${width} px`);
    }
  }
  assert.deepEqual(errors, []);
  await close();
});

test('every caption fits between its screen and the text below, from 360 to 1920 px', async () => {
  const { page, close } = await open('/');
  for (const width of [360, 390, 768, 1000, 1100, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(100);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('main .caption')].filter(caption =>
      Math.max(...[...caption.children].map(line => line.getBoundingClientRect().bottom)) > caption.getBoundingClientRect().bottom + 1).map(caption => caption.closest('[id]').id)), [], `at ${width} px`);
  }
  await close();
});

// Otherwise a strip of the still picture shows beside a recording that has become dark.
test('a recording fills its frame on the map, from 360 to 1920 px', async () => {
  const { page, close } = await open('/');
  for (const width of [360, 820, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(100);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.screen > video')].filter(({ clientWidth, clientHeight }) =>
      Math.abs(clientWidth - clientHeight * 1.6) > 1.5).map(video => video.closest('[id]').id)), [], `at ${width} px`);
  }
  await close();
});

test('text is at least 14 px in at most six sizes, and everything to tap is at least 44 px high', async () => {
  const sizes = new Set();
  const { page, close } = await open('/', { viewport: { width: 360, height: 800 } });
  for (const address of addresses) {
    await page.goto(site + address);
    const found = await page.evaluate(() => {
      const texts = [...document.querySelectorAll('body *')].filter(element => [...element.childNodes].some(node => node.nodeType === 3 && node.data.trim()));
      const targets = [...document.querySelectorAll('a, button, summary')].filter(element => element.checkVisibility() && !element.closest('p:not(.links)'));
      return {
        // The lettering on the signs of the last scene belongs to the picture. On the screen there, --k makes up for its size.
        sizes: texts.filter(element => !element.closest('[data-scene] .links')).map(element => {
          const style = getComputedStyle(element);
          return Math.round(parseFloat(style.fontSize) / (Number(style.getPropertyValue('--k')) || 1) * 100) / 100;
        }),
        small: targets.filter(element => { const { width, height } = element.getBoundingClientRect(); return height < 44 || width < 44; }).map(element => element.textContent.trim()),
      };
    });
    assert.deepEqual(found.small, [], address);
    for (const size of found.sizes) sizes.add(size);
  }
  assert.ok(Math.min(...sizes) >= 14 && sizes.size <= 6, [...sizes].join(', '));
  await close();
});

test('all buttons have one look, and capitals stand in their middle', async () => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1920, height: 935 }]) {
    const { page, close } = await open('/', { viewport });
    await page.evaluate(() => document.fonts.ready);
    const buttons = await page.evaluate(() => [...document.querySelectorAll('.links a, .address a, .address button, .ride-bar a, .ride-bar button, .contact form button')]
      .filter(element => element.checkVisibility() && !element.closest('[data-scene]'))
      .map(element => {
        const { fontSize, fontWeight, borderRadius, font } = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        const pen = document.createElement('canvas').getContext('2d');
        pen.font = font;
        const foot = document.createElement('span'); // it stands on the line of the letters
        foot.style.cssText = 'display: inline-block; align-self: baseline';
        const word = document.createElement('span');
        word.append(...element.childNodes, foot);
        element.append(word);
        const middle = foot.getBoundingClientRect().bottom - pen.measureText('H').actualBoundingBoxAscent / 2;
        return { name: word.textContent.trim(), look: [fontSize, fontWeight, borderRadius, element.offsetHeight].join(' '), off: middle - (box.top + box.height / 2) };
      }));
    assert.ok(buttons.length > 20, `${buttons.length} buttons`);
    assert.deepEqual([...new Set(buttons.map(({ look }) => look))], [buttons[0].look], `${viewport.width} px`);
    assert.deepEqual(buttons.filter(({ off }) => Math.abs(off) > 1), [], `${viewport.width} px`);
    await close();
  }
});

test('a recording plays when it is in view and loads nothing before', async () => {
  const { page, errors, close } = await open('/', { plain: true });
  const requests = [];
  page.on('request', request => request.url().includes('/videos/') && requests.push(request.url()));
  const video = firstVideo(page);
  const last = page.locator('.project video').last();
  await video.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('video').currentTime > 0.3);
  assert.equal(await last.evaluate(element => element.readyState), 0);
  await last.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await page.waitForFunction(() => [...document.querySelectorAll('.project video')].at(-1).currentTime > 0.3);
  assert.ok(await video.evaluate(element => element.paused), 'the first one goes on playing');
  assert.deepEqual(errors, []);
  await close();
});

test('every recording below the ride plays by itself as soon as it is in view', async () => {
  for (const [width, height, most] of [[1440, 900, 4], [390, 844, 2]]) {
    const { page, errors, close } = await open('/', { viewport: { width, height } });
    const names = await page.evaluate(() => [...document.querySelectorAll('.map :is(.stop, li):has(.screen source)')].map(({ id }) => id));
    assert.ok(names.length > 10, names.join(', '));
    const wrong = [];
    for (const name of names) {
      await page.evaluate(name => {
        const item = document.getElementById(name);
        (item.closest('.small[data-staged]') ? item : item.querySelector('.screen')).scrollIntoView({ block: 'center', behavior: 'instant' });
      }, name);
      // This one, and whatever else can be seen.
      await page.waitForFunction(name => {
        const plays = video => !video.paused && video.currentTime > 0.1;
        const share = ({ top, bottom, height }) => (Math.min(bottom, innerHeight) - Math.max(top, 0)) / height;
        return plays(document.getElementById(name).querySelector('video'))
          && [...document.querySelectorAll('.map .stop video')].every(video => share(video.getBoundingClientRect()) < 0.5 || plays(video));
      }, name).catch(() => wrong.push(name));
      const together = await page.evaluate(() => [...document.querySelectorAll('video')].filter(video => !video.paused).length);
      assert.ok(together <= most, `${together} recordings at the same time near ${name} at ${width} px`);
    }
    assert.deepEqual(wrong, [], `at ${width} px`);
    assert.deepEqual(errors, []);
    await close();
  }
});

test('a line of the cue sheet jumps to its moment and is marked', async () => {
  const { page, close } = await open('/', { plain: true });
  const line = page.locator('.recording').first().locator('.cues a').nth(2);
  const at = Number(await line.getAttribute('data-at'));
  await line.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(at => document.querySelector('video').currentTime >= at, at);
  await page.waitForFunction(() => document.querySelectorAll('.recording .cues a')[2].getAttribute('aria-current') === 'true');
  await close();
});

test('pause stays pause when the visitor scrolls away and back', async () => {
  const { page, close } = await open('/', { plain: true });
  const video = firstVideo(page);
  await video.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('video').currentTime > 0.3);
  await video.evaluate(element => element.pause());
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(300);
  await video.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  assert.equal(await isPlaying(video), false);
  await close();
});

test('nothing moves by itself for people who prefer less motion', async () => {
  const { page, close } = await open('/', { reducedMotion: 'reduce' });
  await firstVideo(page).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  assert.equal(await isPlaying(firstVideo(page)), false);
  await close();
});

test('the small things share one screen, and the pointer and the keyboard choose what it shows', async () => {
  const { page, errors, close } = await open('/', { viewport: { width: 1440, height: 900 } });
  const items = page.locator('.small li:has(.screen)');
  await page.waitForSelector('.small[data-staged]');
  for (const [i, choose] of [[1, item => item.locator('h3').hover()], [2, item => item.locator('a').first().focus()]]) {
    await items.nth(i).scrollIntoViewIfNeeded();
    await choose(items.nth(i));
    await page.waitForFunction(i => {
      const all = [...document.querySelectorAll('.small li:has(.screen)')];
      // An item can have only a still picture. Then nothing plays.
      return all.every((item, n) => item.hasAttribute('data-active') === (n === i) && (item.querySelector('video')?.paused ?? true) === (n !== i || !item.querySelector('video')));
    }, i).catch(async () => assert.fail(`item ${i} does not play alone: ${await page.evaluate(() => JSON.stringify({
      scrollY, night: document.querySelector('.night').className,
      items: [...document.querySelectorAll('.small li:has(.screen)')].map(item => ({ name: item.querySelector('h3').textContent, active: item.hasAttribute('data-active'), paused: item.querySelector('video')?.paused, top: Math.round(item.getBoundingClientRect().top) })),
      others: [...document.querySelectorAll('video')].filter(video => !video.paused).map(video => video.getAttribute('aria-label')),
    }))}`));
  }
  assert.deepEqual(errors, []);
  await close();
});

// All steps of one move happen in one go, before the browser has reported anything about them.
const inOneGo = (page, moves) => page.evaluate(moves => {
  const all = [...document.querySelectorAll('.small li:has(.screen)')];
  for (const [what, i] of moves) {
    if (what === 'scroll') all[i].scrollIntoView({ block: 'center', behavior: 'instant' });
    else all[i].querySelector('h3').dispatchEvent(new PointerEvent('pointermove', { bubbles: true, screenX: 100 + i, screenY: 100 + 200 * i }));
  }
}, moves);
const shownThing = page => page.evaluate(() => [...document.querySelectorAll('.small li:has(.screen)')].findIndex(item => item.hasAttribute('data-active')));

test('among the small things the last action counts, not the last report of the browser', async () => {
  const { page, close } = await open('/', { viewport: { width: 1440, height: 900 } });
  await page.waitForSelector('.small[data-staged]');
  await inOneGo(page, [['scroll', 2], ['point', 1]]);
  await page.waitForTimeout(400);
  assert.equal(await shownThing(page), 1, 'the scrolling before has taken it away from the pointer');
  await inOneGo(page, [['scroll', 3]]);
  await page.waitForTimeout(400);
  assert.equal(await shownThing(page), 3, 'scrolling chooses nothing any more');
  await close();
});

test('on the way from a small thing to its screen the one before does not come back', async () => {
  const { page, close } = await open('/', { viewport: { width: 1440, height: 900 } });
  await page.waitForSelector('.small[data-staged]');
  await inOneGo(page, [['scroll', 2]]);
  await page.waitForTimeout(600);
  const texts = page.locator('.small li:has(.screen) h3');
  await texts.nth(1).hover();
  await page.waitForTimeout(600); // its screen is open now
  const { x, y, height } = await texts.nth(2).boundingBox();
  await page.mouse.move(x + 20, y + height / 2);
  await page.mouse.move(1000, y + height / 2);
  await page.waitForTimeout(600);
  assert.equal(await shownThing(page), 2);
  await close();
});

test('going up and down the small things quickly stops no recording for good', async () => {
  const { page, close } = await open('/', { viewport: { width: 1440, height: 900 } });
  await page.waitForSelector('.small[data-staged]');
  await inOneGo(page, [['scroll', 0]]);
  await page.waitForTimeout(400);
  await inOneGo(page, [['point', 1], ['point', 2], ['point', 1], ['point', 2]]);
  await page.waitForTimeout(400);
  await inOneGo(page, [['point', 1]]);
  const second = page.locator('main .small li:has(.screen)').nth(1).locator('video');
  await second.evaluate(video => new Promise(done => video.addEventListener('timeupdate', () => video.currentTime > 0.1 && !video.paused && done())));
  await page.waitForTimeout(600); // and it stays so
  assert.ok(!await second.evaluate(video => video.paused));
  await close();
});

// With motion the last scene covers the map before its text appears (see the test about the message on the last screen). Without, it follows below the map.
for (const reducedMotion of ['no-preference', 'reduce']) test(`the road on the map runs beside the text, never through it (motion: ${reducedMotion})`, async () => {
  const { page, close } = await open('/', { viewport: { width: 1440, height: 900 }, reducedMotion });
  const wrong = [];
  for (const width of [360, 390, 430, 768, 1000, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(300);
    const crossed = await page.evaluate(() => {
      const road = document.querySelector('.road path.lane');
      const home = document.querySelector('.map').getBoundingClientRect();
      const half = parseFloat(getComputedStyle(road).strokeWidth) / 2;
      const points = Array.from({ length: Math.ceil(road.getTotalLength() / 4) }, (_, i) => road.getPointAtLength(i * 4));
      const walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
      const found = new Set();
      while (walker.nextNode()) {
        const { currentNode: node } = walker;
        if (!node.data.trim() || !node.parentElement.closest('.map, .contact:not([data-scene=ride])') || !node.parentElement.checkVisibility()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const { left, right, top, bottom } of range.getClientRects()) {
          const crosses = ({ x, y }) => x + home.left > left - half && x + home.left < right + half && y + home.top > top && y + home.top < bottom;
          if (points.some(crosses)) found.add(node.data.trim().slice(0, 40));
        }
      }
      return [...found];
    });
    if (crossed.length) wrong.push(`${width} px: ${crossed.join(' | ')}`);
  }
  assert.deepEqual(wrong, []);
  await close();
});

test('without JavaScript everything is readable and the videos have controls', async () => {
  const { page, close } = await open('/', { javaScriptEnabled: false });
  assert.ok(await page.getByRole('heading', { level: 1 }).isVisible());
  assert.ok(await page.locator('.caption li').first().evaluate(element => getComputedStyle(element).opacity === '1'));
  assert.ok(await firstVideo(page).isVisible());
  assert.notEqual(await firstVideo(page).getAttribute('controls'), null);
  assert.match(await page.locator('.cues a').first().getAttribute('href'), /\.mp4#t=0$/);
  const pictures = await page.locator('.recording video').evaluateAll(videos => videos.map(video => video.poster || getComputedStyle(video).backgroundImage));
  assert.ok(pictures.every(picture => picture.includes('.webp')), pictures.join(', '));
  await close();
});

test('the keyboard reaches the content, and the focus can be seen', async () => {
  const { page, close } = await open('/');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'skip');
  assert.ok(await page.locator('.skip').evaluate(element => element.getBoundingClientRect().top >= 0));
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'solid');
  await close();
});
