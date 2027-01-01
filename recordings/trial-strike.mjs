// The live page with the live market. The order that is pressed here stays in the browser, the coin at the back is the
// real order that the Python tool sent to the test exchange.
const site = process.env.TRIAL_STRIKE_URL ?? 'https://trial-strike.vercel.app/';

// At the right edge the pointer covers nothing, and no price opens under it.
const aside = [1439, 290];

const top = (page, selector) => page.evaluate(
  selector => document.querySelector(selector).getBoundingClientRect().top + scrollY,
  selector,
);

export default {
  url: site,
  viewport: { width: 1440, height: 900 },
  poster: 7,
  quality: { h264: 28, av1: 44 }, // the fire and the metal need many bytes
  note: 'Recorded on the live page with the live prices of Binance\'s test exchange and with play money. The pressed order is matched in the browser, the coin at the back is a real order on the test exchange.',

  async prepare({ page, moveTo }) {
    await page.locator('#scene[data-state="live"]').waitFor();
    await page.locator('#price-note', { hasText: 'live' }).waitFor();
    await page.locator('#tool').waitFor();
    // So long the market needs to fill the canyon with its own plates.
    await page.waitForTimeout(40_000);
    await moveTo(...aside);
  },

  steps: [
    {
      cue: 'The live order book of the test exchange: buyers in copper, sellers in steel',
      async run({ wait }) {
        await wait(2600);
      },
    },
    {
      cue: 'One press, and a play-money order is matched with the best live offer',
      async run({ page, click, moveTo, wait }) {
        await click('#buy', 900);
        await page.locator('#receipt').waitFor();
        await wait(300);
        await moveTo(...aside, 900);
        await wait(3000);
      },
    },
    {
      cue: 'The coin at the back: an order the Python tool really placed, step by step',
      async run({ page, scrollTo, wait }) {
        await scrollTo(await top(page, '#second'), 1500);
        await wait(5200);
      },
    },
    {
      cue: 'Closing your own order shows the result',
      async run({ page, click, moveTo, scrollTo, wait }) {
        await scrollTo(0, 1300);
        await click('#close', 900);
        await page.locator('#word', { hasText: 'Closed at' }).waitFor();
        await wait(700);
        await moveTo(...aside, 900);
        await wait(1500);
      },
    },
  ],
};
