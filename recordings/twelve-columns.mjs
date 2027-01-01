// SITES=http://localhost:5310/ records the local page.
const more = page => page.getByRole('button', { name: 'One column more', exact: true });

export default {
  url: `${process.env.SITES ?? 'https://krrish41.github.io/'}twelve-columns/`,
  viewport: { width: 1120, height: 700 },
  poster: 0.5,
  async prepare({ page }) {
    await page.locator('.stage.ready').waitFor();
    // The page would begin its own tour. A click on a width stops it.
    await page.locator('.widths').getByRole('button', { name: 'xxl', exact: true }).click();
    await page.waitForTimeout(2500);
  },
  steps: [
    {
      cue: 'Pull the wall, and the furniture moves to where Bootstrap puts it',
      async run({ page, point, moveTo, wait }) {
        await wait(500);
        await point('.wall svg', 700);
        const { x, y, width, height } = await page.locator('.wall svg').boundingBox();
        const [left, top] = [x + width / 2, y + height / 2];
        await page.mouse.down();
        for (const way of [150, 270, 390]) {
          await moveTo(left - way, top, 1000);
          await wait(650);
        }
        await page.mouse.up();
        await wait(300);
      },
    },
    {
      cue: 'Each breakpoint has its own places',
      async run({ page, click, wait }) {
        await click(page.locator('.widths').getByRole('button', { name: 'lg', exact: true }), 700);
        await wait(2300);
      },
    },
    {
      cue: 'Give the table more columns, and it grows',
      async run({ page, click, wait }) {
        await click(page.getByRole('button', { name: /^Table,/ }), 700);
        await wait(600);
        for (let i = 0; i < 4; i += 1) {
          await click(more(page), 350);
          await wait(650);
        }
        await wait(500);
      },
    },
    {
      cue: 'The markup of the room is ready to copy',
      async run({ page, scrollTo, wait }) {
        await scrollTo(await page.locator('#markup').evaluate(element => element.getBoundingClientRect().top + scrollY), 1100);
        await wait(2600);
      },
    },
  ],
};
