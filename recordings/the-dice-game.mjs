// The dice are thrown by the mouse like by a hand. Who wins is chance.
async function throwByHand({ page, moveTo, wait }, [fromX, toX]) {
  const { width, height } = page.viewportSize();
  await moveTo(width * fromX, height * 0.56, 500);
  await page.mouse.down();
  const started = Date.now();
  while (Date.now() - started < 950) {
    const t = (Date.now() - started) / 1000;
    await page.mouse.move(width * (fromX + 0.07 * Math.sin(t * 21)), height * (0.52 + 0.04 * Math.cos(t * 17)));
    await page.waitForTimeout(8);
  }
  await moveTo(width * toX, height * 0.3, 170);
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelector('#round').textContent.includes('threw'));
  await wait(2300);
}

export default {
  url: 'https://krrish41.github.io/the-dice-game/',
  viewport: { width: 960, height: 600 },
  poster: 5,
  async prepare({ page }) {
    await page.locator('body[data-ready]').waitFor();
    await page.waitForTimeout(3500);
  },
  steps: [
    { cue: 'Grab the dice, shake them and throw', run: tools => throwByHand(tools, [0.62, 0.36]) },
    { cue: 'The higher number takes the whole table', run: tools => throwByHand(tools, [0.36, 0.64]) },
    {
      cue: 'Or let the button throw',
      async run({ page, click, wait }) {
        // The video ends with a winner, so after a draw it throws once more.
        for (let round = 0; round === 0 || (round < 3 && await page.locator('body[data-winner="0"]').count()); round++) {
          await click('.roll', 700);
          await page.waitForFunction(() => document.querySelector('#round').textContent.includes('threw'));
          await wait(1800);
        }
        await wait(1000);
      },
    },
  ],
};