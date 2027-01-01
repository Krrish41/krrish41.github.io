// SITES=http://localhost:5310/ records the local page.
// It ends where it begins: the widest room with every piece at its first place, and the pointer beside the room.
const START = [1020, 590];
const more = page => page.getByRole('button', { name: 'One column more', exact: true });
const widthButton = (page, name) => page.locator('.widths').getByRole('button', { name, exact: true });

export default {
  url: `${process.env.SITES ?? 'https://krrish41.github.io/'}twelve-columns/`,
  viewport: { width: 1120, height: 700 },
  poster: 0.3,
  async prepare({ page, click, moveTo, wait }) {
    await page.locator('.stage.ready').waitFor();
    // The page would begin its own tour. A click on a width stops it.
    await click(widthButton(page, 'xxl'), 100);
    await moveTo(...START, 100);
    await wait(2500);
  },
  steps: [
    {
      cue: 'Pull the wall, and the furniture moves to where Bootstrap puts it',
      async run({ page, point, moveTo, wait }) {
        await wait(400);
        await point('.wall svg', 600);
        const { x, y, width, height } = await page.locator('.wall svg').boundingBox();
        const [left, top] = [x + width / 2, y + height / 2];
        await page.mouse.down();
        for (const way of [150, 270, 390]) {
          await moveTo(left - way, top, 850);
          await wait(450);
        }
        await page.mouse.up();
        await wait(200);
      },
    },
    {
      cue: 'Each breakpoint has its own places',
      async run({ page, click, wait }) {
        await click(widthButton(page, 'lg'), 600);
        await wait(1700);
      },
    },
    {
      cue: 'Give the table more columns, and it grows',
      async run({ page, click, wait }) {
        await click(page.getByRole('button', { name: /^Table,/ }), 600);
        await wait(400);
        await click(more(page), 600);
        await wait(500);
        for (let i = 0; i < 2; i += 1) {
          await click(more(page), 100);
          await wait(500);
        }
        await wait(300);
      },
    },
    {
      cue: 'The markup of the room is ready to copy',
      async run({ page, scrollTo, moveTo, wait }) {
        const top = await page.locator('#markup').evaluate(element => element.getBoundingClientRect().top + scrollY);
        await Promise.all([scrollTo(top, 1000), moveTo(...START, 800)]);
        await wait(1500);
      },
    },
    {
      cue: 'One click puts everything back',
      async run({ page, click, scrollTo, moveTo, wait }) {
        await click('.reset', 700);
        await wait(300);
        await page.keyboard.press('Escape'); // lets go of the table
        await Promise.all([scrollTo(0, 900), moveTo(600, 560, 900)]);
        await click(widthButton(page, 'xxl'), 400);
        await moveTo(...START, 800);
        await wait(1300);
      },
    },
  ],
};
