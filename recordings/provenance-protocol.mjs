// The real marketplace on this computer, with a private chain and sample pieces, because a mint on SCAI costs real money.
// provenance-protocol\scripts\video-stage.mjs starts all of it: chain, sample pieces and website. Start it first.
const SITE = 'http://127.0.0.1:5205';
let picture; // drawn by the stage

export default {
  url: 'about:blank', // the page opens in prepare(), when the stand-in for the explorer is in place
  viewport: { width: 1200, height: 750 },
  note: 'Recorded on my computer with a private chain, a test wallet and sample pieces, because a mint on SCAI Mainnet costs real money.',
  poster: 1,

  // A wallet for the page that passes everything on to the private chain. It has no key: the chain signs by itself.
  init: () => {
    const node = 'http://127.0.0.1:8649';
    const ask = async (method, params = []) => {
      const response = await fetch(node, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
      const { result, error } = await response.json();
      if (error) throw Object.assign(new Error(error.message), { code: error.code });
      return result;
    };
    let account = null;
    const accounts = async () => [account ??= (await (await fetch('/stage.json')).json()).visitor];
    const provider = {
      on() {},
      removeListener() {},
      request: ({ method, params }) => (['eth_accounts', 'eth_requestAccounts'].includes(method) ? accounts() : ask(method, params)),
    };
    const icon = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1H0z" fill="gray"/></svg>';
    const detail = Object.freeze({ info: { uuid: 'a1b2', name: 'Test wallet', icon, rdns: 'test.wallet' }, provider });
    const announce = () => dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail }));
    addEventListener('eip6963:requestProvider', announce);
    announce();
  },

  async prepare({ page }) {
    picture = Buffer.from(await (await fetch(`${SITE}/stage/new-piece.jpg`)).arrayBuffer());
    await page.route('https://explorer.securechain.ai/api?**', async (route) => {
      const response = await route.fetch({ url: route.request().url().replace('https://explorer.securechain.ai', `${SITE}/explorer`) });
      return route.fulfill({ response });
    });

    await page.goto(`${SITE}/mint`);
    await page.locator('#mint-name').waitFor(); // the page connects the test wallet by itself
    // Everything is loaded once, so that nothing waits in the picture.
    await page.goto(`${SITE}/explore`);
    await page.getByRole('link', { name: 'Interference, Study 1' }).waitFor();
    await page.waitForTimeout(1500);
    await page.goto(`${SITE}/token/4`);
    await page.getByRole('button', { name: 'Turn over' }).waitFor();
    await page.waitForTimeout(2500);
  },

  steps: [
    {
      cue: 'Every piece is a seal. Its 64 teeth are the transaction that made it',
      async run({ page, moveTo, click, wait }) {
        await moveTo(210, 250, 700);
        await moveTo(560, 470, 900);
        await wait(200);
        await click(page.getByRole('navigation').getByRole('link', { name: 'Mint', exact: true }), 450);
      },
    },
    {
      cue: 'A new one needs a picture, a name and a price',
      async run({ page, click, point, wait }) {
        await page.locator('#mint-name').waitFor();
        await point(page.locator('label', { has: page.locator('input[type=file]') }), 450);
        await page.getByLabel('Image').setInputFiles({ name: 'night-garden.jpg', mimeType: 'image/jpeg', buffer: picture });
        await wait(300);
        await click('#mint-name', 350);
        await page.keyboard.type('Night Garden', { delay: 20 });
        await click('#mint-description', 250);
        await page.keyboard.insertText('Threads that follow the wind.');
        await wait(150);
        await click('#mint-price', 250);
        await page.keyboard.type('0.6', { delay: 60 });
        await wait(300);
      },
    },
    {
      cue: 'The mint cuts its teeth, and it is for sale',
      async run({ page, click, wait }) {
        await click(page.getByRole('button', { name: /Mint & List/i }), 400);
        await page.getByText('Your NFT Is for Sale').waitFor();
        await wait(2300);
      },
    },
    {
      cue: 'A second wallet buys it, and the line reaches the new owner',
      async run({ page, click, scrollTo, wait }) {
        await fetch(`${SITE}/stage/buy`);
        await click(page.getByRole('link', { name: 'See its page' }), 400);
        await page.getByText('Sold for 0.6 SCAI').waitFor();
        await wait(300);
        const top = await page.getByText('owned by').evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
        await scrollTo(top - 470, 1500);
        await wait(1100);
        await scrollTo(0, 900);
        await wait(2100);
      },
    },
  ],
};
