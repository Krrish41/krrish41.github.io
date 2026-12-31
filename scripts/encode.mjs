// Turns the frames of a recording into MP4, WebM and a still picture in site/videos.
// node scripts/encode.mjs <name> ...
// Needs ffmpeg, on the path or in the variable FFMPEG.
import { execFile } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ffmpeg = (...args) => run(process.env.FFMPEG ?? 'ffmpeg', ['-y', '-v', 'error', ...args]);
const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'site', 'videos');
const names = process.argv.slice(2);
if (!names.length) {
  console.error('usage: node scripts/encode.mjs <name> ...');
  process.exit(2);
}
await mkdir(out, { recursive: true });

for (const name of names) {
  const folder = path.join(root, '.frames', name);
  const { recorded, seconds, cues } = JSON.parse(await readFile(path.join(folder, 'recording.json'), 'utf8'));
  const { default: recording } = await import(`../recordings/${name}.mjs`);
  const { h264 = 25, av1 = 38 } = recording.quality ?? {};
  const input = ['-f', 'concat', '-i', path.join(folder, 'frames.txt'), '-t', String(seconds), '-vf', 'fps=30,format=yuv420p', '-an'];
  const file = extension => path.join(out, `${name}.${extension}`);

  await Promise.all([
    ffmpeg(...input, '-c:v', 'libx264', '-preset', 'slower', '-crf', String(h264), '-movflags', '+faststart', file('mp4')),
    ffmpeg(...input, '-c:v', 'libsvtav1', '-preset', '5', '-crf', String(av1), '-g', '250', file('webm')),
  ]);
  await ffmpeg('-ss', String(recording.poster ?? seconds / 2), '-i', file('mp4'), '-frames:v', '1', '-c:v', 'libwebp', '-quality', '80', file('webp'));
  await writeFile(path.join(root, 'recordings', `${name}.json`), `${JSON.stringify({ recorded, seconds, cues }, null, 2)}\n`);

  const sizes = await Promise.all(['mp4', 'webm', 'webp'].map(async extension => `${extension} ${Math.round((await stat(file(extension))).size / 1024)} kB`));
  console.log(`${name}: ${seconds} s, ${sizes.join(', ')}`);
}
