/**
 * Makes the small map images of the overview:
 *
 *   npm run enrich                   only for tours without one
 *   node scripts/previews.ts --all   for all tours, e.g. after changing the map style
 *
 * Opens scripts/previews.html in Google Chrome, which draws the maps and sends them
 * back. Set CHROME if it is installed somewhere unusual.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { createServer, type Plugin } from 'vite';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FOLDER = 'data/previews';
const TIMEOUT_MS = 180_000;

const tours: { id: string }[] = JSON.parse(readFileSync('data/touren.json', 'utf8'));
const missing = tours.filter(({ id }) => process.argv.includes('--all') || !existsSync(`${FOLDER}/${id}.webp`));
if (missing.length === 0) process.exit(0);

let finish: (error?: string) => void;
const finished = new Promise<void>((resolve, reject) => {
  finish = (error) => (error ? reject(new Error(error)) : resolve());
});
const receiver: Plugin = {
  name: 'save-previews',
  configureServer({ middlewares }) {
    middlewares.use('/save-preview', async (request, response) => {
      const id = request.url!.slice(1);
      const body = await buffer(request);
      if (missing.some((tour) => tour.id === id)) {
        writeFileSync(`${FOLDER}/${id}.webp`, body);
        console.log(`Made ${FOLDER}/${id}.webp`);
      } else if (id === 'done') finish(String(body));
      response.end();
    });
  },
};
mkdirSync(FOLDER, { recursive: true });
const server = await createServer({ logLevel: 'error', plugins: [receiver], server: { port: 0, watch: null } });
await server.listen();

const page = `${server.resolvedUrls!.local[0]}scripts/previews.html?${missing.map(({ id }) => `id=${encodeURIComponent(id)}`).join('&')}`;
const profile = mkdtempSync(join(tmpdir(), 'previews-'));
const options = ['--headless=new', '--remote-debugging-port=0', '--force-device-scale-factor=1.5', `--user-data-dir=${profile}`];
const chrome = spawn(CHROME, [...options, page], { stdio: 'ignore' });
const stopped = new Promise((resolve) => chrome.once('close', resolve));
chrome.once('error', ({ message }) => finish(message));
chrome.once('exit', () => finish('Chrome stopped too early'));
const timeout = setTimeout(() => finish('The maps did not finish loading'), TIMEOUT_MS);

try {
  await finished;
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  clearTimeout(timeout);
  chrome.kill();
  await stopped;
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  await server.close();
}
