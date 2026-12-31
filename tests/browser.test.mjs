// Uses dist/ like a visitor. Needs Microsoft Edge, or another browser with BROWSER_CHANNEL=chrome.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { after, before, test } from 'node:test';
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
after(async () => {
  await browser?.close();
  server?.kill();
});

async function open(address, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
  const page = await context.newPage();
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
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${address} at ${width} px`);
    }
  }
  assert.deepEqual(errors, []);
  await close();
});

test('text is at least 14 px in at most six sizes, and everything to tap is at least 44 px high', async () => {
  const sizes = new Set();
  const { page, close } = await open('/', { viewport: { width: 360, height: 800 } });
  for (const address of addresses) {
    await page.goto(site + address);
    const found = await page.evaluate(() => {
      const texts = [...document.querySelectorAll('body *')].filter(element => [...element.childNodes].some(node => node.nodeType === 3 && node.data.trim()));
      const targets = [...document.querySelectorAll('a, button, summary')].filter(element => !element.closest('p:not(.links)'));
      return {
        sizes: texts.map(element => parseFloat(getComputedStyle(element).fontSize)),
        small: targets.filter(element => { const { width, height } = element.getBoundingClientRect(); return height < 44 || width < 44; }).map(element => element.textContent.trim()),
      };
    });
    assert.deepEqual(found.small, [], address);
    for (const size of found.sizes) sizes.add(size);
  }
  assert.ok(Math.min(...sizes) >= 14 && sizes.size <= 6, [...sizes].join(', '));
  await close();
});

test('a recording plays when it is in view and loads nothing before', async () => {
  const { page, errors, close } = await open('/');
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

test('a line of the cue sheet jumps to its moment and is marked', async () => {
  const { page, close } = await open('/');
  const line = page.locator('.recording').first().locator('.cues a').nth(2);
  const at = Number(await line.getAttribute('data-at'));
  await line.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(at => document.querySelector('video').currentTime >= at, at);
  await page.waitForFunction(() => document.querySelectorAll('.recording .cues a')[2].getAttribute('aria-current') === 'true');
  await close();
});

test('pause stays pause when the visitor scrolls away and back', async () => {
  const { page, close } = await open('/');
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

test('without JavaScript everything is readable and the videos have controls', async () => {
  const { page, close } = await open('/', { javaScriptEnabled: false });
  assert.ok(await page.getByRole('heading', { level: 1 }).isVisible());
  assert.ok(await firstVideo(page).isVisible());
  assert.notEqual(await firstVideo(page).getAttribute('controls'), null);
  assert.match(await page.locator('.cues a').first().getAttribute('href'), /\.mp4#t=0$/);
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
