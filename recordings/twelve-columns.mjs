// SITES=http://localhost:5310/ records the local page. For the recorder with its own clock.
// It ends where it begins: the widest room with every piece at its first place, and the pointer beside the room.
const START = [1020, 590];
const widthButton = (page, name) => page.locator('.widths').getByRole('button', { name, exact: true });

// Waits until the furniture stands.
async function settled({ page, wait }, rest) {
  await wait(100);
  while (await page.evaluate(() => Boolean(pull) || room.moves)) await wait(66);
  await wait(rest);
}

export default {
  url: `${process.env.SITES ?? 'https://krrish41.github.io/'}twelve-columns/`,
  viewport: { width: 1120, height: 700 },
  poster: 0.9,
  async prepare({ page, moveTo, wait }) {
    await page.locator('.stage.ready').waitFor();
    await moveTo(...START, 100);
    await wait(1500);
    // The arrow on the floor comes and goes. The video begins while it is away.
    while (await page.evaluate(() => performance.now() % 1700) > 40) await wait(34);
  },
  steps: [
    {
      cue: 'Pull the wall, and Bootstrap gives every piece a new place',
      async run(tools) {
        const { page, point, moveTo, wait } = tools;
        await wait(900);
        await point('.wall-grip', 700);
        const { x, y, width, height } = await page.locator('.wall-grip').boundingBox();
        const [left, top] = [x + width / 2, y + height / 2];
        await page.mouse.down();
        await moveTo(left - 170, top, 900);
        await settled(tools, 350);
        await moveTo(left - 390, top, 1100);
        await settled(tools, 450);
        await page.mouse.up();
      },
    },
    {
      cue: 'Nothing leaves the room: one piece after the other glides over the floor',
      async run(tools) {
        await tools.click(widthButton(tools.page, 'md'), 600);
        await settled(tools, 300);
      },
    },
    {
      cue: 'Carry a piece, and the free strips light up',
      async run(tools) {
        const { page, point, moveTo, wait } = tools;
        const lamp = page.getByRole('button', { name: /^Lamp,/ });
        await point(lamp, 600);
        await wait(350);
        const { x, y, width, height } = await lamp.boundingBox();
        const [left, top] = [x + width / 2, y + height / 2];
        await page.mouse.down();
        await moveTo(left + 150, top, 1000);
        await wait(300);
        await page.mouse.up();
        await settled(tools, 250);
      },
    },
    {
      cue: 'The markup of the room is ready to copy',
      async run({ page, scrollTo, moveTo, wait }) {
        const top = await page.locator('#markup').evaluate(element => element.getBoundingClientRect().top + scrollY);
        await Promise.all([scrollTo(top, 900), moveTo(...START, 800)]);
        await wait(1100);
      },
    },
    {
      cue: 'One click puts everything back',
      async run(tools) {
        const { page, click, scrollTo, moveTo } = tools;
        await click('.reset', 600);
        await Promise.all([scrollTo(0, 800), moveTo(600, 560, 800)]);
        await click(widthButton(page, 'xxl'), 400);
        await moveTo(...START, 700);
        await settled(tools, 700);
      },
    },
  ],
};
