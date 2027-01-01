// Section ranking: the sheets of a card index rise for a question and fly into the list, a second question is typed, and the
// best sheet is taken out. Everything is the real page, and a camera moves over it, so that it can be seen from afar.
// It ends with the question and the view it starts with, so it can run in a circle.
// The language model runs in the browser and is loaded before the recording.
const WIDTH = 1280;
const HEIGHT = 800;
const QUESTION = 'Check an AI system for discrimination';

// Where the camera looks: the middle of the picture on the page, and how much larger it is. Close to the index, the words
// beside it fade out, because half of them would be cut off.
const INDEX = { x: 624, y: 290, scale: 2.25, alone: true };
const PAGE = { x: WIDTH / 2, y: HEIGHT / 2, scale: 1 };
const FORM = { x: 205, y: 560, scale: 2.1 };
const CORNER = [WIDTH - 1, HEIGHT - 1]; // the pointer waits where nobody sees it

const place = ({ x, y, scale }) => {
  const shift = (middle, side) => Math.min(0, Math.max(side - side * scale, side / 2 - middle * scale));
  return `matrix(${scale}, 0, 0, ${scale}, ${shift(x, WIDTH)}, ${shift(y, HEIGHT)})`;
};
const WORDS = 'h1, .lead';
const look = (page, view, duration) => page.evaluate(({ transform, opacity, words, duration }) => {
  const from = getComputedStyle(document.body).transform;
  const how = { duration, easing: 'cubic-bezier(0.6, 0, 0.3, 1)', fill: 'forwards' };
  document.body.animate([{ transform: from }, { transform }], how);
  for (const word of document.querySelectorAll(words)) word.animate([{ opacity: getComputedStyle(word).opacity }, { opacity }], how);
}, { transform: place(view), opacity: view.alone ? 0 : 1, words: WORDS, duration });

const example = page => page.evaluate(() => document.querySelector('#examples button[aria-label^="Keep passwords"]').click());
const isThere = (page, question) => page.evaluate(asked => document.getElementById('asked').textContent === asked
  && !document.querySelector('#sections .waiting') && document.querySelectorAll('#sections li').length > 0, question);

export default {
  url: process.env.SECTION_RANKING ?? 'https://krrish41.github.io/adobe_1b/',
  viewport: { width: WIDTH, height: HEIGHT },
  poster: 2.35,
  quality: { h264: 27, av1: 42 }, // the camera moves the whole picture, that needs room

  // The scene stays sharp when the camera is close.
  init: () => { Object.defineProperty(window, 'devicePixelRatio', { get: () => 1.75 }); },

  async prepare({ page, moveTo, wait }) {
    const until = async (question) => {
      for (let tries = 0; !await isThere(page, question); tries += 1) {
        if (tries > 1200) throw new Error(`no answer to: ${question}`);
        await wait(100); // for a recorder with its own clock
        await page.waitForTimeout(50); // and for the model, which needs real time
      }
    };
    while (!await page.locator('#sections li').count()) await wait(100);
    await moveTo(...CORNER, 50);
    await example(page);
    await until('Keep passwords and keys out of container images');
    await page.fill('#task', QUESTION);
    await page.evaluate(() => document.getElementById('rank').click());
    await until(QUESTION);
    await page.evaluate(() => {
      document.activeElement.blur();
      document.body.style.transformOrigin = '0 0';
    });
    await look(page, INDEX, 100);
    await wait(300);
    await moveTo(CORNER[0] - 1, CORNER[1], 50);
    await moveTo(...CORNER, 50);
    await wait(3000);
  },

  steps: [
    {
      cue: 'Each sheet is a section. The closer to the question, the higher it rises',
      async run({ page, wait }) {
        await example(page);
        await wait(1300);
        await look(page, PAGE, 1300);
        await wait(2900);
      },
    },
    {
      cue: 'Another question, in own words',
      async run({ page, moveTo, click, wait }) {
        await look(page, FORM, 1000);
        await wait(300);
        await moveTo(900, 300, 700);
        await click('#task', 400);
        await page.locator('#task').selectText();
        for (const letter of QUESTION) {
          await page.keyboard.press(letter === ' ' ? 'Space' : letter);
          await wait(40);
        }
        await wait(250);
        await click('#rank', 450);
      },
    },
    {
      cue: 'A language model in the browser compares the meaning. Nothing is uploaded',
      async run({ page, moveTo, wait }) {
        await look(page, INDEX, 1000);
        await moveTo(...CORNER, 1200); // longer than the camera needs: the index leans towards the pointer, at the end as at the beginning
        for (let tries = 0; tries < 40 && !await isThere(page, QUESTION); tries += 1) await wait(100);
        await wait(200);
      },
    },
    {
      cue: 'A click takes the best sheet out, and the whole section can be read',
      async run({ page, wait }) {
        await page.evaluate(() => document.querySelector('#sections li .more button').click());
        await wait(2400);
        await page.keyboard.press('Escape');
        await wait(1500);
      },
    },
  ],
};
