// The page sends the line to its own scorer, which stores nothing.
const site = process.env.EMAIL_SUBJECTS_URL ?? 'https://email-subject-check.vercel.app/';
const mail = {
  product: 'Pottery course on Tuesdays, first bag of clay included',
  audience: 'Adults who have never tried it',
  tone: 'plain',
  email_text: '',
};
let chosen;
const lines = '#written:not(.is-example) #lines li'; // until the answer is there, an example hangs there

const top = (page, selector) => page.evaluate(
  selector => document.querySelector(selector).getBoundingClientRect().top + scrollY,
  selector,
);

export default {
  url: site,
  viewport: { width: 1280, height: 800 },
  poster: 0.5,
  note: 'Recorded on the live page. The five lines are a real answer of the model, only the wait for it is cut to half a second.',

  async prepare({ page, wait }) {
    await page.locator('#write-form:not([hidden])').waitFor({ state: 'attached' });
    await page.fill('[name=product]', mail.product);
    await page.fill('[name=audience]', mail.audience);

    // The same request that the button sends. Its answer is kept until the button is clicked.
    const answer = await page.request.post(new URL('/api/write', site).href, { timeout: 60_000, data: mail });
    if (!answer.ok()) throw new Error(`the writer answered ${answer.status()}: ${await answer.text()}`);
    const written = await answer.json();
    // The shortest of the light lines is the largest one on the wire.
    chosen = written.subjects
      .map(({ subject, score }, i) => ({ subject, score, i }))
      .filter(({ score }) => score === 0)
      .sort((a, b) => a.subject.length - b.subject.length)[0].i;
    for (const { score, subject } of written.subjects) console.log(`  ${score} ${subject}`);
    await page.route('**/api/write', async route => {
      await new Promise(resolve => { setTimeout(resolve, 500); });
      await route.fulfill({ json: written });
    });

    // The first line hangs on the wire, just light enough to hold.
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.locator('#subject').click();
    await wait(400);
    await page.keyboard.press('Control+a');
    await page.keyboard.type('FREE gift', { delay: 40 });
    await page.waitForTimeout(3500);
  },

  steps: [
    {
      cue: 'Words that look like spam get heavy, and at 45 points the wire snaps',
      async run({ page, wait }) {
        await wait(1100);
        await page.keyboard.type('!!!', { delay: 80 });
        await wait(3500);
      },
    },
    {
      cue: 'Each one comes with points, the reason and a fix',
      async run({ page, scrollTo, wait }) {
        await scrollTo(await top(page, '.reasons'), 900);
        await wait(1700);
      },
    },
    {
      cue: 'IBM Granite writes five new lines, and each is weighed as well',
      async run({ page, click, scrollTo, wait }) {
        await scrollTo(await top(page, '#write h2') - 60, 1000);
        await click('#write-button', 600);
        await page.locator(lines).nth(4).waitFor();
        await wait(1900);
      },
    },
    {
      cue: 'The light line holds and flies into the inbox',
      async run({ page, click, wait }) {
        await click(page.locator(lines).nth(chosen).getByRole('button', { name: 'Weigh it' }), 600);
        await wait(2300);
        await click('#send', 600);
        await wait(3700);
      },
    },
  ],
};
