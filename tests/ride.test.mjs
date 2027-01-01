// The ride on the home page, used like a visitor. A way and its stop are two windows long, see site/way.js.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';

const port = 5372;
let browser;
let server;

before(async () => {
  server = spawn(process.execPath, [path.resolve(import.meta.dirname, '..', 'scripts', 'serve.mjs'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(resolve => server.stdout.once('data', resolve));
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });
});
after(async () => {
  await browser?.close();
  server?.kill();
});

async function open(width = 1280, height = 800, prepare = () => {}) {
  const context = await browser.newContext({ viewport: { width, height } });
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
// The right picture may still be on its way after a jump.
const pictureIsThere = (page, stop) => page.waitForFunction(async stop => {
  const manifest = await (await fetch('/ride/manifest.json')).json();
  return Number(document.querySelector('.ride-stage').dataset.drawn) === manifest.stops[innerWidth < innerHeight ? 'tall' : 'wide'][stop];
}, stop);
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

test('near a project the camera goes on alone, and a little more scrolling lets it go again', async () => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const { page, errors, close } = await open(width, height);
    const scroll = windows => page.evaluate(windows => scrollTo({ top: windows * document.querySelector('.ride-stage').clientHeight, behavior: 'instant' }), windows);
    await scroll(0.5);
    await pictureIsThere(page, 0);
    await playsAt(page, 0);
    const atStop = await page.evaluate(async () => (await (await fetch('/ride/manifest.json')).json()).stops[innerWidth < innerHeight ? 'tall' : 'wide'][0]);
    for (const place of [0.9, 1.5, 1.95]) { // the stop holds the camera, wherever the visitor is in it
      await scroll(place);
      await page.waitForTimeout(400);
      await pictureIsThere(page, 0); // had the camera left, it would not come back by itself
    }
    await scroll(2.12);
    await page.waitForFunction(stop => Number(document.querySelector('.ride-stage').dataset.drawn) > stop + 5, atStop);
    assert.deepEqual(await playing(page), []);
    await scroll(1.95); // and back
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

test('the message on the last screen goes to the mail program of the visitor, and the address can be copied', async () => {
  const { page, errors, close } = await open(1440, 900);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const client = await page.context().newCDPSession(page);
  const opened = [];
  client.on('Page.frameRequestedNavigation', ({ url }) => opened.push(url));
  await client.send('Page.enable');
  await page.evaluate(() => document.querySelector('#contact').scrollIntoView({ behavior: 'instant' }));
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
  assert.deepEqual(opened, [], 'it must not open before the click');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.waitForTimeout(300);
  assert.equal(opened.length, 1);
  const mail = new URL(opened[0]);
  assert.equal(mail.protocol + mail.pathname, 'mailto:krrish4173@gmail.com');
  assert.equal(mail.searchParams.get('body'), await field.inputValue());
  await page.getByRole('button', { name: 'Copy' }).click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'krrish4173@gmail.com');
  assert.deepEqual(errors, []);
  await close();
});

test('the keyboard of a phone never covers the last screen', async () => {
  const { page, close } = await open(390, 844, () => {
    const view = Object.assign(new EventTarget(), { offsetTop: 0, height: 844, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: view });
  });
  await page.evaluate(() => document.querySelector('#contact').scrollIntoView({ behavior: 'instant' }));
  await page.getByRole('textbox', { name: 'Your message' }).click();
  for (const height of [500, 340, 250]) {
    await page.evaluate(height => { visualViewport.height = height; visualViewport.dispatchEvent(new Event('resize')); }, height);
    await page.waitForTimeout(400);
    const { top, bottom } = await page.evaluate(() => ({ top: document.querySelector('.contact textarea').getBoundingClientRect().top, bottom: document.querySelector('.contact form button').getBoundingClientRect().bottom }));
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

test('the lamp follows the pointer, and lamp and name are gone at the first stop', async () => {
  const { page, errors, close } = await open(1440, 900);
  await page.waitForSelector('.intro[data-drawn]', { state: 'attached' });
  assert.ok(await page.getByRole('heading', { level: 1, name: 'Krrish Ranjan' }).isVisible());
  // How bright the ground is at a place that is a share of the window away from the left and the top.
  const light = (x, y) => page.evaluate(([x, y]) => {
    const canvas = document.querySelector('.ride-stage canvas');
    const { data } = canvas.getContext('2d').getImageData(canvas.width * x, canvas.height * y, 60, 40);
    return data.reduce((sum, value) => sum + value, 0) / data.length;
  }, [x, y]);
  await page.mouse.move(1300, 600);
  await page.waitForTimeout(1500);
  const away = await light(0.45, 0.65);
  await page.mouse.move(670, 600);
  await page.waitForTimeout(1500);
  assert.ok(await light(0.45, 0.65) > away * 1.1, 'the lamp does not light the ground');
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
  assert.ok(await page.evaluate(() => document.activeElement.closest('#bds-vault') !== null));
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

test('little is loaded before the first scroll', async () => {
  for (const [width, height, limit] of [[1280, 800, 1500], [360, 740, 1000]]) {
    const { page, close } = await open(width, height);
    await page.waitForLoadState('networkidle');
    const { all, videos, names } = await page.evaluate(() => {
      // Two seconds after the first pictures the page loads more of the film. A slow computer is still not ready then.
      const everything = performance.getEntriesByType('resource');
      const begin = everything.find(({ name }) => name.endsWith('-00.film')).responseEnd;
      const files = everything.filter(({ startTime }) => startTime < begin + 1900);
      return {
        all: files.reduce((sum, file) => sum + file.encodedBodySize, 0) / 1024,
        videos: files.filter(({ name }) => /\.(mp4|webm)$/.test(name)).length,
        names: files.map(({ name, startTime }) => `${name.split('/').slice(3).join('/')} at ${Math.round(startTime)}`).join(', '),
      };
    });
    assert.ok(all <= limit, `${Math.round(all)} kB at ${width} px: ${names}`);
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

test('nobody who saves data or has a slow connection gets a video without asking', async () => {
  for (const value of [{ effectiveType: '3g' }, { effectiveType: '4g', saveData: true }]) {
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
