// The game on this computer, with a local server and sample pilots, because the live leaderboard is not for test runs.
// space-cargo-runner\scripts\video-stage.mjs starts all of it and puts the sample pilots into a local database.
/** Nobody's wallet: an address that was made up for the sample pilot. The page only reads it. */
const WALLET = '0x5CA1ab1E5CA1ab1E5CA1ab1E5CA1ab1E5CA1ab1E';

/** The sample pilot of this recording, as the stage puts it into the local database. */
export const PILOT = {
  id: '00000000-0000-4000-8000-000000000041',
  key: 'sample-key-for-the-recording-on-a-local-pc0',
  username: 'Comet',
  wallet: WALLET.toLowerCase(),
  ticket: '00000000-0000-4000-8000-000000000042',
  seed: 252,
  /** With this seed and the pilot below, the run is over after this time. */
  endMs: 122_317,
};

/** The part of the run between these two moments is played without being shown. */
const SHOW_FIRST_MS = 6600;
const SHOW_LAST_MS = 5000;

/**
 * Steers the ship: looks where everything will be when it reaches the ship, and picks the best place.
 * The same run always gives the same steering, and the server plays it again like every other run.
 */
export function pilot(sim) {
  const hazards = ['Asteroid', 'Mine', 'Debris'];
  const worth = { Cargo: 5, 'Data cache': 11, Fuel: sim.fuel < sim.maxFuel * 0.6 ? 14 : 4 };
  const shielded = sim.powerUpEnds.has('Shield');
  const coming = sim.entities.map((e) => {
    const seconds = (sim.shipY - e.y) / (sim.worldSpeed * e.speed);
    return { hazard: hazards.includes(e.kind), seconds, x: e.x + e.drift * seconds, reach: e.reach, worth: worth[e.kind] ?? 16 };
  }).filter((e) => e.seconds > -0.3 && e.seconds < 1.9);
  const value = (place) => {
    let sum = -Math.abs(place - sim.shipX) / 160;
    if (place === sim.aim) sum += 1.5;
    for (const e of coming) {
      const way = 420 * Math.max(0, e.seconds);
      const ship = sim.shipX + Math.max(-way, Math.min(way, place - sim.shipX));
      const gap = Math.abs(e.x - ship);
      if (!e.hazard && gap < 50) sum += e.worth / (1 + Math.max(0, e.seconds));
      if (e.hazard && gap < e.reach + 36 + 26) sum -= (shielded ? 2 : 90) / (0.5 + Math.max(0, e.seconds));
    }
    return sum;
  };
  let best = sim.aim ?? sim.shipX;
  let most = value(best);
  for (let place = 60; place <= sim.setup.width - 60; place += 30) {
    const now = value(place);
    if (now > most) [best, most] = [place, now];
  }
  sim.aim = best;
  return Math.abs(best - sim.shipX) < 9 ? 0 : Math.sign(best - sim.shipX);
}

const inRun = (page, read, value) => page.waitForFunction(read, value, { timeout: 40_000, polling: 'raf' });

export default {
  url: 'http://127.0.0.1:5192/space-cargo-runner/',
  hold: /onrender\.com|scai\.network/,
  viewport: { width: 1200, height: 750 },
  poster: 0.6,
  quality: { h264: 28, av1: 42 },
  note: 'The real game on a local server, with sample pilots and a sample wallet. A small script steers. The middle of the run is skipped.',

  // The sample pilot comes back to this browser, with a wallet that is linked.
  init: `(() => {
    const save = (key, value) => localStorage.setItem(key, value);
    save('scr:key', '${PILOT.key}');
    save('userId', '${PILOT.id}');
    for (const seen of ['tutorialSeen', 'mission:mission-distance', 'mission:mission-cargo', 'achievement:first-haul', 'achievement:five-hundred',
      'achievement:cargo-chain', 'achievement:survivor', 'skin:magenta', 'skin:gold']) save(seen, 'true');
    const answers = { eth_requestAccounts: ['${WALLET}'], eth_accounts: ['${WALLET}'], eth_chainId: '0x22' };
    window.ethereum = { isMetaMask: true, on() {}, removeListener() {}, request: async ({ method }) => {
      if (method in answers) return answers[method];
      throw Object.assign(new Error('Not part of the recording'), { code: 4001 });
    } };
  })()`,

  async prepare({ page, wait }) {
    await inRun(page, () => window.__scr?.store.getState().connection === 'online');
    await page.getByRole('button', { name: 'Link wallet' }).first().click();
    await page.getByText('LINKED').first().waitFor();
    await page.locator('.dock-drawn').waitFor({ state: 'attached' });
    await inRun(page, () => window.__scr.game.scene.isActive('MainScene'));
    await page.evaluate(({ source, first, last, ticket }) => {
      // The run to show is the next one.
      const stock = JSON.parse(localStorage.getItem('scr:tickets'));
      stock.tickets[0] = ticket;
      localStorage.setItem('scr:tickets', JSON.stringify(stock));
      const steer = new Function(`return (${source})`)();
      const scene = window.__scr.game.scene.getScene('MainScene');
      const advance = scene.advance.bind(scene);
      scene.advance = () => advance(steer(scene.sim));
      // Plays the middle in one go. Every step goes through the game, so that the server can repeat the run.
      // Its explosions stay away, or all of them would be seen at once.
      window.skipMiddle = (end) => {
        scene.react = () => {};
        while (scene.sim.elapsedMs < end - last && !scene.sim.over) scene.advance();
        delete scene.react;
      };
      window.firstPartIsOver = () => scene.sim?.elapsedMs >= first;
    }, { source: pilot.toString(), first: SHOW_FIRST_MS, last: SHOW_LAST_MS, ticket: { id: PILOT.ticket, seed: PILOT.seed, speedScale: 1, spawnScale: 1 } });
    await wait(1500);
  },

  steps: [
    {
      cue: 'The ship waits in its hangar, with the record to beat',
      async run({ page, wait, moveTo, point }) {
        await wait(300);
        await moveTo(370, 260, 800);
        await point(page.getByRole('button', { name: 'Start engine' }), 700);
        await wait(150);
      },
    },
    {
      cue: 'Start the engine and fly out into the run',
      async run({ page, click, moveTo }) {
        await click(page.getByRole('button', { name: 'Start engine' }), 100);
        await moveTo(1192, 742, 500);
        await inRun(page, () => window.firstPartIsOver());
      },
    },
    {
      cue: 'Later in the same run: faster, and closer',
      async run({ page, wait }) {
        await page.evaluate((end) => window.skipMiddle(end), PILOT.endMs);
        await inRun(page, () => window.__scr.store.getState().gameState === 'GAME_OVER');
        await wait(1700);
      },
    },
    {
      cue: 'The server has flown the run again: first place',
      async run({ page, click, moveTo, wait }) {
        await click(page.getByRole('button', { name: /menu|exit/i }), 500);
        await wait(250);
        await click(page.getByRole('button', { name: 'Ranks' }), 500);
        await moveTo(1160, 700, 300);
        await wait(2300);
      },
    },
  ],
};
