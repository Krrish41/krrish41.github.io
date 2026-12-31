// Only two people can sign in to the live app. Without a database the same app shows sample data:
// build it from https://github.com/Krrish41/two-do and serve the folder dist at the address below.
const add = async (page, task, priority) => {
  await page.getByPlaceholder('Add a task for today...').fill(task);
  await page.getByRole('button', { name: priority, exact: true }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
};
const tick = (page, task) => page.getByText(task).first()
  .locator('xpath=ancestor::div[.//button[@aria-label="Mark as complete"]][1]').getByLabel('Mark as complete');

export default {
  url: 'http://127.0.0.1:5376/#/today',
  viewport: { width: 1040, height: 650 },
  note: 'Only its two users can sign in, so the recording shows sample data on my computer.',
  poster: 5,
  async prepare({ page }) {
    await add(page, 'Buy the tickets for the night train', 'Med');
    await page.waitForTimeout(800);
  },
  steps: [
    {
      cue: 'A task for today is there for both',
      async run({ page, type, click, wait }) {
        await type(page.getByPlaceholder('Add a task for today...'), 'Pack the telescope', 35);
        await click(page.getByRole('button', { name: 'Urgent', exact: true }), 250);
        await click(page.getByRole('button', { name: 'Add', exact: true }), 500);
        await wait(700);
      },
    },
    {
      cue: 'Both can write in the same note',
      async run({ page, click, wait }) {
        await click(page.getByRole('link', { name: /^Notes/ }).first());
        await wait(200);
        await click(page.getByRole('button', { name: /^Weekend Getaway/ }).first());
        await wait(200);
        await click(page.locator('[contenteditable=true] p').last(), 500);
        await page.keyboard.press('End');
        await page.keyboard.press('Enter');
        await page.keyboard.type('Train on Friday at 21:40.', { delay: 35 });
        await wait(500);
        await page.keyboard.press('Escape');
        await wait(500);
      },
    },
    {
      cue: 'What is done moves the bar at the top',
      async run({ page, click, wait }) {
        await click(page.getByRole('link', { name: /^Today/ }).first());
        await wait(400);
        // From the bottom up: a done task leaves the list, and the ones below it move.
        for (const task of ['Review product roadmap', 'Buy the tickets', 'Pack the telescope']) {
          await click(tick(page, task), 350);
        }
        await wait(1000);
      },
    },
    {
      cue: 'And it has a dark side',
      async run({ page, click, wait }) {
        await click(page.getByLabel('Toggle theme').first());
        await wait(2300);
      },
    },
  ],
};
