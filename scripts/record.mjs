// Records a live project: frames and cues go to .frames/<name>, encode.mjs makes the videos from them.
// node scripts/record.mjs <name> [--rehearse]   A rehearsal checks every step with short pauses and saves no video.
// Needs Microsoft Edge, or another browser with BROWSER_CHANNEL=chrome. The steps are in recordings/<name>.mjs.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { positionals: [name], values: { rehearse } } = parseArgs({
  allowPositionals: true,
  options: { rehearse: { type: 'boolean', default: false } },
});
if (!name) {
  console.error('usage: node scripts/record.mjs <name> [--rehearse]');
  process.exit(2);
}

const root = path.resolve(import.meta.dirname, '..');
const { default: recording } = await import(`../recordings/${name}.mjs`);
const { width, height } = recording.viewport ?? { width: 960, height: 600 };
const scale = 1280 / width;

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? 'msedge',
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
const settings = {
  viewport: { width, height },
  deviceScaleFactor: scale,
  locale: 'en-GB',
  serviceWorkers: 'block', // their requests would pass by the rule below
  ...recording.context,
};
const context = await browser.newContext(settings);
// Requests that would write to a live server never leave this computer. They get no answer, as if it were asleep.
const held = [];
const holdBack = target => recording.hold && target.route(recording.hold, route => { held.push(route.request().url()); });
await holdBack(context);
await context.addInitScript(drawPointer);
if (recording.init) await context.addInitScript(recording.init);
const page = await context.newPage();
page.setDefaultTimeout(20_000);
page.setDefaultNavigationTimeout(90_000); // for a slow connection
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(error.message));
page.on('console', message => message.type() === 'error' && pageErrors.push(message.text()));

const mouse = { x: width * 0.6, y: height * 0.55 };
const tools = {
  page,
  // A second person or a second wallet, not in the picture. Example: const friend = await other({ init: secondWallet });
  async other({ init, ...options } = {}) {
    const second = await browser.newContext({ ...settings, ...options });
    await holdBack(second);
    if (init) await second.addInitScript(init);
    return second.newPage();
  },
  wait: ms => page.waitForTimeout(rehearse ? ms / 5 : ms),
  async moveTo(x, y, ms = 650) {
    const from = { ...mouse };
    const started = performance.now();
    for (let t = 0; t < 1;) {
      t = Math.min(1, (performance.now() - started) / ms);
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      await page.mouse.move(from.x + (x - from.x) * eased, from.y + (y - from.y) * eased);
      await page.waitForTimeout(8);
    }
    Object.assign(mouse, { x, y });
  },
  async point(target, ms) {
    const box = await tools.find(target).boundingBox();
    if (!box) throw new Error(`not on the page: ${target}`);
    await tools.moveTo(box.x + box.width / 2, box.y + box.height / 2, ms);
  },
  async click(target, ms) {
    await tools.find(target).scrollIntoViewIfNeeded();
    await tools.point(target, ms);
    await page.waitForTimeout(150);
    await page.mouse.down();
    await page.waitForTimeout(70);
    await page.mouse.up();
  },
  async type(target, text, delay = 45) {
    await tools.click(target);
    await page.keyboard.type(text, { delay });
  },
  async scrollTo(top, ms = 1100) {
    await page.evaluate(async ({ top, ms }) => {
      const from = scrollY;
      const started = performance.now();
      for (let t = 0; t < 1;) {
        t = Math.min(1, (await new Promise(requestAnimationFrame) - started) / ms);
        const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        scrollTo({ top: from + (top - from) * Math.max(0, eased), behavior: 'instant' });
      }
    }, { top, ms });
  },
  find: target => (typeof target === 'string' ? page.locator(target).first() : target),
};

const frameFolder = path.join(root, '.frames', name);
const frames = [];
const cues = [];
try {
  await page.goto(recording.url, { waitUntil: 'load' });
  await recording.prepare?.(tools);
  await page.mouse.move(mouse.x, mouse.y);

  await rm(frameFolder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); // a virus scanner may hold a file
  await mkdir(frameFolder, { recursive: true });
  const writes = [];
  if (!rehearse) {
    await page.screencast.start({
      size: { width: Math.round(width * scale), height: Math.round(height * scale) },
      quality: 95,
      fps: 30,
      onFrame({ data, timestamp }) {
        const file = `${String(frames.length).padStart(5, '0')}.jpg`;
        frames.push({ file, timestamp });
        writes.push(writeFile(path.join(frameFolder, file), data));
      },
    });
  }
  const started = Date.now();
  for (const step of recording.steps) {
    cues.push({ at: +((Date.now() - started) / 1000).toFixed(1), text: step.cue });
    await step.run(tools);
  }
  const seconds = +((Date.now() - started) / 1000).toFixed(1);
  if (!rehearse) {
    await page.waitForTimeout(600); // the last frames are still on their way
    await page.screencast.stop();
  }
  await Promise.all(writes);
  if (rehearse) await page.screenshot({ path: path.join(frameFolder, 'last.png') });
  console.log(`${name}: ${seconds} s, ${frames.length} frames, ${cues.length} cues`);
  for (const url of held) console.log(`held back: ${url}`);
  for (const error of new Set(pageErrors)) console.log(`error on the page: ${error.slice(0, 200)}`);
  if (!rehearse) await save(started, seconds);
} catch (error) {
  await page.screenshot({ path: path.join(root, '.frames', `${name}-failed.png`) }).catch(() => {});
  console.error(`${name}: ${error.message}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}

async function save(started, seconds) {
  // Frames arrive only when something changes, so each one is shown until the next. On a busy page
  // some overtake others on the way here, and in the wrong order they would make the video longer than it was.
  frames.sort((a, b) => a.timestamp - b.timestamp);
  const end = started + seconds * 1000;
  const used = frames.filter((frame, i) => (frames[i + 1]?.timestamp ?? Infinity) > started && frame.timestamp < end);
  const lines = used.flatMap((frame, i) => {
    const shown = (used[i + 1]?.timestamp ?? end) - Math.max(frame.timestamp, started);
    return [`file '${frame.file}'`, `duration ${Math.max(0.001, shown / 1000).toFixed(4)}`];
  });
  await writeFile(path.join(frameFolder, 'frames.txt'), [...lines, `file '${used.at(-1).file}'`].join('\n'));
  const shown = lines.filter(line => line.startsWith('duration')).reduce((sum, line) => sum + Number(line.split(' ')[1]), 0);
  if (Math.abs(shown - seconds) > 0.3) throw new Error(`the frames take ${shown.toFixed(1)} s and the steps ${seconds} s, so the lines would not fit the picture`);
  const recorded = new Date().toLocaleDateString('sv');
  await writeFile(path.join(frameFolder, 'recording.json'), JSON.stringify({ recorded, seconds, note: recording.note, cues }));
}

// Runs in the page. Headless browsers draw no mouse pointer.
function drawPointer() {
  if (window !== window.top) return;
  const pointer = document.createElement('div');
  pointer.innerHTML = '<svg width="26" height="30" viewBox="0 0 26 30"><path d="M3 2v21l5.4-4.8 3.6 8.3 4-1.8-3.6-8.1h7.2z" fill="#fff" stroke="#000" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  pointer.style.cssText = 'position:fixed;left:-3px;top:-2px;z-index:2147483647;pointer-events:none;will-change:transform;transform:translate(-50px,-50px)';
  const place = event => { pointer.style.transform = `translate(${event.clientX}px,${event.clientY}px)`; };
  addEventListener('mousemove', place, { capture: true, passive: true });
  addEventListener('pointermove', place, { capture: true, passive: true });
  const attach = () => document.documentElement.append(pointer);
  if (document.documentElement) attach();
  addEventListener('DOMContentLoaded', attach);
}
