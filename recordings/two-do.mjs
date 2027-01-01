// Only two people can sign in to the live app, so this is the same app on this computer: the repo
// https://github.com/Krrish41/two-do with its local test database and made-up entries. The address below shows it
// twice on one page, in the frames #a and #b, each signed in as one of the two people.
const a = page => page.frameLocator('#a');
const b = page => page.frameLocator('#b');
const tick = (person, task) => person.locator('[data-task-item]', { hasText: task }).getByLabel('Mark as complete');
// What the second person does while the pointer is with the first one
const press = target => target.evaluate(element => element.click());
const openNote = person => person.getByRole('button', { name: 'Mountain weekend', exact: true });

export default {
  url: 'http://127.0.0.1:4790/both.html',
  viewport: { width: 1040, height: 650 },
  note: 'Only its two users can sign in, so the recording shows the app on my computer, with sample data and a local database.',
  poster: 18.8,
  async prepare({ page }) {
    for (const person of [a(page), b(page)]) await person.getByText('Buy the train tickets').waitFor();
    await page.waitForTimeout(2500); // the live connection is made in the background
  },
  steps: [
    {
      cue: 'One adds a task, and both have it',
      async run({ page, type, click, wait }) {
        await type(a(page).getByPlaceholder('Add a task for today...'), 'Pack the telescope', 40);
        await click(a(page).getByRole('button', { name: 'Add', exact: true }), 450);
        await b(page).getByText('Pack the telescope').waitFor();
        await wait(700);
      },
    },
    {
      cue: 'The other ticks it off, and both see it done',
      async run({ page, click, wait }) {
        await click(tick(b(page), 'Pack the telescope'), 800);
        await a(page).getByText('2 of 6 done').waitFor();
        await wait(900);
      },
    },
    {
      cue: 'Both can write in the same note',
      async run({ page, click, wait }) {
        await click(a(page).getByRole('link', { name: 'Notes' }).last(), 700);
        await press(b(page).getByRole('link', { name: 'Notes' }).last());
        await openNote(a(page)).waitFor();
        await wait(350);
        await click(openNote(a(page)), 600);
        await press(openNote(b(page)));
        await wait(300);
        await click(a(page).locator('.tiptap p').last(), 500);
        await page.keyboard.press('End');
        await page.keyboard.type(', all charged', { delay: 40 });
        await b(page).locator('.tiptap').getByText('Camera and batteries, all charged').waitFor();
        await wait(800);
      },
    },
    {
      cue: 'In the light or in the dark, as each one likes',
      async run({ page, click, wait }) {
        await click(a(page).getByRole('button', { name: 'Done', exact: true }), 650);
        await press(b(page).getByRole('button', { name: 'Done', exact: true }));
        await wait(300);
        await click(a(page).getByRole('link', { name: 'Menu' }).last(), 600);
        await press(b(page).getByRole('link', { name: 'Today' }).last());
        await wait(300);
        await click(a(page).getByLabel('Toggle theme').last(), 600);
        await wait(450);
        await click(a(page).getByRole('link', { name: 'Today' }).last(), 600);
        await wait(2200);
      },
    },
  ],
};
