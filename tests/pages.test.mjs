// Checks the files in dist/ without a browser. Run scripts/build.mjs first.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { moved } from '../content/moved.mjs';
import { projects } from '../content/projects.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const files = (await readdir(dist, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile()).map(entry => path.join(entry.parentPath, entry.name));
const pages = await Promise.all(files.filter(file => file.endsWith('.html')).map(async file => ({ file: path.relative(dist, file), html: await readFile(file, 'utf8') })));

test('every address inside the site exists', () => {
  for (const { file, html } of pages) {
    for (const [, address] of html.matchAll(/(?:href|src|poster)="(\/[^"]*)"/g)) {
      const [target, anchor] = address.split('#');
      const wanted = path.join(dist, target.endsWith('/') ? `${target}index.html` : target);
      assert.ok(existsSync(wanted), `${file} links to ${address}`);
      if (anchor && !anchor.startsWith('t=')) assert.ok(pages.find(page => path.join(dist, page.file) === wanted).html.includes(`id="${anchor}"`), `${file}: nothing is called #${anchor}`);
    }
  }
});

test('each page has its own title, a description and one main heading', () => {
  assert.equal(new Set(pages.map(({ html }) => /<title>(.*?)<\/title>/.exec(html)[1])).size, pages.length);
  for (const { file, html } of pages) {
    assert.match(html, /<meta name="description" content=".{20,170}">/, file);
    assert.equal(html.match(/<h1/g).length, 1, file);
    assert.doesNotMatch(html, /\{\{|undefined|\[need:/, file);
  }
});

// Runs the script of a page as if the browser stood at this address, and answers where it goes.
const leadsTo = (file, address) => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(pages.find(page => page.file === path.normalize(file)).html)[1];
  const { pathname, search, hash } = new URL(address, 'https://krrish41.github.io');
  let target = null;
  new Function('location', script)({ pathname, search, hash, replace: to => { target = to; } });
  return target;
};

test('the old addresses of sites that have moved lead to the new ones, with everything behind them', () => {
  for (const { folder, to } of moved) {
    const { html } = pages.find(page => page.file === path.join(folder, 'index.html'));
    for (const part of [`content="0; url=${to}"`, `rel="canonical" href="${to}"`, `<a href="${to}">`, 'content="noindex"']) assert.ok(html.includes(part), `${folder}: ${part}`);
    assert.equal(leadsTo(`${folder}/index.html`, `/${folder}/?a=1#b`), `${to}?a=1#b`);
    assert.equal(leadsTo('404.html', `/${folder}/rooms/2?a=1#b`), `${to}rooms/2?a=1#b`);
  }
  for (const other of ['/', '/nothing/here', '/constructor/x', '/projects/old/']) assert.equal(leadsTo('404.html', other), null, other);
});

test('nothing private is on the pages', () => {
  for (const { file, html } of pages) assert.doesNotMatch(html, /\+91|\b[6-9]\d{4}\s?\d{5}\b|[A-Z]:\\/, file);
});

test('recordings are 12 to 25 seconds long and small', async () => {
  for (const { id } of projects.filter(({ id }) => existsSync(path.join(root, 'recordings', `${id}.json`)))) {
    const { seconds, cues } = JSON.parse(await readFile(path.join(root, 'recordings', `${id}.json`), 'utf8'));
    assert.ok(seconds >= 12 && seconds <= 25, `${id}: ${seconds} seconds`);
    assert.equal(cues[0].at, 0, id);
    const [mp4, webm] = await Promise.all(['mp4', 'webm'].map(async type => (await stat(path.join(dist, 'videos', `${id}.${type}`)).catch(() => null))?.size));
    // Nearly every browser takes the WebM, if there is one.
    assert.ok((webm ?? mp4) < 2.5 * 1024 * 1024 && mp4 < 4 * 1024 * 1024, `${id}.mp4: ${Math.round(mp4 / 1024)} kB`);
    assert.ok(!webm || webm <= mp4, `${id}.webm is larger than the MP4, but browsers take it first`);
    assert.ok((await stat(path.join(dist, 'videos', `${id}.webp`))).size < 150 * 1024, `${id}.webp`);
  }
});
