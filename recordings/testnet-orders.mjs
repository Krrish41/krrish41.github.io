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

async function type({ page, wait }, args, pace = 13) {
  for (const word of ['python cli.py', ...args]) {
    for (const letter of `${word} `) {
      await print(page, 'b', letter);
      if (pace) await wait(pace);
    }
  }
}

// What the tool answers is shown as it comes: refusals in red, a good order in green.
async function send({ page, wait }, args) {
  await wait(250);
  await print(page, 'span', '\n');
  const show = async (tag, data) => {
    for (const line of String(data).replaceAll('\r', '').match(/.*\n|.+/g)) await print(page, line.startsWith('Log:') ? 'span' : tag, line);
  };
  await new Promise((resolve, reject) => {
    const tool = spawn('python', [path.join(process.env.ORDER_TOOL, 'cli.py'), ...args], { cwd: folder });
    let shown = Promise.resolve();
    tool.stdout.on('data', data => { shown = shown.then(() => show('em', data)); });
    tool.stderr.on('data', data => { shown = shown.then(() => show('i', data)); });
    tool.on('error', reject);
    tool.on('close', () => shown.then(resolve));
  });
  await print(page, 'span', '\n> ');
}

const wrongPrice = [...order, '--price', '95000.15', '--dry-run'];
const realExchange = [...order, '--price', '95000', '--base-url', 'https://fapi.binance.com'];
const goodOrder = [...order, '--price', '95000', '--dry-run'];

export default {
  url: new URL('./terminal.html', import.meta.url).href,
  poster: 13,
  async prepare(tools) {
    if (!process.env.ORDER_TOOL) throw new Error('Set ORDER_TOOL to the folder of the order tool.');
    folder = await mkdtemp(path.join(os.tmpdir(), 'orders-'));
    await tools.page.evaluate(() => document.fonts.ready);
    await print(tools.page, 'span', '> ');
    await type(tools, wrongPrice, 0); // the video starts with a command, not with an empty screen
  },
  steps: [
    {
      cue: 'A price that the exchange would refuse is stopped before, with the nearest ones',
      async run(tools) { await tools.wait(700); await send(tools, wrongPrice); await tools.wait(1900); },
    },
    {
      cue: 'The address of the real exchange is refused',
      async run(tools) { await type(tools, realExchange); await send(tools, realExchange); await tools.wait(1900); },
    },
    {
      cue: 'An order that fits the live rules of the practice exchange passes',
      async run(tools) { await type(tools, goodOrder); await send(tools, goodOrder); await tools.wait(2400); },
    },
  ],
};
