// Where the camera stands, grass, leaves and twigs move: a light wind all the time, and whatever the pointer or a finger touches.
// A helper picture beside the still one says how loose each point is and how near, see ride/README.md.
// This canvas lies above the one of the film and shows the same picture, so nobody sees when it comes and goes.
const cells = 160; // of the field that the pointer ploughs, along the longer side
const spring = 70; // pulls a blade back
const drag = 5; // and lets it swing two or three times
const bough = { spring: 30, drag: 3.2 }; // a branch swings more slowly
const calm = 2; // so quickly the leaves stop trembling: after a second and a half almost nothing is left
const rest = 0.002;
const fadeIn = 0.9; // seconds

const corner = `#version 300 es
void main() { gl_Position = vec4(vec2[3](vec2(-1, -1), vec2(3, -1), vec2(-1, 3))[gl_VertexID], 0, 1); }`;

// The helper has two gray halves: on top how loose a point is, above the middle gray for grass and below it for leaves, and under it how near it is.
const unpack = `#version 300 es
precision highp float;
uniform sampler2D helper;
uniform vec2 size;
out vec4 color;
void main() {
  vec2 at = gl_FragCoord.xy / size;
  float loose = texture(helper, vec2(at.x, at.y / 2.)).r * 255. / 127. - 128. / 127.;
  float near = texture(helper, vec2(at.x, at.y / 2. + 0.5)).r;
  loose = abs(loose) < 0.04 ? 0. : loose;
  color = vec4(pow(max(loose, 0.), 1.4) * near, 0, near, max(-loose, 0.));
}`;

const scene = `#version 300 es
precision highp float;
uniform sampler2D still, bend, field, letters, sky;
uniform vec2 size, film, grain;
uniform vec3 box, lamp, pool;
uniform float sharp, time, strength, named;
out vec4 color;

vec2 place(vec2 p) { return (p - box.xy) / box.z / film; }

// Sharper than the filter of the graphics card, which would soften the grass while it moves (Catmull-Rom in five steps).
vec3 look(vec2 at) {
  vec2 texel = at * grain, middle = floor(texel - 0.5) + 0.5, f = texel - middle;
  vec2 a = f * (-0.5 + f * (1. - 0.5 * f)), b = 1. + f * f * (-2.5 + 1.5 * f), c = f * (0.5 + f * (2. - 1.5 * f)), d = f * f * (-0.5 + 0.5 * f);
  vec2 both = b + c, center = (middle + c / both) / grain, before = (middle - 1.) / grain, after = (middle + 2.) / grain;
  vec4 sum = vec4(texture(still, center).rgb, 1) * both.x * both.y;
  sum += vec4(texture(still, vec2(before.x, center.y)).rgb, 1) * a.x * both.y;
  sum += vec4(texture(still, vec2(after.x, center.y)).rgb, 1) * d.x * both.y;
  sum += vec4(texture(still, vec2(center.x, before.y)).rgb, 1) * both.x * a.y;
  sum += vec4(texture(still, vec2(center.x, after.y)).rgb, 1) * both.x * d.y;
  return clamp(sum.rgb / sum.a, 0., 1.);
}

const float blades = 2.; // a few blades that stand together bend together, otherwise they would tear
// A branch takes its leaves and the sky between them along, otherwise it would get bright edges.
float crown(vec2 p) {
  vec4 there = textureLod(bend, place(p), 4.);
  return min(1., there.a * 2.2) * pow(there.b, 0.25) * 0.7;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * sharp - gl_FragCoord.y) / sharp;
  vec2 at = place(p), spot = at * film;
  vec4 push = texture(field, p / size);
  vec4 kind = textureLod(bend, at, 4.);
  bool leaf = kind.a * pow(kind.b, 0.25) > kind.r;
  float gust = 0.6 + 0.4 * sin(time * 0.37 - spot.x * 0.0021);
  vec2 way, flutter = vec2(0);
  if (leaf) {
    // The branches sway slowly. On them every leaf trembles at its own beat, and for a while after something has brushed past.
    way = vec2(sin(time * 1.3 + spot.x * 0.021 + spot.y * 0.013), 0.4 * sin(time * 1.7 + spot.x * 0.017)) * 9. * gust + vec2(push.w, 0.15 * abs(push.w)) * 85.;
    vec4 beat = sin(time * vec4(3.1, 3.7, 11, 13) + spot.xyxy * vec4(0.31, -0.29, 0.31, -0.29) + spot.yxyx * vec4(0.17, 0.19, 0.17, 0.19));
    flutter = (beat.xy * 0.7 * gust + beat.zw * 3. * push.z) * textureLod(bend, at, 2.).a * strength * box.z;
  } else {
    float wave = sin(time * 1.25 - spot.x * 0.0085 + spot.y * 0.006) + 0.45 * sin(time * 2.9 - spot.x * 0.031 + spot.y * 0.011);
    way = vec2(wave * 4.2 * gust, 0) + push.xy * vec2(38, 12);
  }
  way *= strength * box.z;

  vec2 from = p;
  if (leaf) {
    for (int i = 0; i < 3; i++) from = p - way * crown(from);
  } else {
    // Which point has come here? All points that can lie on the way, and the nearest to the eye wins. So nothing far slides over something near.
    from = p - way * textureLod(bend, at, blades).r;
    float steps = ceil(length(way) * sharp / 2.);
    if (steps > 1.) {
      steps = min(steps, 12.);
      float front = -1., back = 2.;
      vec2 gap = p;
      for (float i = 0.; i <= steps; i++) {
        float share = i / steps;
        vec2 q = p - way * share;
        vec3 there = textureLod(bend, place(q), blades).rgb;
        if (abs(there.r - share) * steps <= 0.75 && there.b > front) { front = there.b; from = p - way * there.r; }
        if (there.b < back) { back = there.b; gap = q; }
      }
      if (front < 0.) from = gap; // the ground that a blade has left
    }
  }
  vec2 source = place(from - flutter);
  vec3 seen = look(source);

  // The lamp and the name, like in lamp.js and title.js.
  float r = length((p - pool.xy) * vec2(1, 2)) / pool.z;
  float beam = lamp.z * (r < 0.35 ? mix(0.95, 0.6, r / 0.35) : r < 0.7 ? mix(0.6, 0.16, (r - 0.35) / 0.35) : mix(0.16, 0., min(1., (r - 0.7) / 0.3)));
  vec3 warm = mix(vec3(1, 0.941, 0.839), vec3(1, 0.91, 0.769), min(1., r / 0.7));
  seen = mix(seen, mix(2. * seen * warm, 1. - 2. * (1. - seen) * (1. - warm), step(0.5, seen)), beam);
  if (named > 0.) {
    float away = distance(p, lamp.xy) / (max(size.x, size.y) * 0.34);
    vec3 middle = vec3(0.945, 0.953, 0.973);
    vec3 shine = away < 0.35 ? mix(vec3(1, 0.98, 0.941), middle, away / 0.35) : mix(middle, vec3(0.561, 0.639, 0.769), min(1., (away - 0.35) / 0.65));
    seen = mix(seen, shine, texture(letters, p / size).a * texture(sky, source).a);
  }
  color = vec4(seen, 1);
}`;

// A few leaves that have come loose. Each has the color of the darkest point where it hung.
const fallen = `#version 300 es
in vec4 leaf; // where it is, how far it has turned, and how much of it can still be seen
in vec2 home;
uniform sampler2D still;
uniform vec2 size, film;
uniform vec3 box;
uniform float wide;
out vec4 tone;
out float turn;
void main() {
  tone = vec4(1);
  for (int i = 0; i < 9; i++) {
    vec3 there = textureLod(still, (home + 4. * vec2(i % 3 - 1, i / 3 - 1)) / film, 0.).rgb;
    if (there.g < tone.g) tone.rgb = there;
  }
  tone = vec4(tone.rgb * 0.8, leaf.w);
  turn = leaf.z;
  gl_Position = vec4((leaf.xy * box.z + box.xy) / size * vec2(2, -2) + vec2(-1, 1), 0, 1);
  gl_PointSize = wide;
}`;
const petal = `#version 300 es
precision highp float;
in vec4 tone;
in float turn;
out vec4 color;
void main() {
  vec2 p = (gl_PointCoord - 0.5) * mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  p.y /= 0.25 + 0.35 * abs(cos(turn * 1.7)); // it tumbles
  color = vec4(tone.rgb, tone.a * smoothstep(0.5, 0.36, length(p)));
}`;
const flight = 4.5; // seconds

// The blades as springs, each cell of the field is a handful of them.
function plough(width, height) {
  const grain = Math.max(width, height) / cells;
  const columns = Math.ceil(width / grain);
  const lines = Math.ceil(height / grain);
  const count = columns * lines;
  const [x, y, vx, vy, stir, sway, speed] = Array.from({ length: 7 }, () => new Float32Array(count));
  const values = new Float32Array(count * 4);
  const reach = Math.max(70, Math.max(width, height) * 0.06);
  let moving = false;
  return {
    columns, lines, values, reach,
    get moving() { return moving; },
    step(seconds, hand) {
      if (!moving && !hand.touches) return;
      const parts = Math.max(1, Math.ceil(seconds / 0.008));
      const dt = seconds / parts;
      const sweep = [hand.vx, hand.vy].map(speed => Math.max(-1, Math.min(1, speed / 900)));
      const quick = Math.min(1, Math.hypot(hand.vx, hand.vy) / 500);
      const quiet = Math.exp(-calm * dt);
      let most = 0;
      for (let part = 0; part < parts; part++) {
        for (let line = 0, i = 0; line < lines; line++) {
          const down = ((line + 0.5) * grain - hand.y) / reach;
          for (let column = 0; column < columns; column++, i++) {
            let pull = spring;
            let toX = 0;
            let toY = 0;
            let toSway = 0;
            let pullSway = bough.spring;
            const over = ((column + 0.5) * grain - hand.x) / reach;
            const far = hand.touches ? over * over + down * down : 1;
            if (far < 1) {
              const close = (1 - far) ** 2;
              const away = close / (Math.sqrt(far) + 0.2);
              toX = over * away * 1.1 + sweep[0] * close;
              toY = down * away * 0.8 + sweep[1] * close;
              pull += 420 * close;
              stir[i] = Math.max(stir[i], close * quick);
              // Softly, because dense twigs that are pushed apart would leave a smear.
              toSway = (over + sweep[0] * 0.7) * close;
              pullSway += 120 * close;
            }
            speed[i] += ((toSway - sway[i]) * pullSway - speed[i] * bough.drag) * dt;
            sway[i] += speed[i] * dt;
            stir[i] *= quiet;
            vx[i] += ((toX - x[i]) * pull - vx[i] * drag) * dt;
            vy[i] += ((toY - y[i]) * pull - vy[i] * drag) * dt;
            x[i] += vx[i] * dt;
            y[i] += vy[i] * dt;
          }
        }
      }
      for (let i = 0; i < count; i++) {
        values[i * 4] = x[i];
        values[i * 4 + 1] = y[i];
        values[i * 4 + 2] = stir[i];
        values[i * 4 + 3] = sway[i];
        most = Math.max(most, stir[i] * 0.05, Math.abs(sway[i]), Math.abs(speed[i]) * 0.1, Math.abs(x[i]), Math.abs(y[i]), Math.abs(vx[i]) * 0.1, Math.abs(vy[i]) * 0.1);
      }
      moving = most > rest;
      if (!moving) for (const part of [x, y, vx, vy, stir, sway, speed, values]) part.fill(0);
    },
  };
}

export function startBreeze(stage, under, film, signal) {
  const canvas = document.createElement('canvas');
  canvas.className = 'breeze';
  canvas.setAttribute('aria-hidden', 'true');
  // Without a graphics chip it would take the time that the page needs for everything else.
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return { draw: () => false, hide() {}, measure() {} };
  under.after(canvas);

  const program = (text, points = corner) => {
    const made = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, points], [gl.FRAGMENT_SHADER, text]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
    }
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) console.warn('The grass stands still:', gl.getProgramInfoLog(made));
    return { made, at: name => gl.getUniformLocation(made, name) };
  };
  const texture = (wrap = gl.CLAMP_TO_EDGE, small = gl.LINEAR) => {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    for (const [name, value] of [[gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap], [gl.TEXTURE_MIN_FILTER, small], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    return made;
  };
  const fill = (to, picture) => {
    gl.bindTexture(gl.TEXTURE_2D, to);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  };

  const view = program(scene);
  const opener = program(unpack);
  const names = ['still', 'bend', 'field', 'letters', 'sky'];
  const layers = Object.fromEntries(names.map(name => [name, texture(gl.CLAMP_TO_EDGE, name === 'bend' ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)]));
  const at = Object.fromEntries(['size', 'film', 'grain', 'box', 'lamp', 'pool', 'sharp', 'time', 'strength', 'named'].map(name => [name, view.at(name)]));
  gl.useProgram(view.made);
  names.forEach((name, i) => gl.uniform1i(view.at(name), i));

  const falling = program(petal, fallen);
  const wind = Object.fromEntries(['size', 'film', 'box', 'wide'].map(name => [name, falling.at(name)]));
  const ways = gl.createVertexArray();
  gl.bindVertexArray(ways);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  for (const [name, parts, start] of [['leaf', 4, 0], ['home', 2, 16]]) {
    const place = gl.getAttribLocation(falling.made, name);
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, parts, gl.FLOAT, false, 24, start);
  }
  gl.bindVertexArray(null);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  let loose = []; // the leaves that fly at the moment
  let fell = -Infinity;
  let crowns = null; // where leaves hang, coarse

  const helpers = new Map(); // one for each place where the camera stands
  let lost = false;
  let loaded = null; // whose picture is on the card
  let written = null;
  let sharp = 1;
  let field = null;
  let shown = false;
  let since = 0;
  let before = 0;
  let slow = 0;
  let pause = 0; // until then a busy computer gets the still picture
  const hand = { x: 0, y: 0, vx: 0, vy: 0, touches: false, seen: 0 };

  function helperOf(number) {
    if (!helpers.has(number)) {
      helpers.set(number, null);
      fetch(`/ride/${film.name}/bend-${String(number).padStart(4, '0')}.webp`, { signal })
        .then(answer => (answer.ok ? answer.blob() : Promise.reject(new Error(answer.status))))
        .then(file => createImageBitmap(file, { colorSpaceConversion: 'none' }))
        .then(picture => { helpers.set(number, picture); film.changed(); })
        .catch(() => {}); // then the grass stands still
    }
    return helpers.get(number);
  }

  function load(number, helper, still) {
    fill(layers.still, still);
    loose = [];
    const small = new OffscreenCanvas(cells, Math.round(cells * helper.height / 2 / helper.width)).getContext('2d', { willReadFrequently: true });
    small.drawImage(helper, 0, 0, helper.width, helper.height / 2, 0, 0, small.canvas.width, small.canvas.height);
    crowns = small.getImageData(0, 0, small.canvas.width, small.canvas.height);
    const packed = texture();
    fill(packed, helper);
    const [width, height] = [helper.width, helper.height / 2];
    gl.bindTexture(gl.TEXTURE_2D, layers.bend);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, layers.bend, 0);
    gl.viewport(0, 0, width, height);
    gl.useProgram(opener.made);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, packed);
    gl.uniform1i(opener.at('helper'), 0);
    gl.uniform2f(opener.at('size'), width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    gl.deleteTexture(packed);
    gl.bindTexture(gl.TEXTURE_2D, layers.bend);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(view.made);
    gl.uniform2f(at.film, film.set.width, film.set.height);
    gl.uniform2f(at.grain, still.width, still.height);
    loaded = { number, still };
  }

  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; hide(); }, { signal });
  signal.addEventListener('abort', () => {
    for (const helper of helpers.values()) helper?.close();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
  });

  const reach = (x, y, time) => {
    const { left, top } = stage.getBoundingClientRect();
    const seconds = Math.max(0.004, (time - hand.seen) / 1000);
    const fresh = !hand.touches || seconds > 0.2;
    const [nowX, nowY] = [x - left, y - top];
    const mix = 1 - Math.exp(-seconds / 0.04);
    hand.vx = fresh ? 0 : hand.vx + ((nowX - hand.x) / seconds - hand.vx) * mix;
    hand.vy = fresh ? 0 : hand.vy + ((nowY - hand.y) / seconds - hand.vy) * mix;
    Object.assign(hand, { x: nowX, y: nowY, seen: time, touches: true });
  };
  const leave = () => { hand.touches = false; };
  addEventListener('pointermove', event => event.pointerType !== 'touch' && reach(event.clientX, event.clientY, event.timeStamp), { passive: true, signal });
  document.documentElement.addEventListener('pointerleave', leave, { signal });
  for (const type of ['touchstart', 'touchmove']) addEventListener(type, event => reach(event.touches[0].clientX, event.touches[0].clientY, event.timeStamp), { passive: true, signal });
  for (const type of ['touchend', 'touchcancel']) addEventListener(type, leave, { passive: true, signal });

  // Only where the pointer goes through a tree quickly, and not again for a while.
  function shake(time, box) {
    if (!hand.touches || time - fell < 4000 || Math.hypot(hand.vx, hand.vy) < 700) return;
    const { width, height } = film.set;
    for (let tries = 0; tries < 24 && loose.length < 5; tries++) {
      const [turn, far] = [Math.random() * 2 * Math.PI, Math.random() * field.reach * 0.7];
      const [x, y] = [(hand.x + Math.cos(turn) * far - box.x) / box.scale, (hand.y + Math.sin(turn) * far - box.y) / box.scale];
      const cell = Math.floor(y / height * crowns.height) * crowns.width + Math.floor(x / width * crowns.width);
      if (x < 0 || y < 0 || x >= width || y >= height || crowns.data[cell * 4] > 108) continue;
      loose.push({ x, y, turn, born: time + Math.random() * 500, drift: 22 + 20 * Math.random(), fall: 9 + 8 * Math.random() });
    }
    if (loose.length) fell = time;
  }
  function letFly(time, box) {
    loose = loose.filter(({ born }) => time - born < flight * 1000);
    if (!loose.length) return;
    const now = loose.flatMap(({ x, y, turn, born, drift, fall }) => {
      const t = Math.max(0, time - born) / 1000;
      const swing = Math.sin(t * 2.6 + turn) - Math.sin(turn);
      return [x + drift * t + 7 * swing, y + fall * t + 1.5 * fall * t * t / flight + 2 * Math.cos(t * 5.2 + turn) - 2 * Math.cos(turn), turn + t * 3, Math.min(1, t * 8, (flight - t) * 1.2), x, y];
    });
    gl.useProgram(falling.made);
    gl.bindVertexArray(ways);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(now), gl.DYNAMIC_DRAW);
    gl.uniform2f(wind.size, canvas.width / sharp, canvas.height / sharp);
    gl.uniform2f(wind.film, film.set.width, film.set.height);
    gl.uniform3f(wind.box, box.x, box.y, box.scale);
    gl.uniform1f(wind.wide, film.set.height / 220 * box.scale * sharp);
    gl.enable(gl.BLEND);
    gl.drawArrays(gl.POINTS, 0, loose.length);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    gl.useProgram(view.made);
  }

  function hide() {
    if (!shown) return;
    shown = false;
    since = 0;
    delete canvas.dataset.on;
  }

  return {
    hide,
    measure(width, height, sharpness) {
      sharp = sharpness;
      canvas.width = under.width;
      canvas.height = under.height;
      field = plough(width, height);
      gl.bindTexture(gl.TEXTURE_2D, layers.field);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, field.columns, field.lines, 0, gl.RGBA, gl.FLOAT, field.values);
      written = null;
    },
    // Answers whether it covers the canvas below. Number: where the camera stands. Name: the letters and the mask of the sky, if the name is in view.
    draw(time, { number, still, box, light, pool, name }) {
      const helper = film.set.bends?.includes(number) && !lost && time > pause ? helperOf(number) : null;
      if (!helper || !still || !field) { hide(); return false; }
      if (loaded?.number !== number || loaded.still !== still) { load(number, helper, still); hide(); }
      since ||= time;
      const seconds = before ? Math.min(0.1, (time - before) / 1000) : 1 / 60;
      const lively = field.moving || hand.touches;
      if (shown && !lively && time - before < 15) return true; // sixty times a second is enough for the wind
      slow = shown && time - before > 40 && time - before < 400 ? slow + 1 : Math.max(0, slow - 1);
      before = time;
      if (slow > 40) {
        slow = 0;
        pause = time + 10000;
        setTimeout(() => signal.aborted || film.changed(), 10100);
      }
      if (time - hand.seen > 60) hand.vx = hand.vy = 0;
      field.step(seconds, hand);
      shake(time, box);

      if (name && written !== name.version) {
        written = name.version;
        fill(layers.letters, name.letters);
        fill(layers.sky, name.sky);
      }
      names.forEach((layer, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, layers[layer]); });
      gl.activeTexture(gl.TEXTURE2);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, field.columns, field.lines, gl.RGBA, gl.FLOAT, field.values);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(at.size, canvas.width / sharp, canvas.height / sharp);
      gl.uniform3f(at.box, box.x, box.y, box.scale);
      gl.uniform3f(at.lamp, light.x, light.y, light.power);
      gl.uniform3f(at.pool, pool.x, pool.y, pool.radius);
      gl.uniform1f(at.sharp, sharp);
      gl.uniform1f(at.time, time / 1000 % 3600);
      const share = Math.min(1, (time - since) / 1000 / fadeIn);
      gl.uniform1f(at.strength, share * share * (3 - 2 * share));
      gl.uniform1f(at.named, name ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      letFly(time, box);
      if (!shown) { shown = true; canvas.dataset.on = ''; }
      return true;
    },
  };
}
