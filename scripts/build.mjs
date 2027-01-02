// Builds the pages from content/, recordings/ and site/ into dist/.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { moved } from '../content/moved.mjs';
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
  else project.picture = existsSync(path.join(root, 'site', 'videos', `${project.id}.webp`));
}

function video({ id, name, recording }, poster = '') {
  const source = `/videos/${id}`;
  const webm = existsSync(path.join(root, 'site', 'videos', `${id}.webm`)) ? `
        <source src="${source}.webm" type="video/webm; codecs=av01.0.08M.08">` : '';
  return `
      <video controls muted loop playsinline preload="none" width="1280" height="800"${poster} aria-label="${escape(name)}, recording without sound, ${Math.round(recording.seconds)} seconds. Its steps are listed next to it.">${webm}
        <source src="${source}.mp4" type="video/mp4">
      </video>`;
}

// A browser loads every poster at once. On the home page only the first one is in view, the others wait for recordings.js.
// The style shows them without JavaScript, see style.css.
const firstLarge = projects.find(project => project.large);
const posterOf = (project, onPage) => (onPage || project === firstLarge
  ? ` poster="/videos/${project.id}.webp"`
  : ` data-poster="/videos/${project.id}.webp" style="--still: url(/videos/${project.id}.webp)"`);

// The large projects have the whole cue sheet, and each line of it jumps to its moment.
function recordingBlock(project, onPage) {
  const { id, name, recording, picture } = project;
  if (picture) return `
    <div class="recording">
      <video poster="/videos/${id}.webp" width="1280" height="800" aria-label="${escape(name)}, a still picture"></video>
    </div>${noteOf(project)}`;
  if (!recording) return '';
  const cues = recording.cues.map(({ at, text }) => `
      <li><a href="/videos/${id}.mp4#t=${at}" data-at="${at}"><span class="time">${clock(at)}</span> <span>${escape(text)}</span></a></li>`).join('');
  return `
    <div class="recording">${video(project, posterOf(project, onPage))}
      <ol class="cues">${cues}
      </ol>
    </div>${noteOf(project)}`;
}

// The others show one line at a time, like a caption. Their still picture is loaded when it comes near.
// A project without a recording can have only the picture.
const still = ({ id }) => `
      <img src="/videos/${id}.webp" width="1280" height="800" loading="lazy" alt="">`;
const screen = project => (project.picture ? `
    <div class="screen">${still(project)}
    </div>` : project.recording && `
    <div class="screen">${still(project)}${video(project)}
      <ol class="caption">${project.recording.cues.map(({ at, text }) => `
        <li data-at="${at}">${escape(text)}</li>`).join('')}
      </ol>
    </div>`);

const noteOf = ({ note, recording }) => {
  const text = recording?.note ?? note;
  return text ? `
    <p class="note">${escape(text)}</p>` : '';
};
const link = ([text, url], style = '') => `<a${style} href="${url}">${escape(text)}</a>`;

function links({ live, code, page, id }, onPage) {
  return `<p class="links">
      ${[
    live && link(live, ' class="main"'),
    page && !onPage && link(['How it works', `/projects/${id}/`]),
    code && link(['Code', code]),
  ].filter(Boolean).join('\n      ')}
    </p>`;
}

const large = (project, onPage) => `
<article class="project" id="${project.id}">
  <div class="panel">
    <${onPage ? 'h1' : 'h3'}>${escape(project.name)}</${onPage ? 'h1' : 'h3'}>
    <p class="what">${escape(project.what)}</p>${recordingBlock(project, onPage)}
    <p class="hard">${escape(project.hard)}</p>
    <p class="built">Built with ${escape(project.built)}.</p>
    ${links(project, onPage)}
  </div>
</article>`;

const stop = project => `
<article class="stop" id="${project.id}">${screen(project) || ''}
  <div class="about-it">
    <h3>${escape(project.name)}</h3>
    <p>${escape(project.what)}</p>
    <p class="built">Built with ${escape(project.built)}.</p>${noteOf(project)}
    ${links(project)}
  </div>
</article>`;

const small = project => `
      <li id="${project.id}">
        <h3>${escape(project.name)}</h3>
        <p>${escape(project.what)}</p>
        ${links(project)}${screen(project) || ''}
      </li>`;
const layout = await read('content/layout.html');
const mark = '<img class="mark" src="/icon.png" width="192" height="192" alt="">';
// LinkedIn and others keep a share picture as long as its address stays the same. So a changed picture gets a new one.
async function shared(image) {
  const content = await readFile(path.join(root, 'site', image));
  return `${origin}${image}?v=${createHash('sha256').update(content).digest('hex').slice(0, 8)}`;
}
async function page(address, { title, description, main, image = '/images/preview.jpg', first = '' }) {
  const values = { title: escape(title), description: escape(description), main, url: origin + address, image: await shared(image), first };
  values.place = address === '/' ? 'home' : 'page';
  // The home page starts with the name, so the header has only the mark there.
  values.brand = address === '/' ? `<span>${mark}</span>` : `<a class="name" href="/">${mark}Krrish Ranjan</a>`;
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

const inGroup = group => projects.filter(project => project.group === group);
const parts = {
  large: projects.filter(project => project.large).map(project => large(project)).join('\n'),
  tools: inGroup('tools').map(stop).join('\n'),
  sites: inGroup('sites').map(stop).join('\n'),
  small: inGroup('small').map(small).join(''),
};
const home = (await read('content/home.html')).replace(/\{\{(\w+)\}\}/g, (_, key) => parts[key]);
await page('/', {
  title: 'Krrish Ranjan, software engineer',
  description: 'Backends, games and security tools by Krrish Ranjan, final-year computer science student at VIT Vellore, with short recordings, live pages and the code.',
  main: home,
});

for (const project of projects.filter(({ page }) => page)) {
  await page(`/projects/${project.id}/`, {
    title: `${project.name}, by Krrish Ranjan`,
    description: project.what,
    image: project.recording ? `/images/${project.id}.jpg` : undefined,
    // The still picture is the largest thing in the first view, so it must not wait behind the recording.
    first: `\n<link rel="preload" href="/videos/${project.id}.webp" as="image" fetchpriority="high">`,
    main: `
<div class="report">
  <div class="night">${large(project, true)}
  </div>
  <div class="text">
${await read(`content/${project.id}.html`)}
  </div>
</div>`,
  });
}
// The addresses behind a folder, such as /CampusConnect/events, end at the page for missing ones. It knows the folders, too.
const newPlaces = JSON.stringify(Object.fromEntries(moved.map(({ folder, to }) => [folder.toLowerCase(), to])));
await page('/404.html', {
  title: 'Page not found, Krrish Ranjan',
  description: 'There is no page at this address.',
  first: `
<script>
{
  const [, folder, ...rest] = location.pathname.split('/');
  const to = new Map(Object.entries(${newPlaces})).get(folder.toLowerCase());
  if (to) location.replace(to + rest.join('/') + location.search + location.hash);
}
</script>`,
  main: `
<div class="missing">
  <h1>There is no page at this address</h1>
  <p>The projects are listed on the <a href="/">home page</a>.</p>
</div>`,
});

for (const { folder, name, to } of moved) {
  await mkdir(path.join(dist, folder), { recursive: true });
  await writeFile(path.join(dist, folder, 'index.html'), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name} has moved</title>
<meta name="description" content="The new address of ${name} is ${to}">
<meta name="robots" content="noindex">
<link rel="canonical" href="${to}">
<script>location.replace('${to}' + location.search + location.hash);</script>
<meta http-equiv="refresh" content="0; url=${to}">
</head>
<body>
<h1>${name} has moved</h1>
<p><a href="${to}">${to}</a></p>
</body>
</html>
`);
}

const addresses = ['/', ...projects.filter(({ page }) => page).map(({ id }) => `/projects/${id}/`)];
await writeFile(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${addresses.map(address => `  <url><loc>${origin}${address}</loc></url>`).join('\n')}
</urlset>
`);
console.log(`${addresses.length + 1} pages, ${projects.filter(({ recording }) => recording).length} of ${projects.length} projects with a recording`);
