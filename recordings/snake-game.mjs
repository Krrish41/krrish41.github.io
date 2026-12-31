// A script plays: it reads the state of the game from React and turns towards the fruit, which comes at random places.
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
const isOver = page => page.locator('main[data-status=gameover]').waitFor({ timeout: 8000 });

async function playTo(page, score) {
  const end = Date.now() + 15_000;
  while (Date.now() < end) {
    const game = await page.evaluate(`(${readGame})()`);
    if (game.score >= score) return;
    if (game.status !== 'running') throw new Error('the script lost the game too early');
    const turn = game.turns.at(-1) ?? game.direction;
    const now = turn[0] + turn.slice(1).toLowerCase();
    const body = game.snake.slice(0, -1);
    const isFree = (x, y) => x >= 0 && y >= 0 && x < game.columns && y < game.rows && !body.some(cell => cell.x === x && cell.y === y);
    const far = cell => Math.abs(cell.x - game.food.x) + Math.abs(cell.y - game.food.y);
    const best = Object.entries(ways)
      .filter(([way]) => way !== opposite[now])
      .map(([way, [x, y]]) => ({ way, x: game.snake[0].x + x, y: game.snake[0].y + y }))
      .filter(({ x, y }) => isFree(x, y))
      .sort((a, b) => far(a) - far(b) || (b.way === now) - (a.way === now))[0];
    if (best && best.way !== now) await page.keyboard.press(`Arrow${best.way}`);
    await page.waitForTimeout(30);
  }
  throw new Error(`no ${score} points in 15 seconds`);
}

// Steers to the nearest wall, so that the round doesn't end with a long way.
async function hitTheWall(page) {
  const game = await page.evaluate(`(${readGame})()`);
  const { x, y } = game.snake[0];
  const turn = game.turns.at(-1) ?? game.direction;
  const way = Object.entries({ Up: y, Down: game.rows - 1 - y, Left: x, Right: game.columns - 1 - x })
    .filter(([name]) => name !== opposite[turn[0] + turn.slice(1).toLowerCase()])
    .sort((a, b) => a[1] - b[1])[0][0];
  await page.keyboard.press(`Arrow${way}`);
  await isOver(page);
}

export default {
  url: 'https://krrish41.github.io/Snake-game/',
  viewport: { width: 960, height: 600 },
  poster: 6,
  async prepare({ page }) {
    await page.locator('.play').waitFor();
    await page.waitForTimeout(2500);
  },
  steps: [
    {
      cue: 'The snake is the only light on the floor',
      async run({ page, click, moveTo, wait }) {
        await wait(900);
        await click('.play', 700);
        await moveTo(560, 588, 350); // away from the board
        await playTo(page, 1);
      },
    },
    {
      cue: 'The tiles rise and write the score, and the snake climbs over them',
      async run({ page }) {
        await playTo(page, 5);
        await page.waitForTimeout(500);
      },
    },
    {
      cue: 'The wall ends the round, and the best score stays in the browser',
      async run({ page, wait }) {
        await hitTheWall(page);
        await wait(2600);
      },
    },
  ],
};
