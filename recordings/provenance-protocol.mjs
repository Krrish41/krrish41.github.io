// The real marketplace on this computer, with a private chain and copies of the real pieces, because a purchase on SCAI costs real money.
// Chain, pieces and website have to run on this computer before it starts.
// The loading between two pages is cut out between record.mjs and encode.mjs, at the times in .frames/provenance-protocol/cuts.json.
import { writeFile } from 'node:fs/promises';

const SITE = 'http://127.0.0.1:5205';
let picture; // drawn by the stage
let began; // when the video starts
const cuts = [];

/** What happens in `work` is not in the video. */
async function leaveOut(work) {
  const from = Date.now();
  await work();
  cuts.push([(from - began) / 1000, (Date.now() - began) / 1000]);
}
const press = async (page) => { await page.mouse.down(); await page.mouse.up(); };

const isDrawn = page => page.waitForFunction(() => {
  const canvas = document.querySelector('main canvas');
  return canvas && getComputedStyle(canvas).opacity === '1';
}, null, { timeout: 60_000 });

/** The page has glided to this text. */
const arrival = (page, part) => page.waitForFunction(index => document.querySelectorAll('.part')[index].style.opacity === '1', part);

export default {
  url: 'about:blank', // the page opens in prepare(), when the stand-in for the explorer is in place
  viewport: { width: 1200, height: 750 },
  note: 'Recorded on my computer, with a private chain, a test wallet and copies of the nine real pieces. My own seal and the purchase are samples, and the loading is cut out.',
  poster: 3.5,
  quality: { h264: 26, av1: 42 }, // otherwise larger than the 4.0 and 2.5 MB that the site allows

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
    await page.goto(`${SITE}/token/9`);
    await page.getByRole('button', { name: 'Turn over' }).waitFor();
    await page.goto(`${SITE}/explore`);
    await page.getByRole('heading', { name: 'Paradox Engine' }).first().waitFor();
    await isDrawn(page);
    await page.waitForTimeout(1500);
    // The seal on the first screen is struck right after this.
    await page.goto(SITE);
    await isDrawn(page);
  },

  steps: [
    {
      cue: 'Nine NFTs. Each is a seal that shines in the colour of its picture',
      async run({ moveTo, wait }) {
        began = Date.now();
        await wait(1500);
        await moveTo(330, 190, 800);
        await wait(600);
      },
    },
    {
      cue: 'Any picture becomes one at once. Its edge is the SHA-256 of the file',
      async run({ page, point, moveTo, wait }) {
        await point(page.locator('label', { has: page.locator('input[type=file]') }).first(), 650);
        await page.locator('input[type=file]').first().setInputFiles({ name: 'night-garden.jpg', mimeType: 'image/jpeg', buffer: picture });
        await page.getByText('This one is yours').waitFor();
        await moveTo(610, 690, 700);
        await wait(1700);
      },
    },
    {
      cue: 'Scrolling shows the parts of a seal: the edge, the layers, the back',
      async run({ page, wait }) {
        for (const part of [2, 3, 4]) {
          // The page stays where it is left. From nearly half the way on it goes to the next part by itself.
          for (let notch = 0; notch < 4; notch++) {
            await page.mouse.wheel(0, 100);
            await wait(60);
          }
          await arrival(page, part);
          await wait(part === 4 ? 2100 : 500); // the name on the back can be read
        }
      },
    },
    {
      cue: 'The gallery is a room. One click buys the piece in front',
      async run({ page, point, click, moveTo, wait }) {
        await point(page.getByRole('navigation').getByRole('link', { name: 'Gallery', exact: true }), 550);
        await wait(150);
        await leaveOut(async () => {
          await press(page);
          await page.getByText('1 of 9').waitFor();
          await isDrawn(page);
          await wait(900); // the drawings below fade
        });
        await wait(700);
        await click(page.getByRole('button', { name: 'Next piece' }), 400);
        await page.getByText('2 of 9').waitFor();
        await wait(1000);
        await click(page.getByRole('button', { name: 'Buy', exact: true }), 400);
        await page.getByText('Purchase successful!').waitFor();
        await moveTo(610, 690, 400);
        await wait(1000);
      },
    },
    {
      cue: 'The contract handed over the NFT and the money in one step',
      async run({ page, point, moveTo, wait }) {
        await point(page.locator('header').getByRole('link', { name: 'Provenance' }), 600);
        await wait(150);
        await leaveOut(async () => {
          await press(page);
          await isDrawn(page);
          await wait(4200); // the edge is struck, and the message of the purchase goes
        });
        await moveTo(720, 412, 700); // where the video begins
        await wait(1300);
        await writeFile(new URL('../.frames/provenance-protocol/cuts.json', import.meta.url), JSON.stringify(cuts));
      },
    },
  ],
};
