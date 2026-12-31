// The Live Lab of ChameleonShell: one keyboard, two fake servers. The engine runs in the page, all keys are made up.
export default {
  url: 'https://krrish41.github.io/chameleonshell/lab/',
  viewport: { width: 1200, height: 750 },
  poster: 7,

  async prepare({ page, wait }) {
    // The first command loads the engine, about 7 MB. That wait is not part of the recording.
    await page.locator('#terminal-cmd-input').fill('true');
    await page.locator('#terminal-cmd-input').press('Enter');
    await page.waitForFunction(() => document.querySelector('#cs-latency-badge').textContent.includes('ms'), null, { timeout: 60_000 });
    await page.locator('#lab-reset-btn').click();
    await wait(1500);
    await page.evaluate(() => {
      const top = document.querySelector('#cs-terminal-body').getBoundingClientRect().top + scrollY;
      scrollTo({ top: top - 170, behavior: 'instant' });
    });
    await wait(600);
  },

  steps: [
    {
      cue: 'One command goes to two fake servers',
      async run({ page, type, wait }) {
        await wait(500);
        await type('#terminal-cmd-input', 'nohup sleep 600 &', 50);
        await page.keyboard.press('Enter');
        await wait(1300);
      },
    },
    {
      cue: 'Left, the engine still has the job. Right, a table of fixed answers gives itself away',
      async run({ page, wait }) {
        await page.keyboard.type('ps aux | grep sleep', { delay: 50 });
        await page.keyboard.press('Enter');
        await wait(3000);
      },
    },
    {
      cue: 'An intruder asks the cloud server for its keys and gets made-up ones',
      async run({ page, click, wait }) {
        await click(page.getByRole('button', { name: 'Cloud Role Credentials' }));
        await wait(4200);
      },
    },
    {
      cue: 'The step is matched to a known attack technique',
      async run({ page, scrollTo, moveTo, wait }) {
        const top = await page.locator('#mitre-tactics-grid').evaluate(e => e.getBoundingClientRect().top + scrollY);
        await Promise.all([scrollTo(top - 40, 1400), moveTo(700, 420, 1000)]);
        await wait(3000);
      },
    },
  ],
};
