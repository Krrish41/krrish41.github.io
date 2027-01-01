// It ends where it begins: with the composition of 1929, and the pointer at the same place.
const START = [600, 560];

// A place on the painting. x and y are its own units, the painting is 748 wide and high.
async function placeOn(page, x, y) {
  const box = await page.locator('.container').boundingBox();
  return [box.x + (box.width * x) / 748, box.y + (box.height * y) / 748];
}

// Grabs a line and swings it through some places. The ends follow later than the hand, so it bends each time.
async function pull({ page, moveTo, wait }, from, places) {
  await moveTo(...await placeOn(page, ...from), 600);
  await wait(120);
  await page.mouse.down();
  for (const [x, y, ms] of places) await moveTo(...await placeOn(page, x, y), ms);
  await wait(250);
  await page.mouse.up();
}

export default {
  url: 'https://krrish41.github.io/Mondrian-Project/',
  viewport: { width: 1120, height: 700 },
  poster: 1.55, // the line is bent
  quality: { h264: 27, av1: 41, still: 50 }, // the brush strokes make large files

  async prepare({ page, moveTo, wait }) {
    await page.locator('.drawn').waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await moveTo(...await placeOn(page, ...START), 100);
    await wait(5000); // the picture paints itself
  },

  steps: [
    {
      cue: 'The black lines give way like rubber bands',
      async run(tools) {
        await tools.wait(500);
        await pull(tools, [324.5, 210], [[505, 230, 330], [270, 215, 480], [470, 225, 420]]);
        await tools.wait(400);
        await pull(tools, [200, 418.5], [[230, 270, 330], [220, 400, 380], [225, 310, 300]]);
        await tools.wait(400);
      },
    },
    {
      cue: 'A click paints an area over',
      async run({ page, moveTo, wait }) {
        await moveTo(...await placeOn(page, 190, 150), 500);
        await page.mouse.down();
        await wait(60);
        await page.mouse.up();
        await wait(1900);
      },
    },
    {
      cue: 'New composition: another picture after the same rules',
      async run({ page, click, moveTo, wait }) {
        await click('#new', 700);
        await moveTo(...await placeOn(page, 250, 260), 900); // the light follows the pointer
        await wait(2200);
      },
    },
    {
      cue: 'And back to Mondrian\'s Composition No. III from 1929',
      async run({ page, click, moveTo, wait }) {
        await click('#back', 700);
        await moveTo(...await placeOn(page, ...START), 1100);
        await wait(2400);
      },
    },
  ],
};
