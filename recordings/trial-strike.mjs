// The page with the live market. The order that is pressed here stays in the browser, the one further down is the
// real order that the Python tool sent to the test exchange. It ends where it begins.
const site = process.env.TRIAL_STRIKE_URL ?? 'https://trial-strike.vercel.app/';

// Free green between the coin and the relief: here the pointer covers nothing.
const aside = [1365, 635];

const top = (page, selector) => page.evaluate(
  selector => document.querySelector(selector).getBoundingClientRect().top + scrollY,
  selector,
);

export default {
  url: site,
  viewport: { width: 1440, height: 900 },
  poster: 0.3,
  note: 'Recorded with the live prices of Binance\'s test exchange and with play money. The pressed order is matched in the browser. The order further down was really sent to the test exchange by the Python tool.',

  async prepare({ page, moveTo, wait }) {
    await page.locator('#scene[data-state="live"]').waitFor();
    await page.locator('#price-note', { hasText: 'live' }).waitFor();
    await page.locator('#tool-filled', { hasText: 'BTC at' }).waitFor();
    await moveTo(...aside, 200);
    // So long the relief needs to take the shape of the live order book.
    await wait(8000);
  },

  steps: [
    {
      cue: 'One coin and one number: the live price of Binance\'s test exchange',
      async run({ wait }) {
        await wait(1600);
      },
    },
    {
      cue: 'The wave below is the live order book, and its edge follows the pointer',
      async run({ moveTo, wait }) {
        await moveTo(1150, 800, 700);
        await moveTo(360, 690, 2000);
        await wait(300);
      },
    },
    {
      cue: 'One press, and a play-money order is matched with the best live offer',
      async run({ page, click, moveTo, wait }) {
        await click('#buy', 1000);
        await page.locator('#receipt').waitFor();
        await wait(300);
        await moveTo(...aside, 1000);
        await wait(2400);
      },
    },
    {
      cue: 'Closing it shows the result',
      async run({ page, click, moveTo, wait }) {
        await click('#close', 1000);
        await page.locator('#word', { hasText: 'Closed at' }).waitFor();
        await wait(300);
        await moveTo(...aside, 1000);
        await wait(1500);
      },
    },
    {
      cue: 'Further down: an order that the Python tool really sent to the test exchange',
      async run({ page, scrollTo, wait }) {
        await scrollTo(await top(page, '#second'), 1800);
        await wait(3600);
        await scrollTo(0, 1800);
        // The result of the closed order goes away by itself, and the page looks as it did at the start.
        await page.locator('#word').waitFor({ state: 'hidden' });
        await wait(900);
      },
    },
  ],
};
