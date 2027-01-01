// The start screen plays by itself. In the round a script steers: it reads the state of the game from React.
function readGame() {
  const start = document.querySelector('main');
  let fiber = start[Object.keys(start).find(key => key.startsWith('__reactFiber$'))];
  while (fiber.return) fiber = fiber.return;
  const open = [fiber.stateNode.current]; // the tree that is on the screen now, the other one can be a step behind
  while (open.length) {
    const next = open.pop();
    for (let hook = next.memoizedState; hook && typeof hook === 'object'; hook = hook.next) {
      if (hook.memoizedState?.snake) return hook.memoizedState;
    }
    if (next.sibling) open.push(next.sibling);
    if (next.child) open.push(next.child);
  }
}

const ways = { Up: [0, -1], Down: [0, 1], Left: [-1, 0], Right: [1, 0] };
const opposite = { Up: 'Down', Down: 'Up', Left: 'Right', Right: 'Left' };

async function until({ wait }, test, seconds = 20) {
  for (let i = 0; i < seconds * 30; i += 1) {
    if (await test()) return;
    await wait(33);
  }
  throw new Error(`not seen in ${seconds} seconds: ${String(test).replace(/\s+/g, ' ').slice(0, 90)}`);
}

// Turns towards the fruit, and to the scissors as soon as they are there.
async function steer(page) {
  const game = await page.evaluate(`(${readGame})()`);
  if (game.status !== 'running') throw new Error('the script lost the game too early');
  const turn = game.turns.at(-1) ?? game.direction;
  const now = turn[0] + turn.slice(1).toLowerCase();
  const body = game.snake.slice(0, -1);
  const target = game.special ?? game.food;
  const isFree = (x, y) => x >= 0 && y >= 0 && x < game.columns && y < game.rows && !body.some(cell => cell.x === x && cell.y === y);
  const far = cell => Math.abs(cell.x - target.x) + Math.abs(cell.y - target.y);
  const best = Object.entries(ways)
    .filter(([way]) => way !== opposite[now])
    .map(([way, [x, y]]) => ({ way, x: game.snake[0].x + x, y: game.snake[0].y + y }))
    .filter(({ x, y }) => isFree(x, y))
    .sort((a, b) => far(a) - far(b) || (b.way === now) - (a.way === now))[0];
  if (best && best.way !== now) await page.keyboard.press(`Arrow${best.way}`);
}

const isLit = (page, name) => page.locator('.menu .is-on', { hasText: name }).count();

export default {
  url: 'https://krrish41.github.io/Snake-game/',
  viewport: { width: 1040, height: 650 },
  poster: 1,
  quality: { h264: 27, av1: 43 }, // waves of light run over hundreds of tiles, that needs room
  // Eleven missions are done, so that two more snakes are open and the next mission ends a set.
  // The fruit comes at random places. With a fixed start of the chances every recording is the same. The round has a
  // start of its own, so that a change in the steps before it doesn't make it another round.
  init: seed => {
    let state = 14;
    addEventListener('click', event => {
      if (event.target.closest?.('.play')) state = seed ?? 10;
    }, true);
    Math.random = () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    localStorage.setItem('snake-progress', JSON.stringify({ done: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], look: { snake: 0, field: 0 }, mode: 'missions' }));
  },
  // Starts while the snake carries its light over the letters.
  async prepare(tools) {
    const { page } = tools;
    await page.locator('.play').waitFor();
    await tools.moveTo(900, 480);
    await until(tools, () => isLit(page, 'Slow time'));
    await tools.wait(1700);
  },
  steps: [
    {
      cue: 'The snake is the only lamp, and its light runs over the letters',
      async run({ wait }) {
        await wait(1300);
      },
    },
    {
      cue: 'A click on a special food: the snake comes and shows what it does',
      async run({ page, click, wait, moveTo }) {
        await click(page.getByRole('button', { name: 'Magnet', exact: true }), 700);
        await wait(250);
        await moveTo(880, 540, 600); // away from the words
        await wait(2900);
      },
    },
    {
      cue: 'Finished missions have opened other snakes and floors',
      async run({ click, wait, moveTo }) {
        await click('.look--eel', 800);
        await wait(600);
        await click('.play', 700);
        await moveTo(1030, 560, 300); // away from the board
      },
    },
    {
      cue: 'The scissors cut off the tail, and that is the mission',
      async run(tools) {
        const { page } = tools;
        await until(tools, async () => {
          await steer(page);
          return (await page.locator('.mission--done').count()) === 3;
        });
      },
    },
    {
      cue: 'The third lamp is on, a wave of light runs out, and the floor turns to copper',
      async run(tools) {
        let frames = 0;
        await until(tools, async () => {
          await steer(tools.page);
          frames += 1;
          return frames > 75;
        });
      },
    },
    {
      cue: 'Every opened snake and floor stays, one click changes them',
      async run({ page, click, wait, moveTo }) {
        await page.keyboard.press('Escape');
        await click(page.getByRole('button', { name: 'Menu', exact: true }), 600);
        await moveTo(880, 330, 600); // away from Play, which lies under Menu
        await wait(300);
        await click('.look--lime', 700);
        await wait(350);
        await click('.look--tiles', 350);
        await moveTo(900, 480, 700); // the pointer ends where it began, and so do snake and floor
        await wait(2500);
      },
    },
  ],
};
