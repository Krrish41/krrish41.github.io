// The live game, steered by a small script that presses the arrow keys.
// Its server is held back: opening the page would create a pilot in the live database.
export default {
  url: 'https://krrish41.github.io/space-cargo-runner/',
  hold: /onrender\.com/,
  poster: 6,
  quality: { h264: 27, av1: 42 },

  // The game keeps its state private. This catches the Phaser game object when it is created.
  init: () => {
    Object.defineProperty(Object.prototype, 'pendingDestroy', {
      configurable: true,
      set(value) {
        Object.defineProperty(this, 'pendingDestroy', { value, writable: true, enumerable: true, configurable: true });
        if ('isBooted' in this) window.recordedGame = this;
      },
    });
  },

  async prepare({ page, wait }) {
    await page.getByRole('button', { name: 'Dismiss briefing' }).click();
    await wait(1200);
  },

  steps: [
    {
      cue: 'Start a run. No account needed',
      async run({ page, click, moveTo, wait }) {
        await wait(700);
        await click(page.getByRole('button', { name: 'Start engine' }));
        await moveTo(930, 330, 400);
      },
    },
    { cue: 'Steer with the arrow keys and catch the cargo', run: ({ page }) => fly(page, 6500) },
    { cue: 'A hit costs hull or fuel, and it keeps getting faster', run: ({ page }) => fly(page, 7000) },
    {
      cue: 'Pause at any moment',
      async run({ page, wait }) {
        await page.keyboard.press('p');
        await wait(2200);
      },
    },
  ],
};

async function fly(page, ms) {
  const until = Date.now() + ms;
  let held = '';
  while (Date.now() < until) {
    const direction = await page.evaluate(() => {
      const { sim } = window.recordedGame.scene.getScene('MainScene');
      if (!sim) return 0;
      const hazards = ['Asteroid', 'Mine', 'Debris'];
      const nearest = [...sim.entities].sort((a, b) => b.y - a.y);
      const threat = nearest.find(e => hazards.includes(e.kind) && e.y < sim.shipY + 60 && sim.shipY - e.y < 330 && Math.abs(e.x - sim.shipX) < e.reach + 60);
      if (threat) {
        const away = threat.x < sim.shipX ? 1 : -1;
        const cornered = away === 1 ? sim.shipX > sim.setup.width - 60 : sim.shipX < 60;
        return cornered ? -away : away;
      }
      const goal = nearest.find(e => !hazards.includes(e.kind) && e.y < sim.shipY);
      return !goal || Math.abs(goal.x - sim.shipX) < 12 ? 0 : Math.sign(goal.x - sim.shipX);
    });
    const key = { '-1': 'ArrowLeft', 0: '', 1: 'ArrowRight' }[direction];
    if (key !== held) {
      if (held) await page.keyboard.up(held);
      if (key) await page.keyboard.down(key);
      held = key;
    }
    await page.waitForTimeout(25);
  }
  if (held) await page.keyboard.up(held);
}
