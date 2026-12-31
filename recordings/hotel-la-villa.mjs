// The demo runs without a server: the booking stays in the browser. Hotel and guest are made up.
const url = 'https://krrish41.github.io/Hotel-La-Villa/';
const label = (page, name) => page.getByLabel(name, { exact: true }).first();
const fill = async ({ page, point }, name, text) => {
  await point(label(page, name), 300);
  await label(page, name).fill(text);
};

export default {
  url,
  viewport: { width: 1200, height: 750 },
  poster: 1.2,
  quality: { h264: 27, av1: 40 },

  // The manager is logged in already, and the night has just begun to open.
  async prepare({ page }) {
    await page.goto(`${url}#/login`);
    await page.reload({ waitUntil: 'load' });
    const [email, password] = await page.locator('main code').allTextContents(); // the page shows its demo login
    await label(page, 'Email').fill(email);
    await label(page, 'Password').fill(password);
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.getByRole('heading', { name: /^Today/ }).waitFor();
    await page.goto(url);
    await page.locator('canvas.lit').waitFor();
    for (let i = 0; i <= 90; i++) {
      await page.mouse.move(720 + Math.sin(i / 9) * 260 * (1 - i / 90), 412 + Math.cos(i / 7) * 150 * (1 - i / 90));
      await page.waitForTimeout(14);
    }
  },

  steps: [
    {
      cue: 'The pointer opens the night inside the day',
      async run({ page, moveTo, click, wait }) {
        await moveTo(480, 360, 500);
        await click(page.getByRole('button', { name: 'Let it be night' }), 700);
        await moveTo(760, 400, 900);
        await wait(700);
      },
    },
    {
      cue: 'Scrolling leads through the gate into the courtyard',
      async run({ scrollTo }) {
        await scrollTo(1130, 2900);
      },
    },
    {
      cue: 'A guest books a room for tonight. The price is there before',
      async run(tools) {
        const { page, click, scrollTo, wait } = tools;
        await click(page.getByRole('button', { name: 'Show free rooms' }), 500);
        await wait(700);
        await click(page.getByRole('link', { name: 'Book Single Bed' }), 500);
        // One way down, then the whole form is in view until the end.
        const form = page.locator('form.panel');
        await scrollTo(await form.evaluate(el => el.getBoundingClientRect().top + scrollY - 40), 700);
        await click(form.getByRole('checkbox', { name: 'Breakfast' }), 350);
        await fill(tools, 'Name', 'Asha Pillai');
        await fill(tools, 'Email', 'asha@example.com');
        await fill(tools, 'Phone number', '+91 00000 00000');
        await click(page.getByRole('button', { name: /^Book for/ }), 400);
        await page.getByRole('heading', { name: 'Your room is booked' }).waitFor();
        await tools.point(page.getByRole('button', { name: /^Copy/ }), 600);
        await wait(1900);
      },
    },
    {
      cue: 'The manager sees the house: one more window is lit',
      async run({ page, click, scrollTo, wait }) {
        await click(page.getByRole('link', { name: 'Manager' }), 500);
        await page.locator('.house .lit').first().waitFor();
        await scrollTo(385, 600);
        await wait(3000);
      },
    },
  ],
};
