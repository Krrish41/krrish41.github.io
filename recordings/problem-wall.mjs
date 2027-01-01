// For the recorder with its own clock. The days and ticks are made up and lie only in the recording's own browser.
// "Start" and "Open on LeetCode" lead to another site, so nothing here clicks them.
// It ends where it begins: today's ring with four of five, and the pointer below it.
const START = [330, 720];
const fifth = page => page.locator('.today .step .name').last();
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });

export default {
  url: 'https://problem-wall.vercel.app/',
  viewport: { width: 1280, height: 800 },
  poster: 0.1,
  note: 'The days and ticks shown are made up.',
  // Eleven finished days of the plan and a twelfth with four of its five problems, Sundays free. Runs in the page.
  init: () => {
    if (localStorage.getItem('problem-wall:events')) return;
    const plan = [
      [876, 141, 61, 704, 3], [35, 34, 33, 206, 19], [643, 424, 567, 234, 74], [977, 15, 11, 42, 209],
      [1480, 560, 525, 152, 287], [69, 875, 1011, 402, 76], [257, 78, 39, 227, 238], [733, 200, 994, 98, 46],
      [703, 215, 347, 987, 79], [228, 56, 435, 155, 973], [997, 207, 210, 25, 57], [14, 208, 211, 513, 133],
    ];
    const roles = ['warm-up', 'topic', 'topic', 'repeat', 'mix'];
    const two = number => String(number).padStart(2, '0');
    const dates = [];
    const day = new Date(Date.now() - 4 * 3600e3); // a day ends at 4 in the morning
    while (dates.length < plan.length) {
      if (day.getDay() !== 0 || !dates.length) dates.unshift(`${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`);
      day.setDate(day.getDate() - 1);
    }
    const events = [{ id: 'settings', type: 'settings', at: 1, date: dates[0], perDay: 5, restDays: [0] }];
    plan.forEach((numbers, index) => {
      const date = dates[index];
      const at = 1000 * (index + 1);
      const solved = index === plan.length - 1 ? 4 : 5;
      events.push({ id: `day-${index}`, type: 'day', at, date, planDay: index + 1, slots: numbers.map((number, place) => ({ number, role: roles[place] })) });
      events.push({ id: `lesson-${index}`, type: 'lesson', at: at + 1, day: index + 1, date });
      numbers.slice(0, solved).forEach((number, place) => events.push({
        id: `tick-${index}-${place}`, type: 'tick', at: at + 2 + place, number, date, result: 'solved',
        seconds: (8 + number % 23) * 60, hints: number % 5 ? 0 : 1, tries: number % 3 ? 1 : 2, note: '',
      }));
    });
    localStorage.setItem('problem-wall:events', JSON.stringify({ version: 2, events }));
  },
  async prepare({ page, moveTo, wait }) {
    // The page draws its first view with the next picture, so the clock has to go on while it loads.
    while (!await page.locator('.today .step').count()) await wait(100);
    await moveTo(...START);
    await wait(2500);
  },
  steps: [
    {
      cue: 'Five problems a day: four are solved, one part of the ring is still dark',
      async run({ page, click, wait }) {
        await wait(1000);
        await click(fifth(page), 800);
        await wait(600);
      },
    },
    {
      cue: 'Three hints, one after the other',
      async run({ page, click, scrollTo, wait }) {
        await click(button(page, /^Show hint 1/), 700);
        await wait(1100);
        await scrollTo(130, 500); // the button "Solved" has moved down
      },
    },
    {
      cue: 'Solved, and the ring closes',
      async run({ page, click, moveTo, wait }) {
        await click(button(page, 'Solved'), 700);
        await moveTo(...START, 900);
        await wait(1500);
      },
    },
    {
      cue: 'Progress shows what you solved alone and what with hints',
      async run({ click, moveTo, wait }) {
        await click('nav a[data-page="progress"]', 800);
        await Promise.all([moveTo(640, 92, 700), wait(1900)]); // beside the heading, where it covers nothing
      },
    },
    {
      cue: 'A solved problem opens its solution, step by step',
      async run({ page, click, scrollTo, wait }) {
        await click('nav a[data-page="today"]', 500);
        await wait(300);
        await click(fifth(page), 700);
        await wait(300);
        await scrollTo(330, 800);
        await click(button(page, 'Next step'), 500);
        await wait(450);
        await click(button(page, 'Next step'), 60);
        await wait(450);
        await click(button(page, 'Next step'), 60);
        await wait(550);
      },
    },
    {
      cue: 'Below it stands the Java, explained',
      async run({ page, scrollTo, moveTo, wait }) {
        const java = page.locator('.solution h2', { hasText: 'The Java' });
        const top = await java.evaluate(element => element.getBoundingClientRect().top + scrollY);
        await Promise.all([scrollTo(top - 300, 900), moveTo(1120, 420, 900)]); // the card with the tick stays in view
        await wait(1500);
      },
    },
    {
      cue: 'A tick can be taken back',
      async run({ page, scrollTo, click, moveTo, wait }) {
        await click(button(page, 'Take the tick back'), 700);
        await wait(300);
        await scrollTo(0, 500);
        await click('nav a[data-page="today"]', 600);
        await moveTo(...START, 800);
        await wait(900);
      },
    },
  ],
};
