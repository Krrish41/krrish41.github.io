// The demo runs without a server: the booking stays in the browser. Hotel and guest are made up.
// HOTEL_URL tries the steps on a copy that isn't live yet.
const url = process.env.HOTEL_URL ?? 'https://hotel-la-villa.vercel.app/';
const label = (page, name) => page.getByLabel(name, { exact: true }).first();
const fill = async ({ page, point }, name, text) => {
  await point(label(page, name), 300);
  await label(page, name).fill(text);
};
const inDays = days => {
  const day = new Date();
  day.setDate(day.getDate() + days);
  return day.toLocaleDateString('sv');
};

const topOf = (page, place) => page.locator(place).evaluate(el => el.getBoundingClientRect().top + scrollY);
const SUN = '.in-sky .handle';

// Pulls the sun to a time of day. The pointer has it already and follows its way through the sky.
async function pullTo({ page, moveTo }, time, ms) {
  const box = await page.locator('.in-sky > button', { hasText: time }).boundingBox();
  await moveTo(box.x + box.width / 2, box.y + box.height / 2, ms);
}

export default {
  url,
  viewport: { width: 1200, height: 750 },
  poster: 0,
  quality: { h264: 27, av1: 40 },

  // The manager is logged in already, and it is morning at the villa.
  async prepare({ page, point, moveTo, wait }) {
    await page.evaluate(() => localStorage.setItem('villa-sun-moved', 'yes')); // the sun doesn't show by itself how it moves
    await page.goto('about:blank'); // so that the next address loads the page new
    await page.goto(`${url}#/login`, { waitUntil: 'load' });
    await page.getByRole('button', { name: 'Log in' }).click(); // the demo login is filled in already
    await page.getByRole('heading', { name: /^Today/ }).waitFor();
    await page.goto(url);
    await page.locator('.scene canvas.lit').waitFor();
    await moveTo(1090, 560, 100);
    // Once through the whole page and back, so that its pictures and lights are loaded
    const bottom = await topOf(page, '.places');
    for (let y = 0; y <= bottom + 200; y += 200) {
      await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), y);
      await page.waitForTimeout(60);
      await wait(70);
    }
    await page.waitForTimeout(1500);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await wait(6000); // the page shows by itself what the pointer does
    // The video starts and ends with the sun in the hand. Around a free pointer the sky turns to night, which looks like a stain in a small picture.
    await point(SUN, 500);
    await page.mouse.down();
    await wait(1500);
  },

  steps: [
    {
      cue: 'Pulling the sun along its way turns the morning into evening and night',
      async run(tools) {
        const { page, moveTo, wait } = tools;
        await wait(150);
        await pullTo(tools, 'Noon', 900);
        await pullTo(tools, 'Evening', 900);
        await wait(350);
        await pullTo(tools, 'Night', 800);
        await page.mouse.up();
        await moveTo(1000, 560, 400);
      },
    },
    {
      cue: 'Scrolling leads through the gate and from room to room',
      async run({ page, scrollTo, wait }) {
        await scrollTo(await topOf(page, '.places'), 3800);
        await wait(300);
      },
    },
    {
      cue: 'The calendar shows the price and the free rooms of every night',
      async run({ page, click, point, scrollTo, wait }) {
        await scrollTo((await topOf(page, '.places')) - 60, 200); // the header comes back
        await click(page.getByRole('link', { name: 'Rooms', exact: true }), 250);
        await page.getByRole('heading', { name: 'Rooms', exact: true }).waitFor();
        // No picture is taken while the four rooms load, because the clock of the recorder waits with them.
        await page.waitForFunction(() => {
          const rooms = [...document.querySelectorAll('.arch img.now')];
          return rooms.length === 4 && rooms.every(img => img.complete && img.naturalWidth);
        }, null, { polling: 50 }); // by a timer, because requestAnimationFrame stands still too
        await page.evaluate(() => Promise.all([...document.querySelectorAll('.arch img')].map(img => img.decode())));
        await click(page.getByRole('button', { name: /^Check-in/ }), 300);
        await wait(200);
        await click(`[data-date="${inDays(0)}"]`, 250);
        await click(`[data-date="${inDays(3)}"]`, 350);
        await click(page.getByRole('button', { name: /^Choose 3 nights/ }), 250);
        await click(page.getByRole('button', { name: 'Show free rooms' }), 250);
        await wait(300);
      },
    },
    {
      cue: 'In the room, the window changes the light. Then the guest books it',
      async run(tools) {
        const { page, click, scrollTo, wait } = tools;
        await click(page.getByRole('link', { name: 'Double Bed' }), 300);
        const form = page.locator('form.booking');
        await form.waitFor();
        await wait(500);
        await click(page.locator('.hour-window button', { hasText: 'Evening' }), 450);
        await wait(800);
        // One way down, then the whole form is in view until the end.
        await scrollTo(await form.evaluate(el => el.getBoundingClientRect().bottom + scrollY - innerHeight + 40), 400);
        await click(form.getByRole('checkbox', { name: 'Breakfast' }), 250);
        await fill(tools, 'Name', 'Asha Pillai');
        await label(page, 'Email').fill('asha@example.com');
        await label(page, 'Phone number').fill('+91 00000 00000');
        await click(page.getByRole('button', { name: /^Book for/ }), 250);
        await page.getByRole('heading', { name: 'Your room is booked' }).waitFor();
        await scrollTo(0, 200);
        await wait(300);
      },
    },
    {
      cue: 'The manager sees the house with one more window lit, and what is booked most',
      async run({ page, click, scrollTo, moveTo, point, wait }) {
        await click(page.getByRole('link', { name: 'Manager' }), 400);
        await page.locator('.house .lit').first().waitFor();
        await scrollTo((await topOf(page, '.house')) - 20, 500);
        await moveTo(1150, 400, 300);
        await wait(700);
        await scrollTo((await topOf(page, '.donuts')) - 120, 700);
        await point(page.locator('.donut tr', { hasText: 'Double Bed' }), 450);
        await wait(550);
        await point(page.locator('.donut tr', { hasText: 'Breakfast' }), 400);
        await wait(550);
      },
    },
    {
      cue: 'Back at the villa the sun rises again',
      async run(tools) {
        const { page, click, point, scrollTo, wait } = tools;
        await scrollTo(0, 250);
        await click('.wordmark', 300);
        await page.locator('.scene canvas.lit').first().waitFor();
        await point(SUN, 400);
        await page.mouse.down();
        await pullTo(tools, 'Noon', 500);
        await pullTo(tools, 'Morning', 700);
        await wait(300);
      },
    },
  ],
};
