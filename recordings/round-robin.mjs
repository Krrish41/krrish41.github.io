const button = (page, name) => page.getByRole('button', { name, exact: true });
const isAt = (page, time) => page.waitForFunction(least => Number(document.querySelector('#timeline').value) >= least, time);

export default {
  // Three processes, ten units of work, the CPU changes after two
  url: (process.env.SITE ?? 'https://krrish41.github.io/Round-Robin-CPU-Scheduling-Simulator/') + '?q=2&p=0:5,1:3,3:2',
  viewport: { width: 1280, height: 800 },
  poster: 5,

  async prepare({ page }) {
    await page.locator('.tag:visible').first().waitFor();
    await page.locator('#timeline').evaluate(node => { node.value = 1; node.dispatchEvent(new Event('input')); });
    await page.waitForTimeout(1500);
  },

  steps: [
    {
      cue: 'Every disc is one unit of CPU time',
      async run({ page, click, wait }) {
        await wait(500);
        await click(button(page, 'Play'), 650);
        await isAt(page, 4);
      },
    },
    {
      cue: 'When the quantum is used up, the ring turns to the next process',
      async run({ page, moveTo }) {
        const { width, height } = page.viewportSize();
        await moveTo(width * 0.6, height * 0.42, 800);
        await isAt(page, 8);
        await page.waitForTimeout(300);
      },
    },
    {
      cue: 'Drag the ring to go back in time, and forward again',
      async run({ page, moveTo, wait }) {
        const { width, height } = page.viewportSize();
        await page.mouse.down();
        await moveTo(width * 0.86, height * 0.42, 1100);
        await wait(150);
        await moveTo(width * 0.3, height * 0.42, 1500);
        await wait(250);
        await page.mouse.up();
      },
    },
    {
      cue: 'At the end the whole schedule lies on the belt',
      async run({ page, click, wait }) {
        const end = button(page, 'To the end');
        if (await end.isEnabled()) await click(end, 600);
        await wait(2300);
      },
    },
    {
      cue: 'And the page shows where the time went',
      async run({ page, scrollTo, moveTo, wait }) {
        const top = await page.locator('#results').evaluate(node => node.getBoundingClientRect().top + scrollY);
        await scrollTo(top, 1300);
        // The pointer moves on, so that the browser sends a picture of the place where the scrolling ends.
        await moveTo(page.viewportSize().width * 0.72, page.viewportSize().height * 0.3, 700);
        const rest = await page.locator('#results').evaluate(node => node.getBoundingClientRect().top);
        if (Math.abs(rest) > 2) throw new Error(`the results are ${rest} px away`);
        await wait(2300);
      },
    },
  ],
};