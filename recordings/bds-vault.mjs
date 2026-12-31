// From the search on the hub to a drawing with hidden labels. Progress stays in the browser, the site has no server.
const topic = 'a[href*="four-stages-of-gingivitis"]';

export default {
  url: 'https://krrish41.github.io/bds-vault/',
  viewport: { width: 1200, height: 750 },
  poster: 13,
  quality: { av1: 56 }, // still text: at 50 the WebM is as large as the MP4 and looks better

  // Opens the search and the topic once, so that the recording doesn't show them loading for the first time.
  async prepare({ page, wait }) {
    const hub = page.url();
    await page.locator('#search').fill('stages of gingivitis');
    const address = await page.locator(topic).first().evaluate(link => link.href, null, { timeout: 90_000 });
    await page.goto(address, { waitUntil: 'load' });
    await page.locator('[data-tab="diagrams"]').waitFor({ timeout: 90_000 });
    await page.goto(hub, { waitUntil: 'load' });
    await page.evaluate(() => localStorage.clear()); // otherwise the hub offers to continue with that topic
    await page.reload({ waitUntil: 'load' });
    await wait(1200);
  },

  steps: [
    {
      cue: 'One search goes through all nine subjects',
      async run({ page, type, wait }) {
        await wait(500);
        await type('#search', 'stages of gingivitis', 55);
        await page.locator(topic).first().waitFor();
        await wait(900);
      },
    },
    {
      cue: 'A topic opens with the exam answer and the page in the book',
      async run({ page, click, wait }) {
        await click(topic);
        await page.locator('[data-tab="diagrams"]').waitFor();
        await page.locator('[data-tab="diagrams"]').scrollIntoViewIfNeeded();
        await wait(2200);
      },
    },
    {
      cue: 'Hide the labels of a drawing, say them, then tap to check',
      async run({ page, click, wait }) {
        await click('[data-tab="diagrams"]');
        await page.locator('.drawing svg').first().waitFor();
        await wait(1200);
        await click('.drawing [data-do="hide"]');
        await wait(900);
        for (const n of [0, 0]) {
          await click(page.locator('.drawing .cover').nth(n), 500);
          await wait(700);
        }
      },
    },
    {
      cue: 'In the light theme the drawing changes with the page',
      async run({ page, click, wait }) {
        await click('[data-testid="theme-toggle"]');
        await wait(900);
        await click(page.getByRole('button', { name: 'Show all labels' }), 700);
        await wait(2400);
      },
    },
  ],
};
