// Turns the frames of a recording into MP4, WebM and a still picture in site/videos.
// node scripts/encode.mjs <name> ...
// .frames/<name>-sheet.jpg shows one picture per second, to look for anything that should not be in the video.
// Needs ffmpeg, on the path or in the variable FFMPEG. SMALLER=2 makes the files smaller, by two steps of quality.
import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ffmpeg = (...args) => run(process.env.FFMPEG ?? 'ffmpeg', ['-y', '-v', 'error', ...args]);
const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'site', 'videos');
const names = process.argv.slice(2);
const less = Number(process.env.SMALLER ?? 0);
// The numbers in the recipes are for 30 pictures a second. With 60 each one is there half as long. H.264 takes that into account itself, AV1 does not.
const shorter = 6;
if (!names.length) {
  console.error('usage: node scripts/encode.mjs <name> ...');
  process.exit(2);
}
await mkdir(out, { recursive: true });

for (const name of names) {
  const folder = path.join(root, '.frames', name);
  const { recorded, seconds, note, cues } = JSON.parse(await readFile(path.join(folder, 'recording.json'), 'utf8'));
  const { default: recording } = await import(`../recordings/${name}.mjs`);
  // Width: 1120 instead of 1280, for a picture so restless that it gets too large otherwise. It has to stay 16:10.
  const { h264 = 25, av1 = 38, still: stillQuality = 80, width = 1280 } = recording.quality ?? {};
  const size = width === 1280 ? '' : `scale=${width}:-2:flags=lanczos,`;
  const input = ['-f', 'concat', '-i', path.join(folder, 'frames.txt'), '-t', String(seconds), '-vf', `fps=60,${size}format=yuv420p`, '-an'];
  const file = extension => path.join(out, `${name}.${extension}`);

  await Promise.all([
    ffmpeg(...input, '-c:v', 'libx264', '-preset', 'slower', '-crf', String(h264 + less), '-movflags', '+faststart', file('mp4')),
    ffmpeg(...input, '-c:v', 'libsvtav1', '-preset', '5', '-crf', String(Math.min(63, av1 + shorter + less)), '-g', '250', file('webm')),
  ]);
  await ffmpeg('-ss', String(recording.poster ?? seconds / 2), '-i', file('mp4'), '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(stillQuality), file('webp'));
  await ffmpeg('-i', file('mp4'), '-vf', 'fps=1,scale=640:-1,tile=4x7', '-frames:v', '1', path.join(root, '.frames', `${name}-sheet.jpg`));
  await writeFile(path.join(root, 'recordings', `${name}.json`), `${JSON.stringify({ recorded, seconds, note, cues }, null, 2)}\n`);

  const [mp4, webm, still] = await Promise.all(['mp4', 'webm', 'webp'].map(async extension => (await stat(file(extension))).size));
  // Browsers take the WebM first, so one that is larger than the MP4 is of no use.
  if (webm >= mp4) await rm(file('webm'));
  const kB = size => `${Math.round(size / 1024)} kB`;
  console.log(`${name}: ${seconds} s, mp4 ${kB(mp4)}, webm ${webm < mp4 ? kB(webm) : 'removed, it was larger'}, still picture ${kB(still)}`);
  if (seconds < 12 || seconds > 25) console.log(`${name}: a recording has to be 12 to 25 seconds long`);
}
