// Section ranking: the sheets of a card index rise for a question, a second question is typed and ranked, and one sheet
// is taken out and read.
// Everything is the real page. The language model runs in the browser and is loaded before the recording.
const landed = (page) => page.waitForSelector('#sections li:last-child:not(.waiting)', { timeout: 60_000 });

export default {
  url: process.env.SECTION_RANKING ?? 'https://krrish41.github.io/adobe_1b/',
  viewport: { width: 1280, height: 800 },
  poster: 1.2,

  async prepare({ page, moveTo }) {
    await landed(page);
    await page.fill('#task', 'Let people work from home');
    await page.evaluate(() => document.getElementById('rank').click());
    await page.waitForSelector('#asked:text-is("Let people work from home")', { timeout: 120_000 });
    await landed(page);
    await page.evaluate(() => document.activeElement.blur());
    await moveTo(1130, 690, 50);
    await page.evaluate(() => document.querySelector('#examples button[aria-label^="Keep passwords"]').click());
    await page.waitForTimeout(450);
  },

  steps: [
    {
      cue: 'Each sheet is a section. The closer to the question, the higher it rises',
      run: ({ wait }) => wait(3600),
    },
    {
      cue: 'Another question, in own words',
      async run({ page, click, wait }) {
        await click('#persona', 800);
        await page.locator('#persona').selectText();
        await page.keyboard.type('Small company', { delay: 40 });
        await click('#task', 350);
        await page.locator('#task').selectText();
        await page.keyboard.type('Let people work from home safely', { delay: 40 });
        await wait(250);
        await click('#rank', 450);
      },
    },
    {
      cue: 'A language model in the browser compares the meaning. Nothing is uploaded',
      async run({ page, wait }) {
        await page.waitForSelector('#asked:text-is("Let people work from home safely")');
        await landed(page);
        await wait(700);
      },
    },
    {
      cue: 'Pointing at a sheet tells its section, its place and its similarity',
      async run({ page, moveTo, wait }) {
        const box = await page.locator('#place').boundingBox();
        await moveTo(box.x + box.width * 0.33, box.y + box.height * 0.62, 900);
        await wait(400);
        await moveTo(box.x + box.width * 0.52, box.y + box.height * 0.5, 800);
        await wait(600);
      },
    },
    {
      cue: 'A click takes the sheet out, and the whole section can be read',
      async run({ page, wait }) {
        const box = await page.locator('#place').boundingBox();
        await page.mouse.click(box.x + box.width * 0.52, box.y + box.height * 0.5);
        await wait(3600);
        await page.keyboard.press('Escape');
        await wait(1500);
      },
    },
  ],
};