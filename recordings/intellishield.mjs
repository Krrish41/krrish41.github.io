// The start page of IntelliShield: a simulation in the browser with the rules, the model and the limits of the real proxy.
// The points at the end are the clients of the saved measurement.
export default {
  url: 'https://krrish41.github.io/intellishield/',
  viewport: { width: 1408, height: 880 },
  poster: 0.5,
  quality: { h264: 35, av1: 48 }, // hundreds of moving lights need many bytes

  async prepare({ page, moveTo, wait }) {
    await page.waitForFunction(() => Number(document.querySelector('.flood dl div:last-child dd')?.textContent.replace(/\D/g, '')) > 1500);
    const lever = await page.locator('#lever').boundingBox();
    await moveTo(lever.x + lever.width * 0.62, lever.y - 60, 50);
    await wait(300);
  },

  steps: [
    {
      cue: 'Every light is a request. People pass the shield, bots bounce off',
      run: ({ wait }) => wait(2300),
    },
    {
      cue: 'The attack grows to more than a thousand requests per second',
      async run({ page, moveTo, wait }) {
        const { x, y, width, height } = await page.locator('#lever').boundingBox();
        await moveTo(x + width * 0.455, y + height / 2, 500);
        await page.mouse.down();
        await moveTo(x + width - 4, y + height / 2, 1300);
        await page.mouse.up();
        await wait(2600);
      },
    },
    {
      cue: 'Whoever sends like a script is blocked after a few seconds',
      async run({ page, point, wait }) {
        await point('.send', 700);
        await page.mouse.down();
        await page.waitForFunction(() => document.querySelector('.you').textContent.startsWith('Blocked'), null, { timeout: 15000 });
        await page.mouse.up();
        await wait(1500);
      },
    },
    {
      cue: 'Measured: 1,179 of 1,800 generated attackers were refused, and none of 1,576 real visitors',
      async run({ page, scrollTo, wait }) {
        const top = await page.getByRole('heading', { name: /real visitors, none refused/ }).evaluate((e) => e.getBoundingClientRect().top + scrollY);
        await scrollTo(top - 40, 1900);
        await wait(3400);
      },
    },
  ],
};
