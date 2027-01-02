// Hands out the rendered pictures of a way, forwards, backwards and after a jump.
// They come as short pieces of video that are decoded here. Browsers that can't do that get every tenth picture as a file.
import { fileOf, isPhone } from './scene.js';

const pieceLength = 12; // like in ride/film.py. The first picture of a piece can be decoded without the ones before it
const order = Array.from({ length: 36 }, (_, i) => (i % 9 === 6 ? -(i + 3) / 9 : i - Math.floor((i + 3) / 9))); // of the pieces around the camera: 0 to 5, one behind, 6 to 13, one behind ...
const hasty = 400; // pictures a second, faster than the eye can follow
const patience = 2000; // milliseconds after the first picture: whoever leaves before gets only the beginning
const kinds = { av1: 'av01.0.08M.10', h264: 'avc1.640028' };

// Kind is the answer of kindFor(). Changed() is called when a new picture is there.
// Poster: an <img> with the first picture, which the page shows already.
export function openFilm(name, set, kind, signal, changed, poster) {
  let begin = 0;
  const arrived = () => {
    if (begin) return;
    begin = performance.now();
    setTimeout(() => signal.aborted || changed(), patience + 50); // then more of it is loaded
  };
  const patient = () => Boolean(begin) && performance.now() - begin > patience;
  const pictures = () => filesOf(name, set, signal, changed, arrived, patient);
  let source = kind ? videoOf(name, set, kind, signal, changed, arrived, patient, () => { source = pictures(); changed(); }) : pictures();
  const last = set.count - 1;
  let shown = -1;
  // The last picture stands alone as well. It is small and loaded early, so nobody has to wait for it at the end of the way.
  let end = null;
  let ending = false;
  signal.addEventListener('abort', () => end?.close());
  const film = {
    patient, // the first view is complete, and there is time for more
    // Where the camera is, as a number of the picture, and how many pictures it passes in a second.
    want: (at, speed) => source.want(at, speed),
    // Gives the memory back while the camera is somewhere else.
    rest: () => source.rest(),
    get: n => source.have.get(n) ?? (n === last ? end : null),
    finish() {
      if (ending) return;
      ending = true;
      fetch(fileOf(name, last), { signal })
        .then(answer => (answer.ok ? answer.blob() : Promise.reject(new Error(answer.status))))
        .then(file => createImageBitmap(file))
        .then(picture => { if (signal.aborted) return picture.close(); end = picture; changed(); })
        .catch(() => { ending = false; });
    },
    // The files of the whole way, before the camera gets there. Nothing is decoded yet.
    load: () => source.load(),
    complete: () => source.complete(),
    // While the right picture is being decoded: the nearest one on the way there, never one behind it. Otherwise the ride would jump ahead and back.
    nearest(at) {
      const find = (from, to) => {
        let best = -1;
        for (const n of source.have.keys()) if (n >= from && n <= to && (best < 0 || Math.abs(n - at) < Math.abs(best - at))) best = n;
        return best;
      };
      const onTheWay = shown < 0 ? -1 : find(Math.min(shown, Math.floor(at)), Math.max(shown, Math.ceil(at)));
      return onTheWay < 0 ? find(0, last) : onTheWay;
    },
    // The camera stands between two pictures most of the time. At a slow pace they are faded into each other,
    // at a fast one that would look like two worlds, so the change gets shorter. Haste runs from 0 to 1.
    // The camera creeps the last bit to its goal, so the fade into that picture ends a little earlier: things near it would be seen twice for a second.
    // On the quick ride to a link the goal moves and is no whole number.
    spot(at, haste, goal) {
      const low = Math.min(last, Math.max(0, Math.floor(at)));
      let share = Math.min(1, Math.max(0, at - low));
      const left = Math.abs(goal - at);
      if (left < 0.5 && Number.isInteger(goal)) share = Math.abs((goal > low ? 1 : 0) - Math.max(0, left - 0.2) / 0.6);
      const mix = Math.min(1, Math.max(0, (share - 0.5) / (1 - 0.85 * Math.min(1, haste)) + 0.5));
      if (film.get(low) && film.get(low + 1) && mix > 0.01 && mix < 0.99) return { n: shown = low, mix };
      const n = mix < 0.5 ? low : Math.min(last, low + 1);
      shown = film.get(n) ? n : film.nearest(at);
      return { n: shown, mix: 0 };
    },
    paint(context, { n, mix }, { x, y, scale }) {
      context.drawImage(film.get(n), x, y, set.width * scale, set.height * scale);
      if (!mix) return;
      context.globalAlpha = mix;
      context.drawImage(film.get(n + 1), x, y, set.width * scale, set.height * scale);
      context.globalAlpha = 1;
    },
    // Where the camera stands, a single picture with more detail takes the place of the film.
    still: stillsOf(name, set, signal, changed, poster),
  };
  return film;
}

function stillsOf(name, set, signal, changed, poster) {
  const have = new Map();
  const fresh = { at: poster ? 0 : -1 }; // until the camera moves, the page looks exactly like the poster
  let since = 0;
  const load = n => {
    if (have.has(n)) return;
    for (const old of have.keys()) if (have.size > 1) { have.get(old)?.close(); have.delete(old); }
    have.set(n, null);
    // The poster is in the cache of the browser. From there it is unpacked without stopping the page.
    const address = n === 0 ? poster.decode().then(() => poster.currentSrc) : Promise.resolve(`/ride/${name}/still-${String(n).padStart(4, '0')}.webp`);
    address.then(file => fetch(file, { signal, cache: n === 0 ? 'force-cache' : 'default' }))
      .then(answer => (answer.ok ? answer.blob() : Promise.reject(new Error(answer.status))))
      .then(file => createImageBitmap(file))
      .then(picture => { if (have.has(n) && !signal.aborted) { have.set(n, picture); changed(); } else picture.close(); })
      .catch(() => { if (n === fresh.at) { fresh.at = -1; changed(); } }); // the film is good enough
  };
  signal.addEventListener('abort', () => { for (const picture of have.values()) picture?.close(); have.clear(); });
  return {
    // How much of it is there, from 0 to 1. It is loaded as soon as the camera is on its way to it.
    share(goal, moves, time) {
      if (!set.stills.includes(goal) || (goal === 0 && !poster)) return 0;
      load(goal);
      if (moves) fresh.at = -1;
      if (moves || !have.get(goal)) { since = 0; return 0; }
      if (goal === fresh.at) return 1;
      since ||= time - 4; // more than nothing from the first moment, otherwise nobody would ask for the next one
      return Math.min(1, (time - since) / 250);
    },
    // At the opening the film waits for it, otherwise the picture would be sharp, then soft, then sharp again.
    picture: goal => have.get(goal),
    awaited: goal => goal === fresh.at && !have.get(goal),
    paint(context, n, share, { x, y, scale }) {
      context.globalAlpha = share;
      context.drawImage(have.get(n), x, y, set.width * scale, set.height * scale);
      context.globalAlpha = 1;
    },
  };
}

// The corners of a screen at such a spot.
export const pointsAt = (corners, { n, mix }, name) => {
  const [a, b] = [corners[n][name], mix ? corners[n + 1][name] : null];
  return a && b ? a.map((value, k) => value + (b[k] - value) * mix) : a;
};

// AV1 is sharper, but without a chip for it a weak computer is better off with H.264.
export async function kindFor({ width, height }) {
  if (!('VideoDecoder' in window)) return null;
  const can = (kind, hardwareAcceleration) => VideoDecoder.isConfigSupported({ codec: kinds[kind], codedWidth: width, codedHeight: height, hardwareAcceleration })
    .then(({ supported }) => supported, () => false);
  if (await can('av1', 'prefer-hardware')) return 'av1';
  if (await can('h264', 'no-preference')) return 'h264';
  return await can('av1', 'no-preference') ? 'av1' : null;
}

// Loads what is asked for, the nearest first, a few at a time. Changed() is called when a file is there, because the camera may be standing by then.
function loader(signal, parallel, address, arrived, changed) {
  const files = new Map();
  let wanted = [];
  let loading = 0;
  function next() {
    while (loading < parallel && wanted.length) {
      const n = wanted.shift();
      if (files.has(n)) continue;
      files.set(n, null);
      loading++;
      fetch(address(n), { signal })
        .then(answer => (answer.ok ? answer : Promise.reject(new Error(answer.status))))
        .then(answer => arrived(answer, n))
        .then(file => { files.set(n, file); changed(); })
        .catch(() => { if (!signal.aborted) setTimeout(() => { files.delete(n); changed(); }, 2000); }) // it is asked for again
        .finally(() => { loading--; next(); });
    }
  }
  return { files, ask(list) { wanted = list; next(); } };
}

function videoOf(name, set, kind, signal, changed, arrived, patient, giveUp) {
  const have = new Map();
  const pending = new Set();
  const room = set.width > set.height ? 32 : isPhone() ? 16 : 28; // decoded pictures that are kept. Each one takes 4 MB, and a phone closes a page that takes too much
  let at = 0;
  let speed = 0;
  let decoder = null;
  let fed = -1; // the last picture that went into the decoder
  let faults = 0;
  let moved = false;

  const pieces = loader(signal, 5, piece => `/ride/${name}/${kind}-${String(piece).padStart(2, '0')}.film`, async answer => {
    const data = await answer.arrayBuffer();
    arrived();
    return { data };
  }, changed);
  const lastPiece = Math.floor((set.count - 1) / pieceLength);
  const lead = () => (Math.abs(speed) > hasty ? speed * 0.15 : 0); // where the camera will be when a picture that is asked for now is ready
  const ask = (place, reach) => {
    const here = Math.floor(Math.min(set.count - 1, Math.max(0, place)) / pieceLength);
    const ahead = speed < 0 ? -1 : 1;
    pieces.ask(order.slice(0, reach).map(i => here + i * ahead).filter(piece => piece >= 0 && piece <= lastPiece && !pieces.files.has(piece)));
  };
  const open = piece => {
    const file = pieces.files.get(piece);
    if (file && !file.parts) {
      const length = Math.min(pieceLength, set.count - piece * pieceLength);
      const sizes = new DataView(file.data);
      let start = length * 4;
      file.parts = Array.from({ length }, (_, i) => {
        const part = new Uint8Array(file.data, start, sizes.getUint32(i * 4, true));
        start += part.length;
        return part;
      });
    }
    return file?.parts;
  };

  function start() {
    fed = -1;
    pending.clear();
    decoder = new VideoDecoder({
      output(frame) {
        const n = frame.timestamp;
        pending.delete(n);
        faults = 0;
        if (signal.aborted || Math.abs(n - at) > room + Math.abs(lead()) * 1.5) return frame.close();
        // A copy, because the decoder has only a few places for pictures and waits until they are free again.
        createImageBitmap(frame).then(picture => {
          have.get(n)?.close();
          have.set(n, picture);
          while (have.size > room) drop();
          changed();
        }, () => {}).finally(() => { frame.close(); decode(); });
      },
      // The browser may take the decoder away from a page that has been idle. Then the next wish starts a new one.
      error() {
        decoder = null;
        pending.clear(); // these don't come any more
        if (++faults > 3) { stop(); giveUp(); } else setTimeout(decode, 200);
      },
    });
    decoder.configure({ codec: kinds[kind], codedWidth: set.width, codedHeight: set.height, optimizeForLatency: true });
  }
  function drop() {
    // The ones behind the camera go first.
    let worst = -1;
    let most = -1;
    for (const n of have.keys()) {
      const away = Math.abs(n - at) * ((n - at) * speed < 0 ? 1.8 : 1);
      if (away > most) { most = away; worst = n; }
    }
    have.get(worst).close();
    have.delete(worst);
  }
  function stop() {
    if (decoder && decoder.state !== 'closed') decoder.close();
    decoder = null;
    pending.clear();
    for (const picture of have.values()) picture.close();
    have.clear();
  }
  signal.addEventListener('abort', stop);

  function feed(n) {
    const parts = open(Math.floor(n / pieceLength));
    if (!parts) return false;
    if (!decoder) start(); // a new one begins with a picture that stands alone
    const key = n - (n % pieceLength);
    const first = fed >= key && fed < n ? fed + 1 : key;
    for (let i = first; i <= n; i++) {
      decoder.decode(new EncodedVideoChunk({ type: i === key ? 'key' : 'delta', timestamp: i, data: parts[i % pieceLength] }));
      pending.add(i);
    }
    fed = n;
    return true;
  }

  function decode() {
    if (signal.aborted) return;
    const here = Math.min(set.count - 1, Math.max(0, Math.round(at)));
    const ahead = speed < 0 ? -1 : 1;
    // Faster than the eye can follow, only the pictures that stand alone are shown.
    const list = lead()
      ? [0, 1, 2].map(i => (Math.round((at + lead()) / pieceLength) + i * ahead) * pieceLength)
      : [...Array.from({ length: Math.round(room * 0.6) }, (_, i) => here + i * ahead), here - ahead, here - 2 * ahead];
    for (const n of list) {
      if (n < 0 || n >= set.count || have.has(n) || pending.has(n)) continue;
      if (pending.size > pieceLength) return; // when one of them is ready, it goes on
      feed(n);
    }
  }

  return {
    have,
    rest: stop,
    want(place, pace) {
      at = place;
      speed = pace;
      moved ||= place > 0.5;
      // The way to the next stop, and a little behind.
      ask(at + lead(), moved ? order.length : patient() ? 10 : 1);
      decode();
    },
    load() {
      moved = true;
      ask(at, order.length);
    },
    complete: () => [...pieces.files.values()].filter(Boolean).length > lastPiece,
  };
}

function filesOf(name, set, signal, changed, arrived, patient) {
  let moved = false;
  const have = new Map();
  const decoding = new Set();
  const numbers = set.pictures;
  const files = loader(signal, 4, n => `/ride/${name}/${String(n).padStart(4, '0')}.webp`, answer => answer.blob().then(file => { arrived(); return file; }), changed);
  signal.addEventListener('abort', () => { for (const picture of have.values()) picture.close(); have.clear(); });
  return {
    have,
    rest() { for (const picture of have.values()) picture.close(); have.clear(); },
    load() {
      moved = true;
      files.ask(numbers.filter(n => !files.files.has(n)));
    },
    complete: () => numbers.every(n => files.files.get(n)),
    want(at) {
      const near = [...numbers].sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
      moved ||= at > 0.5;
      files.ask(near.slice(0, moved ? 40 : patient() ? 15 : 5).filter(n => !files.files.has(n)));
      for (const n of near.slice(0, 6)) {
        const file = files.files.get(n);
        if (!file || have.has(n) || decoding.has(n)) continue;
        decoding.add(n);
        createImageBitmap(file).then(picture => {
          if (signal.aborted) return picture.close();
          have.set(n, picture);
          for (const old of have.keys()) {
            if (have.size <= 8 || near.indexOf(old) < 8) continue;
            have.get(old).close();
            have.delete(old);
          }
          changed();
        }, () => {}).finally(() => decoding.delete(n));
      }
    },
  };
}
