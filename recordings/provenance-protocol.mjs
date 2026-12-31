// The live marketplace with a test wallet that owns nothing and refuses to sign. Nothing is uploaded or sent.
export default {
  url: 'https://provenance-protocol.vercel.app/mint',
  hold: '**/api/upload',
  viewport: { width: 1200, height: 750 },
  poster: 9,

  init: () => {
    const account = '0x1111111111111111111111111111111111111111';
    const refuse = (code, message) => { throw Object.assign(new Error(message), { code }); };
    const provider = {
      on() {},
      removeListener() {},
      async request({ method }) {
        if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [account];
        if (method === 'eth_chainId') return '0x22';
        return refuse(4200, `The test wallet does not support ${method}`);
      },
    };
    const icon = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1H0z" fill="gray"/></svg>';
    const detail = Object.freeze({ info: { uuid: 'a1b2', name: 'Test wallet', icon, rdns: 'test.wallet' }, provider });
    const announce = () => dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }));
    addEventListener('eip6963:requestProvider', announce);
    announce();
  },

  async prepare({ page, wait }) {
    await page.locator('#mint-name').waitFor(); // the page connects the test wallet by itself
    await page.evaluate(() => scrollTo({ top: 190, behavior: 'instant' }));
    await wait(800);
  },

  steps: [
    {
      cue: 'Name the piece and describe it',
      async run({ type, wait }) {
        await wait(400);
        await type('#mint-name', 'Interference, study 1', 50);
        await type('#mint-description', 'Two waves meet. Drawn by a short script.', 38);
      },
    },
    {
      cue: 'Set a price and choose a picture',
      async run({ page, type, point, wait }) {
        await type('#mint-price', '2.5', 110);
        await point(page.locator('label', { has: page.locator('input[type=file]') }));
        await page.getByLabel('Image').setInputFiles({ name: 'interference.png', mimeType: 'image/png', buffer: await artwork(page) });
        await wait(1800);
      },
    },
    {
      cue: 'Before anything is uploaded or paid, the site tries the transaction out',
      async run({ page, click, wait }) {
        await click(page.getByRole('button', { name: /Mint & List/i }));
        await wait(3500);
      },
    },
    {
      cue: 'The test wallet is empty, so it stops here and says why',
      run: ({ wait }) => wait(2500),
    },
  ],
};

async function artwork(page) {
  const url = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 600 });
    const context = canvas.getContext('2d');
    const picture = context.createImageData(600, 600);
    for (let y = 0; y < 600; y++) {
      for (let x = 0; x < 600; x++) {
        const wave = Math.sin(Math.hypot(x - 180, y - 220) / 9) + Math.sin(Math.hypot(x - 430, y - 390) / 9);
        const light = (wave + 2) / 4;
        picture.data.set([30 + 210 * light, 40 + 150 * light ** 2, 90 + 60 * (1 - light), 255], (y * 600 + x) * 4);
      }
    }
    context.putImageData(picture, 0, 0);
    return canvas.toDataURL('image/png');
  });
  return Buffer.from(url.split(',')[1], 'base64');
}
