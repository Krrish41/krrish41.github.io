// Makes the icons, the pictures that appear when a link is shared, and the picture in the README.
// node scripts/pictures.mjs   after build.mjs, then build again. Needs Microsoft Edge, or another browser with BROWSER_CHANNEL=chrome.
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { projects } from '../content/projects.mjs';

const root = path.resolve(import.meta.dirname, '..');
const site = path.join(root, 'site');
const port = '5376';

const server = spawn(process.execPath, [path.join(root, 'scripts', 'serve.mjs'), port], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise(resolve => server.stdout.once('data', resolve));
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL ?? 'msedge',
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
try {
  await icons();
  await photograph('docs/home.jpg', '/', { width: 1440, height: 900 });
  await photograph('site/images/preview.jpg', '/', { css: '.ride-bar, header { visibility: hidden; }' });
  for (const { id } of projects.filter(({ page }) => page)) {
    await photograph(`site/images/${id}.jpg`, `/projects/${id}/`, { second: 1, css: 'header, .play { visibility: hidden; }' });
  }
} finally {
  await browser.close();
  server.kill();
}

async function photograph(file, address, { width = 1200, height = 630, css, second }) {
  const context = await browser.newContext({ viewport: { width, height } });
  await context.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: undefined })); // a busy computer looks like a slow connection
  const page = await context.newPage();
  await page.goto(`http://localhost:${port}${address}`, { waitUntil: 'load' });
  if (css) await page.addStyleTag({ content: css });
  await page.mouse.move(width * 0.42, height * 0.5); // the lamp of the ride follows the mouse
  await page.waitForTimeout(2500);
  if (second) await page.waitForFunction(second => document.querySelector('video').currentTime > second, second);
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await page.screenshot({ path: path.join(root, file), type: 'jpeg', quality: 86 });
  await context.close();
  console.log(file);
}

async function icons() {
  const svg = await readFile(path.join(site, 'icon.svg'), 'utf8');
  const page = await browser.newPage();
  const draw = async size => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>* { margin: 0; } svg { display: block; width: ${size}px; height: ${size}px; }</style>${svg}`);
    return page.screenshot();
  };
  await writeFile(path.join(site, 'apple-touch-icon.png'), await draw(180));
  const small = await draw(32);
  const header = Buffer.alloc(22); // an .ico file that contains one PNG
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt8(32, 6);
  header.writeUInt8(32, 7);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(small.length, 14);
  header.writeUInt32LE(22, 18);
  await writeFile(path.join(site, 'favicon.ico'), Buffer.concat([header, small]));
}
