// For the recorder with its own clock. Chance follows a fixed row of numbers here, so the throw before the video
// and the last one in it land alike: it ends where it begins. What the dice show is still up to their fall.
const LOOP = Number(process.env.LOOP ?? 3); // the throw at both ends
const ROW = Number(process.env.ROW ?? 6);   // the two throws by hand
const START = [0.62, 0.62];

const place = (page, [x, y]) => { const { width, height } = page.viewportSize(); return [width * x, height * y]; };
const useChance = (page, number) => page.evaluate(n => window.useChance(n), number);

async function landed({ page, wait }) {
  while (!(await page.locator('#round').textContent()).includes('threw')) await wait(100);
  if (process.env.SHOW) console.log(await page.locator('#round').textContent());
}

// The dice are thrown by the mouse like by a hand.
async function throwByHand(tools, fromX, toX) {
  const { page, moveTo, wait } = tools;
  await moveTo(...place(page, [fromX, 0.56]), 500);
  await page.mouse.down();
  await wait(66);
  for (let t = 0; t < 0.95; t += 1 / 30) {
    await moveTo(...place(page, [fromX + 0.07 * Math.sin(t * 21), 0.52 + 0.04 * Math.cos(t * 17)]), 33);
  }
  await moveTo(...place(page, [toX, 0.3]), 170);
  await page.mouse.up();
  await wait(100);
  await landed(tools);
  await wait(1900);
}

async function throwByButton(tools, ms) {
  await useChance(tools.page, LOOP);
  await tools.click('.roll', ms);
  await tools.wait(100);
  await landed(tools);
}

export default {
  url: 'https://krrish41.github.io/the-dice-game/',
  viewport: { width: 960, height: 600 },
  poster: 4.6,

  init: () => {
    let state = 1;
    window.useChance = number => { state = number * 7919; };
    Math.random = () => { // mulberry32
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  async prepare(tools) {
    await tools.page.locator('body[data-ready]').waitFor();
    await tools.wait(4000);
    await throwByButton(tools, 100);
    await tools.moveTo(...place(tools.page, START), 100);
    await tools.wait(3000);
    await useChance(tools.page, ROW);
  },

  steps: [
    {
      cue: 'Grab the dice, shake them and throw',
      async run(tools) {
        await tools.wait(500);
        await throwByHand(tools, 0.62, 0.36);
      },
    },
    { cue: 'The higher number takes the whole table', run: tools => throwByHand(tools, 0.36, 0.64) },
    {
      cue: 'Or let the button throw',
      async run(tools) {
        await throwByButton(tools, 700);
        await tools.moveTo(...place(tools.page, START), 800);
        await tools.wait(1300);
      },
    },
  ],
};
