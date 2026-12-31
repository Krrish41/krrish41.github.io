// PDF outline: the headings of a guide fly into the outline, then a second PDF is dropped into the page.
// The engine is the real one, it reads the file in the browser. Only the picture of the file at the pointer is drawn here,
// because a headless browser has no desktop that a file could come from.
const NAME = 'Cybersecurity Framework 2.0.pdf';
const SOURCE = 'https://raw.githubusercontent.com/Krrish41/adobe_1b/master/documents/NIST.CSWP.29.pdf';

function carryFile(name) {
  const file = document.createElement('div');
  file.innerHTML = '<svg width="58" height="72" viewBox="0 0 58 72"><path d="M3 1h36l16 16v52a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z" fill="#fff" stroke="#8a94a3"/><path d="M39 1v14a2 2 0 0 0 2 2h14z" fill="#dfe4ea" stroke="#8a94a3"/><path d="M10 28h32M10 36h37M10 44h29" stroke="#b9c1cc" stroke-width="3"/><path d="M1 51h56v13H1z" fill="#c9302c"/><text x="29" y="61.5" text-anchor="middle" font-family="Arial" font-weight="700" font-size="11" fill="#fff">PDF</text></svg>';
  const label = document.createElement('div');
  label.textContent = name;
  label.style.cssText = 'margin-top:4px;padding:2px 8px;border-radius:4px;background:#1d2b40;color:#fff;font:15px/1.3 "Segoe UI",sans-serif;white-space:nowrap';
  file.append(label);
  file.style.cssText = 'position:fixed;left:14px;top:18px;z-index:2147483646;pointer-events:none;opacity:0;transition:opacity .2s;filter:drop-shadow(0 8px 14px rgb(0 0 0 / .45))';
  addEventListener('mousemove', (event) => { file.style.transform = `translate(${event.clientX}px,${event.clientY}px)`; }, { capture: true, passive: true });
  document.documentElement.append(file);
  window.carried = file;
}

const drag = (page, type) => page.evaluate((type) => {
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(window.ownFile);
  window.carried.style.opacity = type === 'drop' ? 0 : 1;
  document.body.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
}, type);

const state = (page, name) => page.waitForFunction((name) => document.body.dataset.state === name, name, { timeout: 60_000 });

export default {
  url: 'https://krrish41.github.io/PDF_Processing_Solution/',
  viewport: { width: 1088, height: 680 },
  poster: 0.6,

  async prepare({ page, moveTo }) {
    const bytes = Buffer.from(await (await fetch(SOURCE)).arrayBuffer()).toString('base64');
    await page.evaluate(({ bytes, name }) => {
      window.ownFile = new File([Uint8Array.from(atob(bytes), (letter) => letter.charCodeAt(0))], name, { type: 'application/pdf' });
    }, { bytes, name: NAME });
    await page.evaluate(carryFile, NAME);
    // The first file loads the reader, about 10 MB. That wait is not part of the recording.
    await drag(page, 'dragenter');
    await drag(page, 'drop');
    await state(page, 'result');
    await page.evaluate(() => document.getElementById('back').click());
    await page.waitForSelector('#again:not([hidden])', { state: 'attached' });
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(1500);
    await moveTo(300, 660, 50);
    await page.evaluate(() => document.getElementById('again').click());
    await page.waitForSelector('#outline .fresh', { state: 'attached' });
  },

  steps: [
    {
      cue: 'A strip of light passes over a guide of 59 pages, and its headings fly into the outline',
      run: ({ wait }) => wait(3800),
    },
    {
      cue: 'Another PDF is dropped into the page. It is read in the browser and not uploaded',
      async run({ page, moveTo, wait }) {
        await drag(page, 'dragenter');
        await moveTo(560, 330, 900);
        await wait(150);
        await drag(page, 'drop');
        await state(page, 'result');
      },
    },
    {
      cue: 'Its headings, with level and page number',
      async run({ page, moveTo }) {
        await moveTo(210, 330, 900);
        await page.waitForSelector('#again:not([hidden])', { timeout: 30_000 });
      },
    },
    {
      cue: 'The outline is ready, and a click opens the page of a heading',
      async run({ page, point, wait }) {
        const entry = page.locator('#outline button', { hasText: '3.1. CSF Profiles' });
        await entry.evaluate((button) => {
          const list = document.getElementById('outline');
          list.scrollTo({ top: button.parentElement.offsetTop - list.clientHeight * 0.4, behavior: 'smooth' });
        });
        await wait(500);
        await point(entry, 700);
        await page.mouse.down();
        await page.mouse.up();
        await wait(3000);
      },
    },
  ],
};
