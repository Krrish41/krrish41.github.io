// The home page of ChameleonShell: the animal takes the text that is typed, and its colour shows what the engine found.
// The engine is the real one. On the published page it runs in the browser, and nothing that is typed leaves it.
const command = async ({ page, click, wait }, text, after) => {
  await click('#hero-cmd-input', 400);
  await page.locator('#hero-cmd-input').fill('');
  await page.keyboard.type(text, { delay: 40 });
  await wait(150);
  await page.keyboard.press('Enter');
  await wait(after);
};

export default {
  url: 'https://krrish41.github.io/chameleonshell/',
  viewport: { width: 1408, height: 880 },
  poster: 0.3,
  quality: { h264: 28, av1: 46 },

  async prepare({ page, point, wait }) {
    // The first command loads the engine, about 7 MB. That wait is not part of the recording.
    await page.evaluate(() => window.csEngine.call('execute', 'true', 'both'));
    // The page draws a ring around the pointer. In the video the pointer of the recorder is enough.
    await page.addStyleTag({ content: '#custom-cursor-dot, #custom-cursor-ring { display: none !important; }' });
    await point('#skin-reveal', 50); // on a button there is no lens, so the first picture shows the whole animal
    await wait(2500);
  },

  steps: [
    {
      cue: 'It looks like a server. Behind the lens are the notes of the engine',
      async run({ page, moveTo, wait }) {
        const stage = await page.locator('#skin-stage').boundingBox();
        await wait(900);
        await moveTo(stage.x + stage.width * 0.4, stage.y + stage.height * 0.45, 700);
        await wait(500);
        await moveTo(stage.x + stage.width * 0.7, stage.y + stage.height * 0.5, 900);
      },
    },
    {
      cue: 'An intruder looks around, and the skin takes the command',
      run: (tools) => command(tools, 'uname -a', 1900),
    },
    {
      cue: 'Without the skin: what the engine wrote down',
      async run({ page, click, moveTo, wait }) {
        await click('#drawer-dismiss-btn', 400);
        const button = await page.locator('#skin-reveal').boundingBox();
        await moveTo(button.x + button.width / 2, button.y - 190, 450); // over the animal, not over the small text
        await click('#skin-reveal', 250);
        await wait(2100);
        await click('#skin-reveal', 50);
      },
    },
    {
      cue: 'The attempt to read the password hashes is recognised and becomes a firewall rule',
      run: (tools) => command(tools, 'cat /etc/shadow', 3600),
    },
  ],
};
