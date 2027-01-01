// The weather is the real one of the moment of the recording. Rain, snow and storm are the six weathers
// that a visitor can look at, and the page says so. SITES=http://localhost:5310/ records the local pages.
const look = (page, name) => page.getByRole('button', { name, exact: true });

export default {
  url: `${process.env.SITES ?? 'https://krrish41.github.io/'}weather-app/?city=Kolkata`,
  viewport: { width: 1120, height: 700 },
  poster: 0.4,
  async prepare({ page }) {
    await page.locator('.details:visible').waitFor();
    await look(page, 'Rain').click();
    await page.waitForTimeout(8000); // until the glass is full of drops
  },
  steps: [
    {
      cue: 'Drops run down the glass and around the number. Wipe to see through',
      async run({ moveTo, wait }) {
        await wait(1100);
        await moveTo(330, 110, 400);
        await moveTo(430, 330, 450);
        await moveTo(560, 120, 450);
        await moveTo(700, 330, 450);
        await wait(700);
      },
    },
    {
      cue: 'Snow settles on the digits',
      async run({ page, click, wait }) {
        await click(look(page, 'Snow'), 600);
        await wait(4600);
      },
    },
    {
      cue: 'The search forgives typing mistakes',
      async run({ page, click, wait }) {
        await click('#city', 700);
        await page.keyboard.type('Reykjavk', { delay: 80 });
        await page.getByRole('option').first().waitFor();
        await wait(900);
        await click(page.getByRole('option').first(), 400);
        await page.waitForFunction(() => document.querySelector('.city').textContent.startsWith('Reykjav'));
        await wait(2600);
      },
    },
    {
      cue: 'Play the next 24 hours: sun, moon and clouds move as they do there',
      async run({ page, click }) {
        await click('.play', 700);
        await page.waitForFunction(() => Number(document.querySelector('#hours').value) >= 7);
        await page.waitForTimeout(1200);
      },
    },
  ],
};
