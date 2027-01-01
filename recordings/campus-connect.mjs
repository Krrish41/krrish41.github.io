// Sample data in the browser, no server. It is noon in the recording, because the event of the day starts at 18:00.
// Recorded with record-with-own-clock.mjs: the capture of the browser lost a quarter of a second in the first scroll.
// RECORD_URL records the same site from this PC.
const url = process.env.RECORD_URL ?? 'https://campusconnect-tickets.vercel.app/';
const chair = { x: 0, y: 0 };

// Changes the login and the page without loading the site again, which would show an empty stage for a moment.
// The old picture stays until the new page is there, then it fades over as between the pages of the site.
// It doesn't wait for the end of the fade, because that only comes when the steps go on.
// Meanwhile the router gets no fade of its own, because a second one would end this one.
const become = (page, role, path, sign) => page.evaluate(([role, path, sign]) => {
  const fade = document.startViewTransition.bind(document);
  document.startViewTransition = undefined;
  return fade(async () => {
    const pause = ms => new Promise(done => setTimeout(done, ms));
    localStorage.setItem('campusconnect-login', role);
    dispatchEvent(new StorageEvent('storage'));
    await pause(50);
    history.pushState(null, '', path);
    dispatchEvent(new PopStateEvent('popstate', { state: null }));
    while (!document.querySelector(sign)) await pause(20);
    scrollTo(0, 0);
    await pause(300);
    delete document.startViewTransition;
  }).ready;
}, [role, path, sign]);

export default {
  url,
  viewport: { width: 1200, height: 750 },
  poster: 0.5,
  note: 'Recorded with sample data.',

  // Only the date stands still. `page.clock` would also take the clock of the recorder away.
  // A fade between two pages waits at its beginning for the recorder. Otherwise it runs on for the time of one picture,
  // and that picture shows its end.
  init: () => {
    const RealDate = Date;
    const noon = new RealDate().setHours(12, 0, 0, 0);
    window.Date = class extends RealDate {
      constructor(...parts) {
        super(...(parts.length ? parts : [noon]));
      }
      static now() {
        return noon;
      }
    };
    const { startViewTransition } = Document.prototype;
    Document.prototype.startViewTransition = function (...how) {
      const fade = startViewTransition.apply(this, how);
      fade.ready.then(() => {
        for (const animation of document.getAnimations()) {
          if (!animation.effect.pseudoElement?.startsWith('::view-transition')) continue;
          animation.pause();
          animation.currentTime = 0;
        }
      }, () => {});
      return fade;
    };
  },

  async prepare({ page, moveTo, wait }) {
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${url}login`);
    await page.getByRole('button', { name: 'Log in as student' }).click();
    // Alex gives the ticket of today back, to take a new one in the recording.
    await page.getByRole('button', { name: 'Cancel ticket for Open Source Sprint' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel ticket' }).click();
    // A free chair in the hall, near the middle
    await page.goto(`${url}events/5`);
    await page.locator('.hall canvas').waitFor();
    await page.waitForTimeout(1500);
    await wait(2500);
    const sign = page.locator('.seat-sign');
    search: for (let y = 430; y < 580; y += 12) {
      for (let x = 850; x < 1040; x += 14) {
        await page.mouse.move(x, y);
        await wait(70);
        if ((await sign.count()) && /^Seat \d+$/.test(await sign.innerText())) {
          Object.assign(chair, { x, y });
          break search;
        }
      }
    }
    if (!chair.x) throw new Error('no free chair found');
    // The first picture: the title about a second after it has opened, as at the end, so that the video runs in a circle.
    await page.goto(url);
    await page.locator('.wall-plane.ready').waitFor();
    await moveTo(900, 330, 50);
    await moveTo(720, 412.5, 50);
    await wait(100);
    await page.waitForTimeout(3000); // for the pictures of the posters
    await wait(600);
  },

  steps: [
    {
      cue: 'Every event is a ticket, and its dots are the real seats',
      async run({ page, moveTo, scrollTo, click, wait }) {
        await moveTo(900, 330, 1100);
        const top = await page.locator('.page-head').evaluate(el => el.getBoundingClientRect().top + scrollY - 20);
        await scrollTo(top, 1100);
        await moveTo(980, 420, 700);
        await click(page.locator('a.poster', { hasText: 'Open Source' }), 700);
      },
    },
    {
      cue: 'The same dots are the chairs of a hall, where a student takes a seat',
      async run({ page, click, moveTo, wait }) {
        await wait(1100);
        await moveTo(chair.x, chair.y, 900);
        await wait(250);
        await page.mouse.click(chair.x, chair.y);
        await wait(600);
        await click(page.getByRole('button', { name: /^Take seat/ }), 700);
        await wait(1800);
        await click(page.getByRole('complementary').getByRole('link', { name: 'Open my ticket' }), 600);
        await wait(1200);
      },
    },
    {
      cue: 'The admin checks the ticket in, and the guest sits down',
      async run({ page, click, moveTo, wait }) {
        const code = await page.locator('.ticket-code').innerText();
        await become(page, 'admin', '/manage/5', '.hall canvas');
        await wait(800);
        await click(page.getByLabel('Ticket code'));
        for (const letter of code) {
          await page.keyboard.press(letter);
          await wait(110);
        }
        await wait(200);
        await page.keyboard.press('Enter');
        await wait(2600);
        // Back to the first picture, so that the video runs in a circle.
        await become(page, 'student', '/', '.hero');
        await wait(300);
        await moveTo(720, 412.5, 500);
        await wait(300);
      },
    },
  ],
};
