// Tasks stay in the browser, the page has no server. SITES=http://localhost:5310/ records the local pages.
const day = shift => new Date(Date.now() + shift * 86_400_000).toLocaleDateString('sv');
const task = (title, more = {}) => ({ id: title, title, completed: false, priority: 'medium', createdAt: new Date().toISOString(), ...more });
const TASKS = [
  task('Return the library books', { dueDate: day(-2) }),
  task('Send the lab report', { priority: 'high', dueDate: day(2) }),
  task('Water the plants'),
  ...Array.from({ length: 13 }, (_, i) => task(`Done ${i}`, { completed: true, priority: i % 5 === 2 ? 'high' : 'medium' })),
];
const tick = (page, name) => page.getByRole('checkbox', { name, exact: true });

export default {
  url: `${process.env.SITES ?? 'https://krrish41.github.io/'}To-Do-List/`,
  note: 'The tasks are examples.',
  viewport: { width: 1120, height: 700 },
  poster: 0.3,

  async prepare({ page }) {
    await page.evaluate(tasks => localStorage.setItem('todo-list-storage', JSON.stringify({ state: { tasks, filter: 'active' }, version: 0 })), TASKS);
    await page.reload();
    await page.waitForTimeout(5500); // until the heap lies still
  },

  steps: [
    {
      cue: 'Tick a task off: its strip is crumpled up and lands on the heap',
      async run({ page, click, wait }) {
        await wait(900);
        await click(tick(page, 'Return the library books'), 700);
        await page.waitForTimeout(1500);
      },
    },
    {
      cue: 'A new task, with its own calendar. High priority is yellow paper',
      async run({ page, type, click, wait }) {
        await type('.new-task', 'Book the train home', 50);
        await click(page.getByRole('button', { name: 'Due date' }), 450);
        await page.waitForTimeout(700);
        await click(page.getByRole('button', { name: 'Next Monday' }), 500);
        await wait(300);
        await click('.pill:has(input)', 400);
        await wait(250);
        await click('.add-button', 500);
        await wait(900);
      },
    },
    {
      cue: 'The heap can be pushed around',
      async run({ moveTo, wait }) {
        await moveTo(620, 660, 700);
        await moveTo(60, 640, 650);
        await moveTo(460, 655, 550);
        await wait(300);
      },
    },
    {
      cue: 'And then nothing is left',
      async run({ page, click, wait }) {
        for (const name of ['Send the lab report', 'Water the plants', 'Book the train home']) {
          await click(tick(page, name), 420);
          await page.waitForTimeout(420); // until the strip is gone
        }
        await wait(2600);
      },
    },
  ],
};
