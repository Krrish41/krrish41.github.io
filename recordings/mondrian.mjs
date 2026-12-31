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
  poster: 4.25, // the line is bent

  // The picture paints itself when the page opens. This loads it once more and holds it until the recording runs.
  async prepare({ page }) {
    await page.addInitScript(() => {
      const next = window.requestAnimationFrame.bind(window);
      const waiting = [];
      window.requestAnimationFrame = draw => (waiting.isOpen ? next(draw) : waiting.push(draw));
      window.letItPaint = () => { waiting.isOpen = true; waiting.forEach(draw => next(draw)); };
    });
    await page.reload({ waitUntil: 'load' });
    await page.locator('.drawn').waitFor();
    await page.evaluate(() => document.fonts.ready);
  },

  steps: [
    {
      cue: 'Mondrian\'s Composition No. III from 1929 paints itself',
      async run({ page, wait }) {
        await page.evaluate(() => window.letItPaint());
        await wait(3200);
      },
    },
    {
      cue: 'The black lines give way like rubber bands',
      async run(tools) {
        await pull(tools, [324.5, 210], [[505, 230, 330], [270, 215, 480], [470, 225, 420]]);
        await tools.wait(350);
        await pull(tools, [200, 418.5], [[230, 270, 330], [220, 400, 380], [225, 310, 300]]);
        await tools.wait(350);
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
        await wait(300);
        await moveTo(...await placeOn(page, 250, 260), 1500); // the light follows the pointer
        await wait(3600);
      },
    },
  ],
};
