// Run after npm run build. Inspect artifacts/readme-en before copying the PNGs into docs.
import { chromium } from 'playwright';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { resolve } from 'node:path';
import { defaults } from '../src/settings.js';

const extension = resolve(process.env.EXTENSION_DIR || 'dist');
const context = await chromium.launchPersistentContext('', {
  ...(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: 'chromium' }),
  headless: true,
  args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension,
    '--host-resolver-rules=MAP stockfish.online ~NOTFOUND'],
  viewport: { width: 1300, height: 850 },
});

try {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const url = worker.url().replace('background.js', '');
  const page = await context.newPage();
  await page.goto(url + 'diagnostics.html');
  const configure = settings => page.evaluate(values => chrome.storage.local.set(values),
    { ...defaults, language: 'en', ...settings });
  async function capture(name) {
    await page.locator('html[lang=en]').waitFor();
    await page.mouse.move(0, 0);
    await page.screenshot({ path: 'artifacts/readme-en/' + name + '.png', animations: 'disabled', fullPage: true });
  }

  await configure({ enabled: true });
  await page.goto(url + 'studio.html');
  await page.locator('#status').filter({ hasText: 'Local Stockfish' }).waitFor();
  await page.locator('#arrows [data-move]').nth(1).waitFor();
  await capture('treino');

  await configure({ enabled: true, personality: 'tricky' });
  await page.setViewportSize({ width: 416, height: 574 });
  await page.goto(url + 'popup.html');
  await page.locator('input[value=tricky]:checked').waitFor({ state: 'attached' });
  await capture('painel');
  await page.locator('label:has(#human)').click();
  await page.locator('#human-dialog[open]').waitFor();
  await capture('confirmacao');
  await page.click('#cancel-human');
  await configure({ theme: 'light', background: '#c1ddf3', boardTheme: 'wood', pieceSet: 'rhosgfx' });
  await page.locator('html[data-theme=light]').waitFor();
  await page.click('[data-settings]');
  await page.locator('#preferences[open]').waitFor();
  await capture('preferencias');

  // Use the same sample lines as the archive and simulation tests.
  await page.setViewportSize({ width: 1300, height: 850 });
  await configure();
  async function review(line, details = {}) {
    const chess = new Chess();
    const moves = line.split(' ').map(san => chess.move(san).lan);
    const id = await page.evaluate(async game => {
      const key = crypto.randomUUID();
      await chrome.storage.session.set({ ['review:' + key]: { game, time: Date.now() } });
      return key;
    }, { startFen: DEFAULT_POSITION, moves, viewer: 'w', ...details });
    await page.goto(url + 'review.html#' + id);
    await page.locator('#status[data-phase=done]').waitFor();
  }
  await review('Nf3 e6 e4 d5 Nc3 dxe4 Nxe4 Nf6 Nc3 g6 d4 Bg7 Bg5 O-O h4 b5 a4 b4 Ne4 Nxe4 Bxd8', {
    players: { w: 'Player A', b: 'Player B' }, ratings: { w: 625, b: 586 },
    times: Array.from({ length: 21 }, (_, i) => i === 18 ? { elapsedMs: 9300 } : null),
  });
  await page.click('#history-tab');
  await page.click('#history [data-index="18"]');
  await page.click('#summary-tab');
  await page.click('#played');
  await page.locator('#selected').filter({ hasText: '10. Ne4' }).waitFor();
  await page.locator('#category').filter({ hasText: 'Brilliant' }).waitFor();
  await page.locator('#arrows [data-move]').waitFor();
  await capture('revisao');

  await page.goto(url + 'diagnostics.html');
  await review('d4 d5 c4 e6');
  await page.click('#compare');
  for (const square of ['e2', 'e4', 'c7', 'c5', 'g1', 'f3']) {
    await page.click('#board [data-square=' + square + ']');
  }
  await page.locator('#analysis-state[data-phase=done]').waitFor();
  await page.locator('#arrows [data-move=b8c6]').waitFor();
  await capture('simulacao');
} finally {
  await context.close();
}
