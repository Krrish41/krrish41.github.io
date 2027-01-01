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
        await wait(700);
        await scrollTo(await hold(page, 'morning'), 2200);
      },
    },
    {
      cue: 'The cloud is a checkbox: one click, and it rains',
      async run(tools) {
        await press(tools, tools.page.locator('.rain-cloud'), 600);
        await tools.wait(1100);
      },
    },
    {
      cue: 'So are the five cans on the fence',
      async run(tools) {
        await Promise.all([tools.scrollTo(await hold(tools.page, 'evening'), 2700), tools.moveTo(300, 560, 1600)]);
        for (let can = 0; can < 5; can += 1) await press(tools, tools.page.locator('.can').nth(can), can ? 260 : 450);
        await Promise.all([tools.wait(1100), tools.moveTo(950, 590, 500)]);
      },
    },
    {
      cue: 'Night falls, and behind the window somebody is still up',
      async run({ page, scrollTo, moveTo, wait }) {
        const bottom = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        await Promise.all([scrollTo(bottom, 3500), moveTo(348, 530, 1800)]);
        await wait(200);
      },
    },
    {
      cue: 'The logs are targets, and a CSS counter counts the hits',
      async run(tools) {
        for (const log of [9, 6, 12]) {
          await press(tools, tools.page.locator('.log').nth(log), log === 9 ? 500 : 380);
          await tools.wait(120);
        }
        await tools.wait(450);
      },
    },
    {
      cue: 'A click on the coffee, and he takes a sip',
      async run(tools) {
        await press(tools, tools.page.locator('.cup'), 650);
        await tools.wait(1500);
      },
    },
    {
      cue: 'The screens can show a game instead of code',
      async run(tools) {
        await press(tools, tools.page.locator('.channel label').nth(1), 700, 0.3);
        await tools.wait(150);
        await tools.moveTo(395, 330, 450); // off the game
        await tools.wait(700);
      },
    },
    {
      cue: 'Scroll up, and the day runs backwards',
      async run({ scrollTo, moveTo, wait }) {
        await Promise.all([scrollTo(0, 2500), moveTo(...START, 1500)]);
        await wait(400);
      },
    },
  ],
};
