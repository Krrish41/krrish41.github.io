// One day in the mountains. SITES=http://localhost:5310/ records the local page.
// It ends where it begins: at the top, at dawn.
const START = [860, 500];

// Where a part of the day holds its words still
const hold = (page, part) => page.evaluate(name => {
  const box = document.querySelector(`section.${name}`);
  return box.offsetTop + Math.max(0, box.offsetHeight - innerHeight) * 0.6;
}, part);

// The cloud drifts and the cans fall, so the pointer goes to the place and presses at once.
const press = async ({ page, moveTo }, target, ms, down = 0.5) => {
  const box = await target.boundingBox();
  await moveTo(box.x + box.width / 2, box.y + box.height * down, ms);
  await page.mouse.down();
  await page.waitForTimeout(60);
  await page.mouse.up();
};

export default {
  url: `${process.env.SITES ?? 'https://krrish41.github.io/'}capstone-project1/`,
  viewport: { width: 1280, height: 800 },
  poster: 0.3,
  async prepare({ page, moveTo, wait }) {
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await moveTo(...START, 200);
    await wait(1500);
  },
  steps: [
    {
      cue: 'The day follows the scroll bar, without a line of JavaScript',
      async run({ page, scrollTo, wait }) {
        await wait(1000);
        await scrollTo(await hold(page, 'morning'), 2400);
      },
    },
    {
      cue: 'The cloud is a checkbox: one click, and it rains',
      async run(tools) {
        await press(tools, tools.page.locator('.rain-cloud'), 600);
        await tools.wait(1500);
      },
    },
    {
      cue: 'So are the five cans on the fence',
      async run(tools) {
        await Promise.all([tools.scrollTo(await hold(tools.page, 'evening'), 2900), tools.moveTo(300, 560, 1600)]);
        for (let can = 0; can < 5; can += 1) await press(tools, tools.page.locator('.can').nth(can), can ? 260 : 450);
        await tools.wait(1500);
      },
    },
    {
      cue: 'Night falls, and behind the window somebody is still up',
      async run({ page, scrollTo, moveTo, wait }) {
        const bottom = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        await Promise.all([scrollTo(bottom, 4200), moveTo(960, 620, 1500)]);
        await wait(400);
      },
    },
    {
      cue: 'Even the lamp can be switched off, and on again',
      async run(tools) {
        await press(tools, tools.page.locator('.lamp'), 700, 0.6);
        await tools.wait(900);
        await press(tools, tools.page.locator('.lamp'), 50, 0.6);
        await tools.wait(700);
      },
    },
    {
      cue: 'Scroll up, and the day runs backwards',
      async run({ scrollTo, moveTo, wait }) {
        await Promise.all([scrollTo(0, 3000), moveTo(...START, 1500)]);
        await wait(600);
      },
    },
  ],
};
