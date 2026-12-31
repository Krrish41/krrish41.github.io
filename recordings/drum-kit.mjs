// Hits a drum with the mouse, x and y are shares of its size
async function hit({ page, moveTo }, key, x, y, ms) {
  const box = await page.locator(`[data-key=${key}]`).boundingBox();
  await moveTo(box.x + box.width * x, box.y + box.height * y, ms);
  await page.mouse.down();
  await page.waitForTimeout(60);
  await page.mouse.up();
}

export default {
  url: 'https://krrish41.github.io/drum-kit/',
  viewport: { width: 1120, height: 700 },
  poster: 17.5,
  quality: { h264: 37, av1: 56, still: 74 }, // thousands of flying grains need many bytes

  // The powder falls when the page opens. This loads it once more and holds it until the recording runs.
  async prepare({ page }) {
    await page.addInitScript(() => {
      const next = window.requestAnimationFrame.bind(window);
      const waiting = [];
      window.requestAnimationFrame = draw => (waiting.isOpen ? next(draw) : waiting.push(draw));
      window.letItFall = () => { waiting.isOpen = true; waiting.forEach(draw => next(draw)); };
    });
    await page.reload({ waitUntil: 'load' });
    await page.locator('.drawn').waitFor();
  },

  steps: [
    {
      cue: 'Seven drums, and the seven letters fall onto them as powder',
      async run({ page, wait }) {
        await page.evaluate(() => window.letItFall());
        await wait(2300);
      },
    },
    {
      cue: 'Every hit throws the powder up, from the place that was hit',
      async run(tools) {
        await hit(tools, 'a', 0.62, 0.4, 500);
        await tools.wait(700);
        await hit(tools, 'd', 0.4, 0.55, 550);
        await tools.wait(600);
        await hit(tools, 'k', 0.6, 0.65, 550);
        await tools.wait(1100);
      },
    },
    {
      cue: 'A beat paints the floor',
      async run({ page, click, wait }) {
        await click('#beat', 600);
        await wait(5600);
        await click(page.getByRole('button', { name: 'Stop the beat' }), 200);
      },
    },
    {
      cue: 'The letters find their way back, the colour stays',
      async run({ wait }) {
        await wait(4200);
      },
    },
  ],
};
