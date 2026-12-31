// Sample data in the browser, no server. It is noon in the recording, because the event of the day starts at 18:00.
const url = 'https://krrish41.github.io/CampusConnect/';

export default {
  url,
  viewport: { width: 1200, height: 750 },
  poster: 0.5,

  async prepare({ page, wait }) {
    const noon = new Date();
    noon.setHours(12, 0, 0, 0);
    await page.clock.setFixedTime(noon);
    await page.goto(`${url}#/login`);
    await page.reload({ waitUntil: 'load' });
    await page.getByRole('button', { name: 'Fill in student' }).click();
    await page.getByRole('button', { name: 'Log in', exact: true }).last().click();
    await page.getByRole('button', { name: 'Register for Spring Hackathon' }).waitFor();
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(1500);
  },

  steps: [
    {
      cue: 'Every event is a ticket, and its picture is the real seating plan',
      async run({ moveTo, wait }) {
        await wait(300);
        await moveTo(960, 230, 1000);
        await moveTo(800, 500, 1100);
        await moveTo(1000, 480, 600);
      },
    },
    {
      cue: 'A student books a seat, and the ticket is printed',
      async run({ page, click, scrollTo, wait }) {
        const button = page.getByRole('button', { name: 'Register for Spring Hackathon' });
        const top = await button.evaluate(el => el.getBoundingClientRect().top + scrollY - 420);
        await scrollTo(top, 1300);
        await wait(300);
        await click(button, 600);
        await wait(3000);
      },
    },
    {
      cue: 'At the door the stub is pulled off, and the guest is checked in',
      async run({ page, click, moveTo, wait }) {
        await click(page.getByRole('link', { name: 'Open my ticket' }).last(), 700);
        await wait(900);
        const stub = await page.locator('.can-tear .ticket-stub').first().boundingBox();
        const [x, y] = [stub.x + stub.width / 2, stub.y + stub.height * 0.45];
        await moveTo(x, y, 900);
        await page.mouse.down();
        await wait(250);
        await moveTo(x + 190, y + 40, 1100);
        await page.mouse.up();
        await wait(3300);
      },
    },
  ],
};
