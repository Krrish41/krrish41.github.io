// A design study: brand and figures are invented. The page says so in the first view.
const HEIGHT = 750;

// Presses at once. The tool "click" waits until its target stands still, and in the film nothing ever does.
async function press({ page, point, wait }, target, ms) {
  await point(target, ms);
  await wait(80);
  await page.mouse.down();
  await page.mouse.up();
}

export default {
  // SITE=http://localhost:5325/ records the files on this computer.
  url: process.env.SITE ?? 'https://quernfield.vercel.app/',
  viewport: { width: 1200, height: HEIGHT },
  poster: 1.5,
  quality: { h264: 36, av1: 57 },
  async prepare({ page, moveTo, scrollTo }) {
    await page.waitForSelector('html.is-ready');
    await page.waitForTimeout(2000);
    // A new browser draws every box for the first time and stops shortly for it. So it has seen the page once before.
    const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    await scrollTo(end, 9000);
    await scrollTo(0, 100);
    await page.reload();
    await page.waitForSelector('html.is-ready');
    await page.waitForTimeout(4000);
    await moveTo(1010, 610, 100);
  },
  steps: [
    {
      cue: 'Flour on a table. Wipe it away, and the wheat field shows',
      async run({ moveTo, wait }) {
        await moveTo(580, 545, 550);
        await moveTo(130, 590, 550);
        await wait(300);
      },
    },
    {
      cue: 'Scrolling blows the flour away and goes on to the mill',
      async run({ scrollTo, moveTo, wait }) {
        await scrollTo(1.95 * HEIGHT, 1300);
        await wait(500);
        // The pointer is in its place before the flours come, so that it wipes nothing off them.
        await Promise.all([scrollTo(5.6 * HEIGHT, 1900), moveTo(985, 300, 1500)]);
        await wait(300);
      },
    },
    {
      cue: 'Six flours, drawn by the graphics chip and lit from the pointer',
      async run(tools) {
        await tools.scrollTo(8.5 * HEIGHT, 1300);
        await tools.page.mouse.down();
        await tools.page.mouse.up();
        await tools.wait(900);
      },
    },
    {
      cue: 'Type an order, and dust forms the number of sacks',
      async run(tools) {
        await tools.scrollTo(10.4 * HEIGHT, 1000);
        await press(tools, '#tonnes', 350);
        await tools.page.keyboard.press('Control+a');
        await tools.page.keyboard.type('7.5', { delay: 90 });
        await tools.wait(1100);
      },
    },
    {
      cue: 'By ship to one of six ports',
      async run(tools) {
        await tools.scrollTo(13.7 * HEIGHT, 1300);
        await tools.wait(800);
        await tools.scrollTo(16.6 * HEIGHT, 1300);
        await press(tools, tools.page.locator('#ports .choice').nth(1), 350);
        await tools.wait(800);
      },
    },
    {
      cue: 'And then somebody bakes',
      async run({ scrollTo, wait }) {
        await scrollTo(20.4 * HEIGHT, 1500);
        await wait(2000);
      },
    },
  ],
};
