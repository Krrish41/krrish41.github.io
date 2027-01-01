// The page opens with an example whose movers and prices are made up. Nothing is sent anywhere.
const HEIGHT = 750;

// Presses at once. The tool "click" waits until its target stands still, and here the page may still be scrolling.
async function press({ page, point, wait }, name, ms) {
  await point(page.getByRole('button', { name, exact: true }), ms);
  await wait(60);
  await page.mouse.down();
  await page.mouse.up();
}

export default {
  // SITE=http://localhost:5323/ records a build on this computer.
  url: process.env.SITE ?? 'https://shiftzen.vercel.app/',
  viewport: { width: 1200, height: HEIGHT },
  poster: 3.6,
  quality: { h264: 28, av1: 42 },

  async prepare({ page, wait, moveTo, scrollTo }) {
    await page.waitForSelector('html.is-ready');
    await page.waitForTimeout(2000);
    // A new browser draws every box for the first time and stops shortly for it. So it has seen the page once before.
    const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    await scrollTo(end, 9000);
    await scrollTo(0, 100);
    await page.reload();
    await page.waitForSelector('html.is-ready');
    await wait(4000);
    const box = await page.getByRole('button', { name: 'Add one washing machine', exact: true }).boundingBox();
    await moveTo(box.x - 90, box.y + 70, 100);
  },

  steps: [
    {
      cue: 'Press + and the furniture flies into the truck, which grows with the load',
      async run(tools) {
        await press(tools, 'Add one washing machine', 250);
        await tools.wait(700);
        await press(tools, 'Add one car', 600);
        await tools.wait(2000);
      },
    },
    {
      cue: 'The list folds down like the side of a truck, and the drive goes through the night',
      async run({ page, scrollTo, moveTo, wait }) {
        const top = (part) => page.evaluate((selector) => document.querySelector(selector).offsetTop, part);
        // Half a screen past the start of the address, because nothing moves there before.
        await Promise.all([scrollTo(await top('.from') + 0.5 * HEIGHT, 2300), moveTo(1000, 420, 900)]);
        await scrollTo(await top('.to'), 5600);
        await wait(200);
      },
    },
    {
      cue: 'At the new home, everything flies in on the right floor',
      async run({ page, scrollTo, wait }) {
        const end = await page.evaluate(() => document.querySelector('.request').offsetTop - innerHeight * 1.12);
        await scrollTo(end, 3000);
        await wait(200);
      },
    },
    {
      cue: 'Quotes side by side: the cheapest transport is not the cheapest move',
      async run({ page, scrollTo, moveTo, point, wait }) {
        // The first row of amounts starts right below the menu.
        const end = await page.evaluate(() => document.querySelector('.quotes .costs').getBoundingClientRect().top + scrollY - 52);
        await Promise.all([scrollTo(end, 1500), moveTo(720, 430, 1300)]);
        await wait(300);
        // Packing and GST, the two parts that turn the order of the prices around.
        const parts = page.locator('.bar').first().locator('span');
        await point(parts.nth(1), 500);
        await wait(1100);
        await point(parts.last(), 600);
        await wait(1900);
      },
    },
  ],
};
