// PDF outline: sheet after sheet rolls off a guide, and its headings fly into the outline. A click opens a page again, then the
// guide starts from the front. Everything is the real page, and a camera moves over it, so that it can be seen from afar.
// It ends with the picture it starts with, so it can run in a circle.
// For the recorder with a clock of its own: with the real clock, the end would miss the beginning.
const WIDTH = 1280;
const HEIGHT = 800;
const HEADING = '3.2.3 Resource Portal-Based Deployment'; // it has just landed then, and its page has a drawing

// Where the camera looks: the middle of the picture on the page, and how much larger it is. Close to the sheets, the words
// beside them fade out, because half of them would be cut off.
const SHEETS = { x: 846, y: 390, scale: 1.56, alone: true };
const PAGE = { x: WIDTH / 2, y: HEIGHT / 2, scale: 1 };
const CORNER = [WIDTH - 1, HEIGHT - 1]; // the pointer waits where nobody sees it
const FIRST_PICTURE = 3900; // so long after the first page has been laid down, several sheets and headings are on their way

const place = ({ x, y, scale }) => {
  const shift = (middle, side) => Math.min(0, Math.max(side - side * scale, side / 2 - middle * scale));
  return `matrix(${scale}, 0, 0, ${scale}, ${shift(x, WIDTH)}, ${shift(y, HEIGHT)})`;
};
const WORDS = '.headline, .lead, header.bar a';
const look = (page, view, duration) => page.evaluate(({ transform, opacity, words, duration }) => {
  const from = getComputedStyle(document.body).transform;
  const how = { duration, easing: 'cubic-bezier(0.6, 0, 0.3, 1)', fill: 'forwards' };
  document.body.animate([{ transform: from }, { transform }], how);
  for (const word of document.querySelectorAll(words)) word.animate([{ opacity: getComputedStyle(word).opacity }, { opacity }], how);
}, { transform: place(view), opacity: view.alone ? 0 : 1, words: WORDS, duration });

const openHeading = page => page.evaluate((heading) => {
  [...document.querySelectorAll('#outline button')].find(({ firstChild }) => firstChild.textContent === heading).click();
}, HEADING);
const playAgain = page => page.evaluate(() => document.getElementById('again').click());
const text = (page, id) => page.evaluate((id) => document.getElementById(id).textContent, id);

export default {
  url: process.env.PDF_OUTLINE ?? 'https://krrish41.github.io/PDF_Processing_Solution/',
  viewport: { width: WIDTH, height: HEIGHT },
  poster: 1,
  quality: { h264: 27, av1: 42 }, // the camera moves the whole picture, that needs room

  init: () => {
    // The scene stays sharp when the camera is close.
    Object.defineProperty(window, 'devicePixelRatio', { get: () => 1.5 });
    // The page asks where its parts are, to let the headings land there. It gets the places without the camera.
    const measure = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      const box = measure.call(this);
      const { a: scale, e: x, f: y } = new DOMMatrix(getComputedStyle(document.body).transform);
      return new DOMRect((box.x - x) / scale, (box.y - y) / scale, box.width / scale, box.height / scale);
    };
  },

  async prepare({ page, moveTo, wait }) {
    // The pictures of the pages and the reader need real time, and the recorder's clock stands still in it.
    const pass = async (ms) => {
      for (let passed = 0; passed < ms; passed += 1000 / 30) {
        await wait(1000 / 30);
        await page.waitForTimeout(25);
      }
    };
    const until = async (id, words) => {
      for (let tries = 0; !(await text(page, id)).startsWith(words); tries += 1) {
        if (tries > 1200) throw new Error(`#${id} never became: ${words}`);
        await pass(30);
      }
    };
    await until('page-number', 'Page 3 of');
    await pass(3000);
    await page.evaluate(() => { document.body.style.transformOrigin = '0 0'; });
    await moveTo(...CORNER);
    await openHeading(page);
    await pass(6000); // the reader starts and draws the page sharper
    await look(page, SHEETS, 100);
    await pass(1500);
    await playAgain(page);
    await until('page-number', 'Page 3 of');
    await pass(FIRST_PICTURE);
  },

  steps: [
    {
      cue: 'Sheet after sheet rolls off a guide of 59 pages, and its headings fly into the outline',
      run: ({ wait }) => wait(4200),
    },
    {
      cue: 'A PDF of your own is read in the browser as well, and not uploaded',
      async run({ page, moveTo, wait }) {
        await look(page, PAGE, 1300);
        await wait(3400);
        await moveTo(880, 700, 500);
      },
    },
    {
      cue: 'A click on an entry opens its page, and the heading stands above it',
      async run({ page, moveTo, point, wait }) {
        const entry = page.locator('#outline button', { hasText: HEADING });
        await point(entry, 700);
        for (let i = 0; i < 3; i += 1) await point(entry, 34); // the outline is still moving
        await page.mouse.down();
        await page.mouse.up();
        if (!await entry.evaluate(button => button.hasAttribute('aria-current'))) throw new Error('the click missed the entry');
        await wait(250);
        await look(page, SHEETS, 1200);
        await wait(300);
        await moveTo(...CORNER, 1200);
        await wait(600);
      },
    },
    {
      cue: 'What stands out is a heading: larger, bold, another font or a number in front',
      async run({ page, wait }) {
        await playAgain(page);
        for (let tries = 0; !(await text(page, 'page-number')).startsWith('Page 3 of'); tries += 1) {
          if (tries > 60) throw new Error('the guide did not start again');
          await wait(1000 / 30);
        }
        await wait(FIRST_PICTURE);
      },
    },
  ],
};
