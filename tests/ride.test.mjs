// The ride on the home page, used like a visitor. A way and its stop are two windows long, see site/way.js.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { chromium } from 'playwright-core';

const port = 5372;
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

async function open(width = 1280, height = 800, prepare = () => {}, dots = 1) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dots });
  await keepMailInside(context);
  await context.addInitScript(prepare);
  // On a busy computer the browser takes even localhost for a slow connection, and then the page stays plain.
  await context.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: undefined }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => message.type() === 'error' && errors.push(message.text()));
  await page.goto(`http://localhost:${port}/`);
  await rideIsThere(page);
  return { page, errors, close: () => context.close() };
}
const stopsOf = page => page.evaluate(async () => (await (await fetch('/ride/manifest.json')).json()).stops[innerWidth < innerHeight ? 'tall' : 'wide']);
// The right picture may still be on its way after a jump.
// Nothing asynchronous in a condition: waitForFunction takes the promise for a yes and doesn't wait.
const pictureIsThere = async (page, stop) => {
  const number = (await stopsOf(page))[stop];
  await page.waitForFunction(number => Number(document.querySelector('.ride-stage').dataset.drawn) === number, number);
};
const rideIsThere = page => page.waitForSelector('.ride-stage');
const rideTo = (page, stop) => page.evaluate(stop => {
  scrollTo({ top: (stop * 2 + 1.4) * document.querySelector('.ride-stage').clientHeight, behavior: 'instant' });
}, stop);
const playing = page => page.evaluate(() => [...document.querySelectorAll('.ride-stage video')].map((video, i) => (video.paused ? -1 : i)).filter(i => i >= 0));
// A project without a recording shows a still picture, there is nothing to wait for.
const playsAt = (page, stop) => page.waitForFunction(stop => {
  const video = document.querySelectorAll('.ride-stage video')[stop];
  return !video.querySelector('source') || (video.currentTime > 0.3 && !video.paused);
}, stop);

test('only the recording of the present stop plays, and only its text can be seen', async () => {
  const { page, errors, close } = await open();
  assert.deepEqual(await playing(page), []);
  for (const stop of [0, 1, 3]) {
    await rideTo(page, stop);
    await playsAt(page, stop);
    const recorded = await page.locator('.ride-stage video').nth(stop).locator('source').count() > 0;
    assert.deepEqual(await playing(page), recorded ? [stop] : []);
    assert.equal(await page.locator('.ride-bar button').isVisible(), recorded);
    // The others are not quite at zero, see ride.js.
    const seen = () => page.evaluate(() => [...document.querySelectorAll('.ride .panel')].map(panel => Math.round(Number(getComputedStyle(panel).opacity) * 10) / 10));
    assert.deepEqual(await seen(), [0, 1, 2, 3].map(i => (i === stop ? 1 : 0)));
  }
  await page.evaluate(() => document.querySelector('#about').scrollIntoView({ behavior: 'instant' }));
  await page.waitForFunction(() => [...document.querySelectorAll('.ride-stage video')].every(video => video.paused));
  assert.deepEqual(errors, []);
  await close();
});

test('nearly half of a way moves only with the visitor, then the camera goes on alone, also on the way back', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const { page, errors, close } = await open(width, height);
    const scroll = windows => page.evaluate(windows => scrollTo({ top: windows * document.querySelector('.ride-stage').clientHeight, behavior: 'instant' }), windows);
    await scroll(0.65);
    await pictureIsThere(page, 0);
    await playsAt(page, 0);
    const [stop, next] = await stopsOf(page);
    // Two shares of the way from the first stop to the second. The camera has to come to rest between them.
    const restsBetween = async (low, high) => {
      const range = { low: stop + (next - stop) * low, high: stop + (next - stop) * high };
      const isBetween = ({ low, high }) => {
        const drawn = Number(document.querySelector('.ride-stage').dataset.drawn);
        return drawn >= low && drawn <= high;
      };
      await page.waitForFunction(isBetween, range);
      await page.waitForTimeout(900);
      assert.ok(await page.evaluate(isBetween, range), `${width} px: the camera went on alone`);
    };
    for (const place of [0.9, 1.5, 1.95]) { // the stop holds the camera, wherever the visitor is in it
      await scroll(place);
      await page.waitForTimeout(400);
      await pictureIsThere(page, 0); // had the camera left, it would not come back by itself
    }
    await scroll(2.3);
    await restsBetween(0.1, 0.3);
    assert.deepEqual(await playing(page), []);
    await scroll(2.65);
    await pictureIsThere(page, 1);
    await scroll(2.4); // and back
    await restsBetween(0.7, 0.95);
    await scroll(1.95);
    await pictureIsThere(page, 0);
    await playsAt(page, 0);
    assert.deepEqual(errors, []);
    await close();
  }
});

test('a browser that cannot decode the film gets single pictures', async () => {
  const { page, errors, close } = await open(1280, 800, () => { delete window.VideoDecoder; });
  const files = [];
  page.on('request', request => files.push(request.url()));
  await rideTo(page, 1);
  await pictureIsThere(page, 1);
  await playsAt(page, 1);
  await rideTo(page, 0);
  await pictureIsThere(page, 0);
  assert.ok(!files.some(file => file.endsWith('.film')));
  assert.deepEqual(errors, []);
  await close();
});

test('a link to a place on the page is a quick ride there, and the visitor can stop it', async () => {
  const { page, errors, close } = await open(1440, 900);
  await page.evaluate(() => {
    window.places = [];
    window.played = [];
    addEventListener('scroll', () => window.places.push(scrollY));
    for (const video of document.querySelectorAll('video')) video.addEventListener('play', () => window.played.push(scrollY));
    document.addEventListener('arrive', () => { window.arrived = scrollY; });
  });
  await page.getByRole('link', { name: 'About', exact: true }).click();
  await page.waitForFunction(() => window.arrived);
  const { places, played, arrived, about } = await page.evaluate(() => ({ places: window.places, played: window.played, arrived: window.arrived, about: document.querySelector('#about').getBoundingClientRect().top }));
  assert.ok(new Set(places).size > 8, `${places.length} places on the way`);
  assert.ok(played.every(place => Math.abs(place - arrived) < 900), 'a recording started on the way');
  assert.ok(about > -40 && about < 450, `"About" stands at ${about} px`);
  assert.equal(await page.evaluate(() => location.hash), '#about');

  // The visitor turns the wheel as soon as the second window has gone by.
  await page.evaluate(() => {
    scrollTo({ top: 0, behavior: 'instant' });
    window.arrived = 0;
    const turn = () => {
      if (scrollY < 2 * innerHeight) return;
      removeEventListener('scroll', turn);
      document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 1 }));
    };
    setTimeout(() => addEventListener('scroll', turn), 100);
  });
  await page.waitForTimeout(200);
  await page.getByRole('link', { name: 'Contact', exact: true }).click();
  await page.waitForFunction(() => window.arrived);
  const stopped = await page.evaluate(() => scrollY);
  await page.waitForTimeout(700);
  assert.ok(Math.abs(await page.evaluate(() => scrollY) - stopped) < 10, 'it went on by itself');
  assert.ok(stopped < await page.evaluate(() => document.documentElement.scrollHeight - innerHeight - 900));
  assert.deepEqual(errors, []);
  await close();
});

test('a click on a screen that is still far away is the way there, also with a finger', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const { page, errors, close } = await open(width, height);
    await page.waitForSelector('.far:not([hidden])');
    const area = await page.locator('.far').first().boundingBox();
    const screen = await page.locator('.ride-stage video').first().boundingBox();
    const middle = ({ x, y, width, height }) => [x + width / 2, y + height / 2];
    assert.ok(area.width >= 44 && area.height >= 44, `${Math.round(area.width)} x ${Math.round(area.height)} px`);
    for (const i of [0, 1]) assert.ok(Math.abs(middle(area)[i] - middle(screen)[i]) < 3, 'the area does not lie on the screen');
    await page.mouse.click(...middle(area));
    await pictureIsThere(page, 0);
    await playsAt(page, 0);
    assert.ok(await page.locator('.far').first().isHidden(), 'the camera is there already');
    assert.deepEqual(errors, []);
    await close();
  }
});

test('the wind and the pointer move the grass, and the post stands still', async t => {
  // Only with a graphics card, see breeze.js. The browser of the other tests has none.
  const quick = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', args: process.platform === 'win32' ? ['--use-angle=d3d11', '--ignore-gpu-blocklist'] : [] });
  try {
    const page = await quick.newPage({ viewport: { width: 1920, height: 935 } });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: undefined });
      const real = WebGL2RenderingContext.prototype.texSubImage2D;
      WebGL2RenderingContext.prototype.texSubImage2D = function (...all) {
        window.bent = all.at(-1).reduce((most, value) => Math.max(most, Math.abs(value)), 0);
        return real.apply(this, all);
      };
    });
    await page.goto(`http://localhost:${port}/`);
    await rideIsThere(page);
    if (!await page.locator('.breeze').count()) return t.skip('this computer has no graphics card');
    await page.waitForSelector('.breeze[data-on]');
    await page.mouse.move(1500, 300); // away from the grass, and the lamp comes to rest
    await page.waitForTimeout(2500);
    const look = (x, y, width, height) => page.screenshot({ clip: { x, y, width, height } });
    const seen = async () => [await look(500, 650, 400, 200), await look(1092, 530, 10, 120)];
    const change = (a, b) => page.evaluate(async pictures => {
      const [a, b] = await Promise.all(pictures.map(async picture => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
        const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
      }));
      return a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
    }, [a.toString('base64'), b.toString('base64')]);
    const [grass, post] = await seen();
    await page.waitForTimeout(900);
    const [grassLater, postLater] = await seen();
    const [moved, stood] = [await change(grass, grassLater), await change(post, postLater)];
    assert.ok(moved > 1 && stood < 0.5, `grass ${moved.toFixed(2)}, post ${stood.toFixed(2)}`);

    await page.mouse.move(600, 750);
    await page.mouse.move(800, 750, { steps: 12 });
    await page.waitForFunction(() => window.bent > 0.2);
    const { stops, sets } = await page.evaluate(async () => (await fetch('/ride/manifest.json')).json());
    for (const stop of [0, 1, 2, 3]) {
      await rideTo(page, stop); // on the way nothing moves but the camera
      await page.waitForFunction(() => !document.querySelector('.ride-stage .breeze').hasAttribute('data-on'));
      await pictureIsThere(page, stop);
      if (sets.wide.bends.includes(stops.wide[stop])) await page.waitForSelector('.ride-stage .breeze[data-on]'); // without any help from the pointer
    }
  } finally {
    await quick.close();
  }
});

test('the message on the last screen goes to the mail program of the visitor, and the address can be copied', async () => {
  const { page, errors, close } = await open(1440, 900);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const opened = () => page.evaluate(() => window.sent);
  await page.evaluate(() => document.querySelector('#contact').scrollIntoView({ behavior: 'instant' }));
  await page.waitForSelector('.contact [data-lit]');
  assert.ok(await page.evaluate(() => {
    const picture = document.querySelector('.contact canvas');
    const { left, top, right, bottom } = picture.getBoundingClientRect();
    return getComputedStyle(picture).opacity === '1' && left <= 0 && top <= 0 && right >= document.documentElement.clientWidth && bottom >= innerHeight;
  }), 'the scene covers the map when its text appears');
  const field = page.getByRole('textbox', { name: 'Your message' });
  await field.click();
  for (const text of ['Hello Krrish', 'We look for a backend engineer & would like to talk. '.repeat(5)]) {
    await field.fill('');
    await page.keyboard.insertText(text);
    const fits = await field.evaluate(element => element.scrollHeight <= element.clientHeight + 2);
    assert.ok(fits, `${text.length} letters are cut off`);
  }
  assert.equal((await field.inputValue()).length, 200);
  assert.match(await page.getByRole('status').textContent(), /full/);
  assert.deepEqual(await opened(), [], 'it must not open before the click');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.waitForTimeout(300);
  assert.equal((await opened()).length, 1);
  const mail = new URL((await opened())[0]);
  assert.equal(mail.protocol + mail.pathname, 'mailto:krrish4173@gmail.com');
  assert.equal(mail.searchParams.get('body'), await field.inputValue());
  await page.getByRole('button', { name: 'Copy' }).click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'krrish4173@gmail.com');
  assert.deepEqual(errors, []);
  await close();
});

// "About" grows while the visitor dives through it. If that made the page wider, a phone would zoom out and show an empty strip.
// Scrolls to the end with the wheel, as fast as a hand can, and notes each picture of the browser on the way.
async function rushDown(width, height) {
  const { page, close } = await open(width, height);
  await rideIsThere(page);
  await page.waitForFunction(() => document.querySelector('.ride-stage').dataset.drawn);
  await page.evaluate(() => {
    window.seen = [];
    const opacity = element => Number(getComputedStyle(element).opacity);
    const [scene, about] = ['.contact > div', '.about'].map(part => document.querySelector(part));
    requestAnimationFrame(function look(now) {
      window.seen.push({
        now,
        there: scrollY + innerHeight > document.documentElement.scrollHeight - 3,
        about: opacity(about),
        scene: opacity(scene.querySelector('canvas')),
        picture: Number(scene.dataset.drawn ?? -1),
        lit: scene.hasAttribute('data-lit'),
      });
      requestAnimationFrame(look);
    });
  });
  await page.mouse.move(width / 2, height / 2);
  for (let i = 0; i < 400 && !(await page.evaluate(() => window.seen.at(-1)?.there)); i++) {
    await page.mouse.wheel(0, 160);
    await page.waitForTimeout(20);
  }
  await page.waitForSelector('.contact [data-lit]');
  const seen = await page.evaluate(() => window.seen);
  return { page, close, seen };
}

// Behind the heading "More projects" the lower edge of the ride comes into the window, and nobody may see a line there, whatever picture
// stands behind it. So the picture is hidden here, and the bare colour of the night is left, which is the worst case. The map is hidden,
// too, because its hills lie over both sides of the edge. A small mark says where the edge is.
test('no line shows where the ride ends, scrolling slowly, normally and fast, down and up', async () => {
  for (const [width, height] of [[1920, 935], [390, 844]]) {
    const { page, errors, close } = await open(width, height);
    const color = await page.evaluate(() => {
      const mark = Object.assign(document.createElement('i'), { style: 'position: absolute; z-index: 99; bottom: 0; left: 0; width: 8px; height: 8px; background: #f0f' });
      document.querySelector('.ride').append(mark);
      document.head.append(Object.assign(document.createElement('style'), { textContent: '.ride-stage > *, .map, .map * { visibility: hidden !important; }' }));
      return getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
    });
    const session = await page.context().newCDPSession(page);
    const frames = [];
    session.on('Page.screencastFrame', ({ data, sessionId }) => {
      frames.push(data);
      session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    const eye = await page.context().newPage(); // reads the pictures, so that it doesn't keep the page from scrolling
    await page.bringToFront();
    const edge = () => page.evaluate(() => document.querySelector('.ride').getBoundingClientRect().bottom / innerHeight);
    await page.mouse.move(width / 2, height / 2);
    for (const [step, from] of [[24, 1.1], [80, 1.3], [160, 1.6]]) {
      await page.evaluate(from => scrollBy({ top: document.querySelector('.ride').getBoundingClientRect().bottom - from * innerHeight, behavior: 'instant' }), from);
      for (const way of [1, -1]) {
        frames.length = 0;
        await session.send('Page.startScreencast', { format: 'png' });
        for (let i = 0; i < 400 && (way > 0 ? await edge() > -0.1 : await edge() < 1.1); i++) {
          await page.mouse.wheel(0, step * way);
          await page.waitForTimeout(20);
        }
        await session.send('Page.stopScreencast');
        const rows = await eye.evaluate(async ({ frames, color }) => {
          const rows = [];
          for (const frame of frames) {
            const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${frame}`)).blob());
            const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true });
            context.drawImage(bitmap, 0, 0);
            const marks = context.getImageData(3, 0, 1, bitmap.height).data;
            let lowest = -1;
            for (let y = 0; y < bitmap.height; y++) if (marks[y * 4] > 200 && marks[y * 4 + 1] < 60 && marks[y * 4 + 2] > 200) lowest = y;
            if (lowest < 0) continue;
            const row = context.getImageData(12, lowest, bitmap.width - 12, 1).data;
            rows.push({ at: lowest, apart: row.reduce((most, value, i) => (i % 4 === 3 ? most : Math.max(most, Math.abs(value - color[i % 4]))), 0) });
          }
          return rows;
        }, { frames, color });
        const name = `${step} px ${way > 0 ? 'down' : 'up'} at ${width} px`;
        assert.ok(rows.length, `the edge was never in a picture, ${name}`);
        const worst = rows.reduce((a, b) => (b.apart > a.apart ? b : a));
        assert.ok(worst.apart <= 2, `a line at ${worst.at} px, ${worst.apart} of 255 levels, in ${rows.length} pictures, ${name}`);
      }
    }
    assert.deepEqual(errors, []);
    await close();
  }
});

test('the screens of the map have their still pictures before the visitor gets there', async () => {
  const { page, errors, close } = await open();
  const there = () => page.evaluate(() => [...document.querySelectorAll('.map .screen img')].filter(picture => picture.naturalWidth).length);
  await rideTo(page, 3);
  await pictureIsThere(page, 3);
  assert.equal(await there(), 0, 'nothing is loaded too early');
  await page.evaluate(() => scrollBy({ top: innerHeight, behavior: 'instant' }));
  await page.waitForFunction(() => [...document.querySelectorAll('.map .screen img')].every(picture => picture.naturalWidth));
  assert.ok(await there() > 10);
  assert.deepEqual(errors, []);
  await close();
});

test('whoever comes back to the top sees the name again, and a turn of the wheel before it, too', async () => {
  for (const [width, height] of [[1920, 935], [390, 844]]) {
    const { page, errors, close } = await open(width, height);
    await page.waitForSelector('.intro[data-drawn]');
    await page.waitForFunction(() => document.querySelector('.ride-stage').dataset.drawn === '0');
    const eye = await page.context().newPage(); // reads the pictures
    await page.bringToFront();
    const box = await page.locator('.intro h1').boundingBox();
    // The name is drawn on a canvas, so only the bright points in its place say whether it can be seen.
    const letters = async () => {
      const picture = (await page.screenshot({ clip: box })).toString('base64');
      return eye.evaluate(async picture => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
        const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
        context.drawImage(bitmap, 0, 0);
        const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
        let bright = 0;
        for (let i = 0; i < data.length; i += 4) if (Math.min(data[i], data[i + 1], data[i + 2]) > 100) bright++;
        return bright;
      }, picture);
    };
    const first = await letters();
    assert.ok(first > 2000, `${first} bright points at the beginning`);

    for (const [place, top] of [['the first project', 1.4 * height], ['the third project', 5.4 * height], ['the map', 9.5 * height]]) {
      for (const [left, share] of [[100, 0.6], [0, 0.9]]) {
        await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), top);
        await page.waitForTimeout(1500);
        const time = await page.evaluate(left => new Promise(done => {
          const begin = performance.now();
          scrollTo({ top: left, behavior: 'instant' });
          requestAnimationFrame(function look() {
            const time = performance.now() - begin;
            if (Number(document.querySelector('.ride-stage').dataset.drawn) < 14 || time > 6000) done(time); else requestAnimationFrame(look);
          });
        }), left);
        const name = `from ${place} to ${left} px at ${width} px`;
        // About 0.5 seconds on a normal computer, the servers of GitHub are slower.
        assert.ok(time < 1800, `${Math.round(time)} ms until the opening is there, ${name}`);
        await page.waitForTimeout(700);
        const seen = await letters();
        assert.ok(seen > first * share, `${seen} of ${first} bright points, ${name}`);
      }
    }
    assert.deepEqual(errors, []);
    await close();
  }
});

test('whoever arrives fast at the last screen sees no empty page and can write at once', async () => {
  // The first pictures of the scene are only mist, up to number 95 and 52.
  for (const [width, height, mist] of [[1920, 935, 95], [390, 844, 52]]) {
    const { page, close, seen } = await rushDown(width, height);
    const arrived = seen.filter(({ there }) => there);
    const empty = arrived.filter(({ about, scene, picture }) => Math.max(about * (1 - scene), picture > mist ? scene : 0) < 0.08).length;
    assert.equal(empty, 0, `${empty} of ${arrived.length} pictures of the browser are empty at ${width} px`);
    const wait = arrived.find(({ lit }) => lit).now - arrived[0].now;
    // About 0.9 seconds on a normal computer. The servers of GitHub are slower.
    assert.ok(wait < 2000, `${Math.round(wait)} ms until the screen is there at ${width} px`);
    await page.locator('.contact textarea').fill('Hello');
    await close();
  }
});

test('on the way to the last screen the page stays as wide as the phone', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await keepMailInside(context);
  await context.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: undefined }));
  const page = await context.newPage();
  await page.goto(`http://localhost:${port}/`);
  await rideIsThere(page);
  const widths = () => page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
  for (const left of [1.2, 0.6, 0.4, 0.2, 0]) {
    await page.evaluate(left => scrollTo({ top: document.documentElement.scrollHeight - innerHeight * (1 + left), behavior: 'instant' }), left);
    for (let n = 0; n < 4; n++) {
      await page.waitForTimeout(150);
      assert.deepEqual(await widths(), [390, 390], `${left} windows before the end`);
    }
  }
  await page.waitForSelector('.contact [data-lit]');
  assert.deepEqual(await widths(), [390, 390], 'at the end');
  await context.close();
});

test('the keyboard of a phone never covers the last screen', async () => {
  const { page, close } = await open(390, 844, () => {
    const view = Object.assign(new EventTarget(), { offsetTop: 0, height: 844, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: view });
  });
  await page.evaluate(() => document.querySelector('#contact').scrollIntoView({ behavior: 'instant' }));
  // Before the screen is lit nobody can hit the field, and Playwright would scroll up and down in search of it.
  await page.waitForSelector('.contact[data-scene=still], .contact [data-lit]');
  await page.getByRole('textbox', { name: 'Your message' }).click();
  // It comes up in steps, faster than the scene moves. The field was tapped while the camera was still arriving.
  for (const heights of [[700, 600, 500], [420, 340], [300, 250]]) {
    for (const height of heights) {
      await page.evaluate(height => { visualViewport.height = height; visualViewport.dispatchEvent(new Event('resize')); }, height);
      await page.waitForTimeout(60);
    }
    const height = heights.at(-1);
    const seen = () => page.evaluate(() => ({ top: document.querySelector('.contact textarea').getBoundingClientRect().top, bottom: document.querySelector('.contact form button').getBoundingClientRect().bottom }));
    await page.waitForFunction(() => document.querySelector('.contact[data-scene=still], .contact [data-lit]') && !document.querySelector('.contact > div').getAnimations().length);
    await page.waitForTimeout(700);
    const { top, bottom } = await seen();
    assert.ok(top >= 0 && bottom <= height, `${height} px are free, the screen reaches from ${Math.round(top)} to ${Math.round(bottom)}`);
  }
  await close();
});

test('the name can be read in the sky in every window, also the hook of the j', async () => {
  for (const [width, height] of [[360, 740], [390, 844], [768, 1024], [1100, 700], [1366, 650], [1440, 900], [1920, 1080]]) {
    const { page, errors, close } = await open(width, height);
    await page.waitForSelector('.intro[data-drawn]', { state: 'attached' });
    await page.waitForTimeout(500);
    // Hills, trees and wires hide parts of the letters. This draws each word again and counts how much of it is light on the page.
    const look = () => page.evaluate(() => {
      const canvas = document.querySelector('.ride-stage canvas');
      const sharp = canvas.width / canvas.clientWidth;
      const heading = document.querySelector('.intro h1');
      const { fontWeight, fontSize, fontFamily, letterSpacing } = getComputedStyle(heading);
      const layer = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d');
      const page = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      const share = (text, rect, onlyBelow) => {
        layer.setTransform(1, 0, 0, 1, 0, 0);
        layer.clearRect(0, 0, canvas.width, canvas.height);
        layer.setTransform(sharp, 0, 0, sharp, 0, 0);
        layer.font = `${fontWeight} ${fontSize} ${fontFamily}`;
        layer.letterSpacing = letterSpacing;
        const size = layer.measureText(text);
        const line = rect.top + (rect.height - size.fontBoundingBoxAscent - size.fontBoundingBoxDescent) / 2 + size.fontBoundingBoxAscent;
        layer.fillText(text, rect.left, line);
        const { data } = layer.getImageData(0, 0, canvas.width, canvas.height);
        let all = 0;
        let light = 0;
        for (let i = onlyBelow ? Math.ceil(line * sharp + 2) * canvas.width * 4 : 0; i < data.length; i += 4) {
          if (data[i + 3] < 250) continue;
          all++;
          if (page[i] + page[i + 1] + page[i + 2] > 390) light++;
        }
        return light / all;
      };
      const [first, last] = heading.querySelectorAll('span');
      const j = document.createRange();
      j.setStart(last.firstChild, 3);
      j.setEnd(last.firstChild, 4);
      return { first: share(first.textContent, first.getBoundingClientRect()), last: share(last.textContent, last.getBoundingClientRect()), hook: share('j', j.getBoundingClientRect(), true) };
    });
    let seen = await look();
    for (let i = 0; i < 20 && !seen.first; i++) { // a slow computer has not drawn anything yet
      await page.waitForTimeout(500);
      seen = await look();
    }
    const found = `${width} x ${height}: ${JSON.stringify(seen)}`;
    assert.ok(seen.first > 0.9 && seen.last > 0.9, found);
    assert.ok(seen.hook > 0.97, found);
    await page.evaluate(() => scrollTo(0, 60)); // now the other masks are loaded, none may be missing
    await page.waitForTimeout(800);
    assert.deepEqual(errors, []);
    await close();
  }
});

// What the visitor sees, no matter which canvas it comes from.
async function lightAt(page, x, y) {
  const { width, height } = page.viewportSize();
  const picture = (await page.screenshot({ clip: { x: width * x, y: height * y, width: 60, height: 40 } })).toString('base64');
  return page.evaluate(async picture => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    return data.reduce((sum, value) => sum + value, 0) / data.length;
  }, picture);
}

test('the lamp follows the pointer, and lamp and name are gone at the first stop', async () => {
  const { page, errors, close } = await open(1440, 900);
  await page.waitForSelector('.intro[data-drawn]', { state: 'attached' });
  assert.ok(await page.getByRole('heading', { level: 1, name: 'Krrish Ranjan' }).isVisible());
  await page.mouse.move(1300, 600);
  await page.waitForTimeout(1500);
  const away = await lightAt(page, 0.45, 0.65);
  await page.mouse.move(670, 600);
  await page.waitForTimeout(1500);
  assert.ok(await lightAt(page, 0.45, 0.65) > away * 1.1, 'the lamp does not light the ground');
  await rideTo(page, 0);
  await playsAt(page, 0);
  assert.equal(await page.locator('.opening').evaluate(element => getComputedStyle(element).opacity), '0');
  assert.deepEqual(errors, []);
  await close();
});

test('screen, text and bar never cover each other', async () => {
  const { page, close } = await open();
  const wrong = [];
  for (const [width, height] of [[1100, 700], [1280, 800], [1366, 650], [1536, 730], [1920, 950], [2560, 1300], [360, 640], [360, 740], [390, 745], [412, 846], [768, 1024]]) {
    await page.setViewportSize({ width, height });
    await page.goto(`http://localhost:${port}/`);
    await rideIsThere(page);
    for (const stop of [0, 1, 2, 3]) {
      await rideTo(page, stop);
      await playsAt(page, stop);
      await pictureIsThere(page, stop);
      const found = await page.evaluate(stop => {
        const box = element => element.getBoundingClientRect();
        const screen = box(document.querySelectorAll('.ride-stage video')[stop]);
        const texts = [...document.querySelectorAll('.ride .project')[stop].querySelectorAll('h3, p, a')].filter(element => element.checkVisibility()).map(box);
        const bar = box(document.querySelector('.ride-bar a'));
        const last = Math.max(...texts.map(text => text.bottom));
        return [
          (screen.left < 0 || screen.top < 0 || screen.right > innerWidth || screen.bottom > bar.top) && 'the screen is cut off',
          texts.some(text => text.left < screen.right && text.top < screen.bottom) && 'text lies on the screen',
          (last > bar.top || texts.some(text => text.top < 0 || text.right > innerWidth)) && `the text needs ${Math.round(last - bar.top)} px more`,
        ].filter(Boolean);
      }, stop);
      if (found.length) wrong.push(`${width} x ${height}, stop ${stop + 1}: ${found.join(', ')}`);
    }
  }
  assert.deepEqual(wrong, []);
  await close();
});

test('the list of stops, the cue sheet and pause work with the keyboard', async () => {
  const { page, close } = await open(1600, 1000);
  await page.locator('.ride-bar a').nth(2).press('Enter');
  await playsAt(page, 2);
  assert.match(await page.locator('.ride-bar a[aria-current]').textContent(), /ChameleonShell/);

  await page.locator('#chameleonshell .cues a').nth(1).press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('#chameleonshell .cues a')[1].getAttribute('aria-current') === 'true');

  await page.getByRole('button', { name: 'Pause', exact: true }).press('Enter');
  await rideTo(page, 1);
  await playsAt(page, 1);
  await rideTo(page, 2);
  await page.waitForTimeout(400);
  assert.deepEqual(await playing(page), []);
  await page.getByRole('button', { name: 'Play', exact: true }).press('Enter');
  await playsAt(page, 2);

  // Tab goes on to a project that is not in view yet, and the ride follows.
  await page.locator('#chameleonshell .links a').last().focus();
  await page.keyboard.press('Tab');
  await playsAt(page, 3);
  assert.ok(await page.evaluate(() => document.activeElement.closest('#section-ranking') !== null));
  await close();
});

test('a video that reports its start late does not stop the one at the next stop', async () => {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: undefined });
    // As on a slow computer: the page hears half a second later that a video plays.
    const real = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      const late = type === 'play' && this instanceof HTMLVideoElement ? event => setTimeout(() => listener.call(this, event), 500) : listener;
      return real.call(this, type, late, options);
    };
  });
  const page = await context.newPage();
  await page.goto(`http://localhost:${port}/`);
  await rideIsThere(page);
  await rideTo(page, 2);
  await playsAt(page, 2);
  await page.waitForTimeout(700);
  await page.locator('.ride-bar button').press('Enter');
  await rideTo(page, 1);
  await playsAt(page, 1);
  await page.waitForTimeout(700);
  await rideTo(page, 2);
  await page.waitForTimeout(400);
  await page.locator('.ride-bar button').press('Enter');
  await rideTo(page, 3);
  await playsAt(page, 3);
  await page.waitForTimeout(700);
  assert.deepEqual(await playing(page), [3]);
  await context.close();
});

test('nothing jumps while the first view loads', async () => {
  for (const [width, height] of [[1440, 900], [1366, 650], [390, 844]]) {
    const { page, close } = await open(width, height, () => {
      window.jumps = [];
      new PerformanceObserver(list => {
        for (const { value, sources } of list.getEntries()) window.jumps.push(`${value.toFixed(3)} ${sources.map(({ node }) => node?.id || node?.className || node?.nodeName)}`);
      }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver(list => {
        const { element } = list.getEntries().at(-1);
        window.largest = element?.closest('.intro') ? 'first view' : element?.outerHTML.slice(0, 80) ?? 'something that is gone';
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new MutationObserver(() => { // the copy of the map, see rehearse.js
        if (document.querySelector('.rehearsal')) window.rehearsal = 'now';
        else if (window.rehearsal) window.rehearsal = 'over';
      }).observe(document, { childList: true, subtree: true });
    });
    if (width < 640) {
      await page.waitForTimeout(3000);
      assert.equal(await page.evaluate(() => window.rehearsal), undefined, 'a phone has no memory for a second map');
    } else await page.waitForFunction(() => window.rehearsal === 'over');
    await page.waitForTimeout(300);
    assert.deepEqual(await page.evaluate(() => window.jumps), [], `${width} x ${height}`);
    assert.equal(await page.evaluate(() => window.largest), 'first view', `the largest thing, ${width} x ${height}`);
    await close();
  }
});

test('little is loaded before the first scroll', async () => {
  for (const [width, height, limit, dots] of [[1280, 800, 1500, 1], [1920, 935, 1500, 2], [360, 740, 1000, 1]]) {
    const { page, close } = await open(width, height, undefined, dots);
    await page.waitForLoadState('networkidle');
    const { all, videos, names } = await page.evaluate(() => {
      // Two seconds after the first pictures the page loads more of the film. A slow computer is still not ready then.
      const everything = performance.getEntriesByType('resource');
      const begin = everything.find(({ name }) => name.endsWith('-00.film')).responseEnd;
      const files = everything.filter(({ startTime, transferSize }) => startTime < begin + 1900 && transferSize > 0); // zero: it came out of the cache
      return {
        all: files.reduce((sum, file) => sum + file.encodedBodySize, 0) / 1024,
        videos: files.filter(({ name }) => /\.(mp4|webm)$/.test(name)).length,
        names: files.map(({ name, startTime }) => `${name.split('/').slice(3).join('/')} at ${Math.round(startTime)}`).join(', '),
      };
    });
    assert.ok(all <= limit, `${Math.round(all)} kB at ${width} px and ${dots} dots per pixel: ${names}`);
    assert.equal(videos, 0);
    await close();
  }
});

test('a slow connection and little memory get one still picture for each project', async () => {
  for (const [name, value] of [['connection', { effectiveType: '3g' }], ['connection', { saveData: true }], ['deviceMemory', 2]]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.addInitScript(([name, value]) => Object.defineProperty(navigator, name, { value }), [name, value]);
    const page = await context.newPage();
    await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('.ride-stage').count(), 0, JSON.stringify(value));
    assert.equal(await page.locator('.still .scene video').count(), 4);
    assert.ok(await page.evaluate(() => performance.getEntriesByType('resource').filter(({ name }) => /\/ride\/(wide|tall)\//.test(name)).length) <= 4);
    await context.close();
  }
});

test('nobody who saves data or has a very slow connection gets a video without asking', async () => {
  for (const value of [{ effectiveType: '2g' }, { effectiveType: '4g', saveData: true }]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.addInitScript(value => Object.defineProperty(navigator, 'connection', { value }), value);
    const page = await context.newPage();
    const loaded = [];
    page.on('request', request => /\.(mp4|webm)$/.test(request.url()) && loaded.push(request.url()));
    await page.goto(`http://localhost:${port}/`, { waitUntil: 'load' });
    for (const project of await page.locator('.project, .recording, .screen').all()) {
      await project.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForTimeout(250);
    }
    assert.deepEqual(loaded, [], JSON.stringify(value));
    const button = page.locator('.still .project .play').first();
    await button.evaluate(element => element.closest('.project').scrollIntoView({ behavior: 'instant' }));
    await button.click();
    await page.waitForFunction(() => document.querySelector('.still video').currentTime > 0);
    await context.close();
  }
});

test('a covered window and a connection that was taken for slow at first still get the ride', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(() => {
    // One frame per second, as in a window that lies behind another one.
    const real = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => setTimeout(() => callback(performance.now()), 1000);
    window.uncover = () => { window.requestAnimationFrame = real; };
    const connection = Object.assign(new EventTarget(), { effectiveType: '3g' });
    Object.defineProperty(navigator, 'connection', { value: connection });
  });
  const page = await context.newPage();
  await page.goto(`http://localhost:${port}/`);
  await page.waitForSelector('.still');
  await page.evaluate(() => {
    navigator.connection.effectiveType = '4g';
    navigator.connection.dispatchEvent(new Event('change'));
  });
  await rideIsThere(page);
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.uncover());
  await rideTo(page, 1);
  await playsAt(page, 1);
  await pictureIsThere(page, 1);
  await context.close();
});

test('it turns into still pictures, the plain page and back when the window or the wish for less motion changes', async () => {
  const { page, errors, close } = await open();
  await rideTo(page, 1);
  await playsAt(page, 1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => !document.querySelector('.ride, .ride-stage, .ride-bar'));
  assert.equal(await page.locator('.still .scene video').count(), 4);
  const { top, bottom } = await page.locator('#provenance-protocol').evaluate(element => element.getBoundingClientRect().toJSON());
  assert.ok(top < 800 && bottom > 0, `the project that was in view is at ${Math.round(top)} px`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await rideIsThere(page);
  await page.setViewportSize({ width: 740, height: 360 });
  await page.waitForFunction(() => !document.querySelector('.ride, .still'));
  assert.equal(await page.locator('.project .recording > video').count(), 4);
  assert.equal(await page.locator('.project .recording > video[controls]').count(), await page.locator('.project .recording > video:has(source)').count());
  assert.deepEqual(errors, []);
  await close();
});
