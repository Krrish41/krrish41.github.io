// Builds the pages from content/, recordings/ and site/ into dist/.
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { projects } from '../content/projects.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const origin = 'https://krrish41.github.io';
const read = file => readFile(path.join(root, file), 'utf8');
const escape = text => text.replace(/[&<>"]/g, sign => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[sign]);
const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

for (const project of projects) {
  const file = `recordings/${project.id}.json`;
  if (existsSync(path.join(root, file))) project.recording = JSON.parse(await read(file));
}

function recordingBlock({ id, name, note, recording }) {
  if (!recording) return '';
  const source = `/videos/${id}`;
  const cues = recording.cues.map(({ at, text }) => `
      <li><a href="${source}.mp4#t=${at}" data-at="${at}"><span class="time">${clock(at)}</span> <span>${escape(text)}</span></a></li>`).join('');
  return `
  <div class="recording">
    <video controls muted loop playsinline preload="none" width="1280" height="800" poster="${source}.webp" aria-label="${escape(name)}, recording without sound, ${Math.round(recording.seconds)} seconds. The steps are listed next to it.">
      <source src="${source}.webm" type="video/webm; codecs=av01.0.08M.08">
      <source src="${source}.mp4" type="video/mp4">
    </video>
    <ol class="cues">${cues}
    </ol>
  </div>${note ? `
  <p class="note">${escape(note)}</p>` : ''}`;
}

const link = ([text, url], style = '') => `<a${style} href="${url}">${escape(text)}</a>`;

function links({ live, code, codeToo, page, id }, onPage) {
  return `<p class="links">${[
    live && link(live, ' class="main"'),
    page && !onPage && link(['How it works', `/projects/${id}/`]),
    link(['Code', code]),
    codeToo && link(codeToo),
  ].filter(Boolean).join('\n    ')}</p>`;
}

const large = project => `
<article class="project" id="${project.id}">
  <h3>${escape(project.name)}</h3>
  <p class="what">${escape(project.what)}</p>${recordingBlock(project)}
  <div class="more">
    <p>${escape(project.hard)}</p>
    <div>
      <p class="built">Built with ${escape(project.built)}.</p>
      ${links(project)}
    </div>
  </div>
</article>`;

const row = project => `
<li id="${project.id}">
  <h3>${escape(project.name)}</h3>
  <div>
    <p>${escape(project.what)}</p>
    <p class="built">Built with ${escape(project.built)}.</p>
    ${links(project)}${project.recording ? `
    <details>
      <summary>Watch it, ${Math.round(project.recording.seconds)} seconds</summary>${recordingBlock(project)}
    </details>` : ''}
  </div>
</li>`;

const layout = await read('content/layout.html');
async function page(address, { title, description, main, image = '/images/preview.png' }) {
  const values = { title: escape(title), description: escape(description), main, url: origin + address, image: origin + image };
  // The home page starts with the name, so it isn't in the header there as well.
  values.brand = address === '/' ? '<span></span>' : '<a class="name" href="/">Krrish Ranjan</a>';
  const html = layout.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`layout.html asks for an unknown value: ${key}`);
    return values[key];
  });
  const file = path.join(dist, address.endsWith('/') ? `${address}index.html` : address);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, html);
}

await rm(dist, { recursive: true, force: true });
await cp(path.join(root, 'site'), dist, { recursive: true });

const home = (await read('content/home.html'))
  .replace('{{large}}', projects.filter(project => project.large).map(large).join('\n'))
  .replace('{{rows}}', projects.filter(project => !project.large).map(row).join(''));
await page('/', {
  title: 'Krrish Ranjan, software engineer',
  description: 'Backends, games and security tools by Krrish Ranjan, final-year computer science student at VIT Vellore. Each with a short recording, a live link and the code.',
  main: home,
});

for (const project of projects.filter(({ page }) => page)) {
  await page(`/projects/${project.id}/`, {
    title: `${project.name}, by Krrish Ranjan`,
    description: project.what,
    image: project.recording ? `/images/${project.id}.jpg` : undefined,
    main: `
<article class="report">
  <h1>${escape(project.name)}</h1>
  <p class="what">${escape(project.what)}</p>
  ${links(project, true)}${recordingBlock(project)}
  <div class="text">
${await read(`content/${project.id}.html`)}
    <p class="built">Built with ${escape(project.built)}.</p>
  </div>
</article>`,
  });
}

await page('/404.html', {
  title: 'Page not found, Krrish Ranjan',
  description: 'There is no page at this address.',
  main: `
<div class="missing">
  <h1>There is no page at this address</h1>
  <p>The projects are listed on the <a href="/">home page</a>.</p>
</div>`,
});

const addresses = ['/', ...projects.filter(({ page }) => page).map(({ id }) => `/projects/${id}/`)];
await writeFile(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${addresses.map(address => `  <url><loc>${origin}${address}</loc></url>`).join('\n')}
</urlset>
`);
console.log(`${addresses.length + 1} pages, ${projects.filter(({ recording }) => recording).length} of ${projects.length} projects with a recording`);
