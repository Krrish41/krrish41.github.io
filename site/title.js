// The name in the sky, behind the hills and the trees. The canvas draws the letters of the <h1> where the page has put them,
// cut out with the mask of the sky for the same picture, and lit by the lamp like a road sign.
const masks = { wide: 31, tall: 16 }; // so many of the first pictures have a mask

export function startTitle(intro, view, set, changed, signal) {
  const heading = intro.querySelector('h1');
  const layer = document.createElement('canvas');
  const context = layer.getContext('2d');
  const skies = new Map();
  let lines = [];
  let font = '';
  let spacing = '0px';
  let sharp = 1;
  let width = 0;

  const loadSky = n => fetch(`/ride/sky/${view}/${String(n).padStart(4, '0')}.webp`, { signal })
    .then(answer => (answer.ok ? answer.blob() : Promise.reject(new Error(answer.status))))
    .then(createImageBitmap)
    .then(sky => { skies.set(n, sky); intro.setAttribute('data-drawn', ''); changed(); });
  loadSky(0).then(() => addEventListener('scroll', () => {
    for (let n = 1; n < masks[view]; n++) loadSky(n).catch(() => {});
  }, { once: true, passive: true, signal })).catch(() => {});
  document.fonts.ready.then(() => { if (!signal.aborted) { read(); changed(); } });

  function read() {
    const { top, left } = intro.getBoundingClientRect();
    const style = getComputedStyle(heading);
    font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    spacing = style.letterSpacing;
    context.font = font;
    lines = [...heading.querySelectorAll('span')].map(span => {
      const box = span.getBoundingClientRect();
      const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = context.measureText('K');
      return { text: span.textContent, x: box.left - left, y: box.top - top + (box.height - up - down) / 2 + up };
    });
  }

  return {
    ready: () => skies.size,
    measure(canvas, sharpness) {
      sharp = sharpness;
      width = canvas.width / sharp;
      layer.width = canvas.width;
      layer.height = canvas.height;
      read();
    },
    draw(target, { picture, gone, light, box }) {
      if (!skies.size) return;
      const n = [...skies.keys()].reduce((a, b) => (Math.abs(a - picture) <= Math.abs(b - picture) ? a : b));
      const height = layer.height / sharp;
      const zoom = 1 + gone * gone * 0.35;
      const horizon = box.y + set.height * 0.42 * box.scale;

      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalCompositeOperation = 'copy';
      context.fillStyle = 'transparent';
      context.fillRect(0, 0, layer.width, layer.height);
      context.globalCompositeOperation = 'source-over';
      context.setTransform(sharp * zoom, 0, 0, sharp * zoom, sharp * (1 - zoom) * width / 2, sharp * (1 - zoom) * horizon);
      const shine = context.createRadialGradient(light.x, light.y, 0, light.x, light.y, Math.max(width, height) * 0.34);
      shine.addColorStop(0, '#fffaf0');
      shine.addColorStop(0.35, '#f1f3f8');
      shine.addColorStop(1, '#8fa3c4');
      context.fillStyle = shine;
      context.font = font;
      context.letterSpacing = spacing;
      for (const { text, x, y } of lines) context.fillText(text, x, y);
      context.setTransform(sharp, 0, 0, sharp, 0, 0);
      context.globalCompositeOperation = 'destination-in';
      context.drawImage(skies.get(n), box.x, box.y, set.width * box.scale, set.height * box.scale);

      target.globalAlpha = 1 - gone ** 1.5;
      target.drawImage(layer, 0, 0, width, height);
      target.globalAlpha = 1;
    },
  };
}