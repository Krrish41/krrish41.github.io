// The beat follows the sound card, so this one needs the real time: scripts/record.mjs on a quiet computer.
// It ends where it begins: a clean floor, and the powder back in its letters.
const START = [1040, 560]; // free floor beside the last drum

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
  poster: 12.5,
  quality: { h264: 37, av1: 56, still: 74 }, // thousands of flying grains need many bytes

  async prepare({ page, moveTo }) {
    await page.locator('.drawn').waitFor();
    await moveTo(...START, 100);
    await page.waitForTimeout(4500); // the powder falls into its letters
  },

  steps: [
    {
      cue: 'Every hit throws the powder up, from the place that was hit',
      async run(tools) {
        await tools.wait(600);
        await hit(tools, 'd', 0.4, 0.55, 550);
        await tools.wait(700);
        await hit(tools, 'a', 0.62, 0.4, 550);
        await tools.wait(700);
        await hit(tools, 'k', 0.6, 0.65, 550);
        await tools.wait(900);
      },
    },
    {
      cue: 'A beat paints the floor',
      async run({ page, click, moveTo, wait }) {
        await click('#beat', 600);
        await moveTo(...START, 900);
        await wait(3500);
        await click(page.getByRole('button', { name: 'Stop the beat' }), 700);
      },
    },
    {
      cue: 'The letters find their way back, and the floor can be swept',
      async run({ click, moveTo, wait }) {
        await moveTo(...START, 900);
        await wait(1300);
        await click('#clean', 700);
        await moveTo(...START, 900);
        await wait(900);
      },
    },
  ],
};
