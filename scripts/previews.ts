/**
 * Makes the small map images of the overview:
 *
 *   npm run enrich                   only for tours without one
 *   node scripts/previews.ts --all   for all tours, e.g. after changing the map style
 *
 * Needs Google Chrome. Set CHROME if it is installed somewhere unusual.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FOLDER = 'data/previews';

const tours: { id: string }[] = JSON.parse(readFileSync('data/touren.json', 'utf8'));
const missing = tours.filter(({ id }) => process.argv.includes('--all') || !existsSync(`${FOLDER}/${id}.webp`));
if (missing.length === 0) process.exit(0);

const server = await createServer({ logLevel: 'error', server: { port: 0, watch: null } });
await server.listen();
const profile = mkdtempSync(join(tmpdir(), 'previews-'));
const chrome = spawn(
  CHROME,
  ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--force-device-scale-factor=1.5', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);

try {
  const browserUrl = await new Promise<string>((resolve, reject) => {
    let output = '';
    chrome.on('error', reject);
    chrome.on('exit', () => reject(new Error(`Chrome stopped: ${output}`)));
    chrome.stderr.on('data', (data) => {
      output += data;
      const url = output.match(/ws:\/\/(\S+?)\/devtools/)?.[1];
      if (url) resolve(url);
    });
  });
  const page = `${server.resolvedUrls!.local[0]}scripts/previews.html`;
  const target = await fetch(`http://${browserUrl}/json/new?${encodeURIComponent(page)}`, { method: 'PUT' });
  const { webSocketDebuggerUrl } = (await target.json()) as { webSocketDebuggerUrl: string };
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve));

  const evaluate = (id: number, expression: string) =>
    new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('The map did not finish loading')), 60_000);
      socket.addEventListener('message', function listen({ data }) {
        const message = JSON.parse(String(data));
        if (message.id !== id) return;
        clearTimeout(timeout);
        socket.removeEventListener('message', listen);
        const { result, exceptionDetails } = message.result;
        if (exceptionDetails) reject(new Error(exceptionDetails.exception?.description ?? exceptionDetails.text));
        else resolve(result.value);
      });
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });

  await evaluate(0, `new Promise((done) => { const check = () => (window.render ? done('') : setTimeout(check, 100)); check(); })`);
  mkdirSync(FOLDER, { recursive: true });
  for (const [i, { id }] of missing.entries()) {
    const image = await evaluate(i + 1, `render(${JSON.stringify(readFileSync(`data/${id}.gpx`, 'utf8'))})`);
    writeFileSync(`${FOLDER}/${id}.webp`, Buffer.from(image.split(',')[1]!, 'base64'));
    console.log(`Made ${FOLDER}/${id}.webp`);
  }
  socket.close();
} finally {
  const stopped = new Promise((resolve) => chrome.once('exit', resolve));
  if (chrome.kill()) await stopped;
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  await server.close();
}
