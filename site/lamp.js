// The lamp of the bicycle. It follows the mouse or the finger, a little late, because it has weight.
const flat = 0.5; // the pool of light seen from the saddle
const haste = 9; // in a second. Counted in time, because one screen shows 60 pictures a second and another one 360

export function startLamp(stage, changed, signal) {
  const lamp = { x: -0.15, y: 0.3 };
  const goal = { x: 0.5, y: 0.34 };
  let power = 1;
  let running = false;
  let before = 0;

  function move(now) {
    if (signal.aborted) return;
    const dx = goal.x - lamp.x;
    const dy = goal.y - lamp.y;
    running = Math.abs(dx) + Math.abs(dy) > 0.001;
    if (running) {
      const share = 1 - Math.exp(-haste * Math.min(0.1, before ? (now - before) / 1000 : 1 / 60));
      lamp.x += dx * share;
      lamp.y += dy * share;
      requestAnimationFrame(move);
    }
    before = running ? now : 0;
    changed();
  }
  function lookAt(x, y) {
    goal.x = x / stage.clientWidth;
    goal.y = y / stage.clientHeight;
    if (running) return;
    running = true;
    requestAnimationFrame(move);
  }
  addEventListener('pointermove', event => event.pointerType !== 'touch' && lookAt(event.clientX, event.clientY), { passive: true, signal });
  addEventListener('touchmove', ({ touches: [finger] }) => lookAt(finger.clientX, finger.clientY), { passive: true, signal });
  setTimeout(() => { if (!running) requestAnimationFrame(move); }, 300);

  return {
    at(strength) {
      power = Math.max(0, strength);
      return { x: lamp.x * stage.clientWidth, y: lamp.y * stage.clientHeight, power };
    },
    // A flat pool of light on the ground. It makes bright things brighter and leaves black as it is,
    // so only what is really there comes out of the dark. The sky stays dark, and a lamp held up shines far ahead.
    pool({ x, y }, width, horizon) {
      const radius = Math.max(width * 0.3, 260);
      return { x, y: Math.max(y, horizon + radius * flat * 0.72), radius };
    },
    shine(context, light, width, horizon) {
      const { power } = light;
      if (power <= 0) return;
      const { x, y, radius } = this.pool(light, width, horizon);
      const beam = context.createRadialGradient(0, 0, 0, 0, 0, radius);
      beam.addColorStop(0, `rgb(255 240 214 / ${0.95 * power})`);
      beam.addColorStop(0.35, `rgb(255 236 204 / ${0.6 * power})`);
      beam.addColorStop(0.7, `rgb(255 232 196 / ${0.16 * power})`);
      beam.addColorStop(1, 'rgb(255 232 196 / 0)');
      context.save();
      context.translate(x, y);
      context.scale(1, flat);
      context.globalCompositeOperation = 'overlay';
      context.fillStyle = beam;
      context.fillRect(-radius, -radius, radius * 2, radius * 2);
      context.restore();
    },
  };
}