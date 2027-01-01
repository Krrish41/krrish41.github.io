// Tasks stay in the browser, the page has no server.
const button = (page, name) => page.getByRole('button', { name });
const day = shift => new Date(Date.now() + shift * 86_400_000).toLocaleDateString('sv');

export default {
  url: 'https://krrish41.github.io/To-Do-List/',
  viewport: { width: 1216, height: 760 },
  poster: 15.2,

  // The list has a few tasks already, one of them late.
  async prepare({ page }) {
    const field = page.locator('input[placeholder^="Add a new task"]').first();
    for (const [text, due] of [['Buy milk'], ['Send the report', day(-1)], ['Call the bank']]) {
      await field.fill(text);
      if (due) await page.locator('input[type="date"]').first().fill(due);
      await field.press('Enter');
      await page.waitForTimeout(150);
    }
    await page.evaluate(() => document.activeElement.blur());
    await page.waitForTimeout(600);
  },

  steps: [
    {
      cue: 'Drag a task to the top, or move it with the arrow keys',
      async run({ page, moveTo, point, wait }) {
        const handles = button(page, /^Move /);
        await point(handles.last(), 500);
        const [top, start] = [await handles.first().boundingBox(), await handles.last().boundingBox()];
        await page.mouse.down();
        await moveTo(start.x + start.width / 2, top.y - 6, 1300);
        await wait(150);
        await page.mouse.up();
        await wait(900);
      },
    },
    {
      cue: 'Add a task with a due date and high priority',
      async run({ page, type, point, click, wait }) {
        await type('input[placeholder^="Add a new task"]', 'Book the train', 55);
        await point('input[type="date"]', 450);
        await page.locator('input[type="date"]').first().fill(day(3));
        await wait(300);
        await click('input[type="checkbox"]', 400);
        await click(button(page, 'Add').first(), 500);
        await wait(1100);
        await click(page.getByRole('checkbox', { name: 'Buy milk' }), 700);
        await wait(900);
      },
    },
    {
      cue: 'Press Ctrl K and type what you want to see: only overdue tasks',
      async run({ page, wait }) {
        await page.keyboard.press('Control+k');
        await wait(600);
        await page.keyboard.type('over', { delay: 130 });
        await wait(700);
        await page.keyboard.press('Enter');
        await wait(1500);
      },
    },
    {
      cue: 'All of them again, in the dark theme',
      async run({ page, click, wait }) {
        await click(button(page, /^All/).first(), 600);
        await wait(500);
        await click(button(page, /^Switch to dark/), 700);
        await wait(2600);
      },
    },
  ],
};
