// The commands really run while they are filmed. Set ORDER_TOOL to a clone of
// github.com/Krrish41/binance-futures-testnet-trading-bot with its packages installed. No keys are needed.
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

let folder; // the tool writes its log file here
const order = ['--symbol', 'BTCUSDT', '--side', 'SELL', '--order-type', 'LIMIT', '--quantity', '0.001'];

const print = (page, tag, text) => page.evaluate(([tag, text]) => {
  const part = document.createElement(tag);
  part.textContent = text;
  document.querySelector('#text').append(part);
}, [tag, text]);

async function run({ page, wait }, args, pace = 13) {
  for (const word of ['python cli.py', ...args]) {
    for (const letter of `${word} `) {
      await print(page, 'b', letter);
      if (pace) await wait(pace);
    }
  }
  await wait(250);
  await print(page, 'span', '\n');
  await new Promise((resolve, reject) => {
    const tool = spawn('python', [path.join(process.env.ORDER_TOOL, 'cli.py'), ...args], { cwd: folder });
    let shown = Promise.resolve();
    tool.stdout.on('data', data => { shown = shown.then(() => print(page, 'span', String(data).replaceAll('\r', ''))); });
    tool.stderr.on('data', data => { shown = shown.then(() => print(page, 'i', String(data).replaceAll('\r', ''))); });
    tool.on('error', reject);
    tool.on('close', () => shown.then(resolve));
  });
  await print(page, 'span', '\n> ');
}

export default {
  url: new URL('./terminal.html', import.meta.url).href,
  poster: 14,
  async prepare(tools) {
    const { page } = tools;
    if (!process.env.ORDER_TOOL) throw new Error('Set ORDER_TOOL to the folder of the order tool.');
    folder = await mkdtemp(path.join(os.tmpdir(), 'orders-'));
    await page.evaluate(() => document.fonts.ready);
    await print(page, 'span', '> ');
    await run(tools, [...order, '--price', '95000', '--dry-run'], 0); // the video starts with an answer, not with an empty screen
  },
  steps: [
    {
      cue: 'An order is checked against the live rules of the practice exchange',
      run: tools => tools.wait(2600),
    },
    {
      cue: 'A price that the exchange would refuse is stopped before, with the nearest ones',
      async run(tools) { await run(tools, [...order, '--price', '95000.15', '--dry-run']); await tools.wait(2200); },
    },
    {
      cue: 'The address of the real exchange is refused',
      async run(tools) { await run(tools, [...order, '--price', '95000', '--base-url', 'https://fapi.binance.com']); await tools.wait(3500); },
    },
  ],
};