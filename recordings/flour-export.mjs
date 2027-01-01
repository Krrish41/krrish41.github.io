// A design study: brand and figures are invented. The page says so in the first view.
// Made for the recorder with its own clock, so every pause is a wait() and nothing waits for the page on its own.
const WIDTH = 1200, HEIGHT = 750;
// The pointer begins and ends here, beside all texts.
const START = [1160, 540];

// Waits until something is true in the page, while its time goes on.
async function until({ page, wait }, check) {
  for (let i = 0; i < 300; i++) {
    if (await page.evaluate(check)) return;
    await wait(34);
  }
  throw new Error(`never true: ${check}`);
}

// Presses at once. The tool "click" waits until its target stands still, and in the film nothing ever does.
async function press({ page, point, wait }, target, ms) {
  await point(target, ms);
  await wait(80);
  await page.mouse.down();
  await page.mouse.up();
}

// Scrolls to a place in a scene, in screens from its top.
async function goTo({ page, scrollTo }, scene, screens, ms) {
  const top = await page.evaluate(name => document.querySelector(`[data-scene="${name}"]`).offsetTop, scene);
  await scrollTo(top + screens * HEIGHT, ms);
}

export default {
  // SITE=http://localhost:5325/ records the files on this computer.
  url: process.env.SITE ?? 'https://quernfield.vercel.app/',
  viewport: { width: WIDTH, height: HEIGHT },
  poster: 1,
  quality: { h264: 37, av1: 61.5, width: 1120 },
  async prepare(tools) {
    const { page, moveTo, wait } = tools;
    await page.waitForSelector('html.is-ready');
    await moveTo(...START, 100);
    await wait(4000);
    // Once through the whole page, so that every scene has been drawn before. Coming back also brings fresh flour.
    const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    for (let i = 1; i <= 30; i++) {
      await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), end * i / 30);
      await wait(100);
    }
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await wait(1500);
  },
  steps: [
    {
      cue: 'Flour on a table. Half of it wiped away, and the rest falls off by itself',
      async run(tools) {
        await tools.wait(300);
        // From the bottom to the top and above the text, which can be read all the time.
        for (const [i, y] of [540, 450, 360, 270, 180, 95].entries()) {
          if (await tools.page.evaluate(() => scrollY > 0)) break;
          await tools.moveTo(i % 2 ? WIDTH - 40 : 40, y, 390);
          await tools.moveTo(i % 2 ? WIDTH - 40 : 40, y - 90, 70);
        }
        await until(tools, () => scrollY > innerHeight * 1.49);
      },
    },
    {
      cue: 'From the wheat to the millstone',
      async run(tools) {
        await tools.wait(300);
        await goTo(tools, 'mill', 1.35, 1300);
        await tools.wait(200);
      },
    },
    {
      cue: 'Six flours, each a heap of single grains',
      async run(tools) {
        await Promise.all([goTo(tools, 'flours', 0, 1400), tools.moveTo(1120, 250, 900)]);
        await tools.wait(300);
        await tools.moveTo(700, 470, 400);
        await press(tools, tools.page.locator('#kinds button').nth(2), 450);
        await until(tools, () => scrollY > document.querySelector('[data-scene="flours"]').offsetTop + innerHeight * 1.08);
        await tools.wait(450);
      },
    },
    {
      cue: 'Mix them: the percentages are made of the flour itself',
      async run(tools) {
        const { page, moveTo, point, wait } = tools;
        await goTo(tools, 'mix', 0, 1200);
        const heap = await page.locator('.scoop').nth(2).boundingBox();
        await moveTo(heap.x + heap.width / 2, heap.y + heap.height * 0.45, 350);
        await page.mouse.down();
        await point('#plate', 650);
        await until(tools, () => /suji/.test(document.getElementById('shares').textContent));
        await page.mouse.up();
        // The grains need this long until the new percentages can be read.
        await wait(2200);
      },
    },
    {
      cue: 'The mixture goes into the sack, and dust counts the sacks',
      async run(tools) {
        await goTo(tools, 'order', 0.1, 1100);
        await tools.wait(900);
      },
    },
    {
      cue: 'By ship to one of six ports',
      async run(tools) {
        await goTo(tools, 'sea', 0.9, 1100);
        await tools.wait(350);
        await goTo(tools, 'globe', 0.3, 1200);
        await press(tools, tools.page.locator('#ports .choice').nth(1), 300);
        await tools.wait(600);
      },
    },
    {
      cue: 'And then somebody bakes',
      async run(tools) {
        await goTo(tools, 'bread', 1.5, 1300);
        await tools.wait(600);
      },
    },
    {
      cue: 'Back at the table, with fresh flour on it',
      async run(tools) {
        // The pointer waits where the film began. On the button it would lie on the text afterwards, and moving it away would wipe the flour.
        await tools.moveTo(...START, 500);
        await tools.page.getByRole('link', { name: 'Back to the field' }).evaluate(link => link.click());
        await until(tools, () => scrollY === 0);
        await tools.wait(800);
      },
    },
  ],
};