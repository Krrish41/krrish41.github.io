// Makes the icons and the pictures that appear when a link is shared.
// node scripts/pictures.mjs   after build.mjs. Needs Microsoft Edge, or another browser with BROWSER_CHANNEL=chrome.
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { projects } from '../content/projects.mjs';

const site = path.resolve(import.meta.dirname, '..', 'site');
const asData = async (file, type) => `data:${type};base64,${(await readFile(path.join(site, file))).toString('base64')}`;
const font = await asData('fonts/overpass.woff2', 'font/woff2');
const style = `<style>
  @font-face { font-family: Overpass; src: url(${font}); font-weight: 100 900; }
  * { box-sizing: border-box; margin: 0; }
  body { font-family: Overpass; background: #dfe8f6; color: #18213a; }
</style>`;

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });
const page = await browser.newPage();

async function picture(html, width, height, file, options = {}) {
  await page.setViewportSize({ width, height });
  await page.setContent(style + html);
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(image => image.decode())]));
  const data = await page.screenshot(options);
  if (file) await writeFile(path.join(site, file), data);
  return data;
}

const icon = await readFile(path.join(site, 'icon.svg'), 'utf8');
const iconPage = size => `<style>svg { display: block; width: ${size}px; height: ${size}px; }</style>${icon}`;
await picture(iconPage(180), 180, 180, 'apple-touch-icon.png');
const small = await picture(iconPage(32), 32, 32);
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

const still = async id => (existsSync(path.join(site, 'videos', `${id}.webp`)) ? asData(`videos/${id}.webp`, 'image/webp') : null);
const card = (title, text, image) => `
<div style="display:grid;grid-template-columns:1fr 1.32fr;gap:48px;align-items:center;height:630px;padding:0 0 0 64px;overflow:hidden">
  <div><p style="font-weight:800;font-size:54px;line-height:1.1;letter-spacing:-.012em">${title}</p><p style="font-size:29px;line-height:1.35;margin-top:22px;text-wrap:balance">${text}</p></div>
  <img src="${image}" style="display:block;height:500px;width:800px;border-radius:8px 0 0 8px">
</div>`;
for (const project of projects.filter(({ page }) => page)) {
  const image = await still(project.id);
  if (image) await picture(card(project.name, 'by Krrish Ranjan', image), 1200, 630, `images/${project.id}.jpg`, { type: 'jpeg', quality: 82 });
}
const first = await still(projects[0].id);
if (first) await picture(card('Krrish Ranjan', 'Backends, games and security tools you can try', first), 1200, 630, 'images/preview.png');
await browser.close();
