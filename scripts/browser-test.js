import { chromium } from 'playwright';
import { Chess } from 'chess.js';
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { inspectReview, humanTests } from './review-test.js';
import { reviewSwitchTest } from './review-switch-test.js';
import { reviewCompletionTest } from './review-completion-test.js';
import { preferencesTest } from './preferences-test.js';
import { simulationTest } from './simulation-test.js';
import { review960Test } from './review-960-test.js';
import { reviewSetupTest } from './review-setup-test.js';

const extension = resolve(process.env.EXTENSION_DIR || 'dist');
const browser = process.env.BROWSER_PATH;
const liveAPI = process.argv.includes('--online');
const context = await chromium.launchPersistentContext('', {
  ...(browser ? { executablePath: browser } : { channel: 'chromium' }),
  headless: true,
  args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension,
    ...(liveAPI ? [] : ['--host-resolver-rules=MAP stockfish.online ~NOTFOUND'])],
  viewport: { width: 1300, height: 850 },
});
context.setDefaultTimeout(7000);
const errors = [];
context.on('weberror', err => errors.push(err.error().message));

async function checkArrows(page, game) {
  const legal = game.moves({ verbose: true }).map(move => move.lan);
  // Progressive engine updates can replace the SVG between Playwright calls.
  // Query both live nodes and their computed styles in one DOM snapshot.
  const snapshot = await page.waitForFunction(() => {
    const host = document.getElementById('chessbestmove-overlay')?.shadowRoot ?? document;
    const items = host.querySelectorAll('svg[data-cbm] [data-move]');
    return items.length === 2 && [...items].map(item => ({
      move: item.dataset.move, opacity: getComputedStyle(item).opacity,
    }));
  });
  const data = await snapshot.jsonValue();
  await snapshot.dispose();
  assert.deepEqual(data.map(d => d.opacity).sort(), ['0.25', '1']);
  assert.equal(new Set(data.map(d => d.move)).size, 2);
  for (const { move } of data) assert.ok(legal.includes(move), move + ' is illegal');
}

function pieceHtml(game) {
  return game.board().flat().filter(Boolean).map(({ color, type, square }) => {
    const code = String(square.charCodeAt(0) - 96) + square[1];
    return '<div class="piece ' + color + type + ' square-' + code + '"></div>';
  }).join('');
}

async function localTests(url) {
  const page = await context.newPage();
  const chess = new Chess();
  await page.goto(url + 'studio.html');
  await page.getByText('Sugestões desativadas').waitFor();
  assert.equal(await page.locator('#board button').count(), 64);
  const start = Date.now();
  await page.locator('#enabled').click();
  await checkArrows(page, chess);
  console.log('Primeiras duas setas em ' + (Date.now() - start) + ' ms');
  const status = page.locator('#status');
  await status.filter({ hasText: liveAPI ? 'Stockfish.online' : 'Stockfish local' }).waitFor();
  await checkArrows(page, chess);
  console.log(await status.innerText(), await page.locator('#suggestions').textContent());
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/treino.png' });

  const clickMove = async uci => {
    for (const square of [uci.slice(0, 2), uci.slice(2)]) {
      await page.locator('[data-square="' + square + '"]').click();
    }
    chess.move(uci);
  };
  await clickMove('e2e4');
  await page.getByText('Aguardando sua vez').waitFor();
  assert.equal(await page.locator('[data-move]').count(), 0);
  for (const style of ['noob', 'sacrifice', 'tricky']) {
    await page.selectOption('#personality', style);
    if (style === 'noob') await page.getByText('Pretas', { exact: true }).first().click();
    await page.waitForFunction(name => document.querySelector('#personality').value === name &&
      document.querySelector('#status').textContent.includes('Stockfish local'), style);
    await checkArrows(page, chess);
    console.log(style, await page.locator('#suggestions').innerText());
  }
  await page.click('#flip');
  assert.equal(await page.locator('#board button').first().getAttribute('data-square'), 'h1');
  await checkArrows(page, chess);
  await page.click('#undo');
  chess.undo();
  await page.getByText('Aguardando sua vez').waitFor();
  for (const move of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) await clickMove(move);
  await page.getByText('Xeque-mate', { exact: true }).waitFor();
  assert.equal(await page.locator('[data-move]').count(), 0);
  await page.click('#language');
  await page.getByText('Free review', {exact:true}).waitFor();
  await page.getByText('Checkmate', {exact:true}).waitFor();
  await page.click('#language');
  await page.getByText('Revisar grátis', {exact:true}).waitFor();
  await page.screenshot({ path: 'artifacts/fim.png', fullPage: true });
  await inspectReview(context, page, 4, { viewer: 'b' });
  await page.click('#new');
  await page.locator('#chessbestmove-review').waitFor({ state: 'detached' });
  await page.getByText('Vez das brancas').waitFor();
  await page.close();
}

async function botTests(url) {
  const popup = await context.newPage();
  await popup.goto(url + 'popup.html');
  await popup.locator('input[value=tricky]:checked').waitFor({ state: 'attached' });
  assert.equal(await popup.isChecked('input[value=auto]'), true);
  assert.equal(await popup.getAttribute('#studio', 'href'), url + 'studio.html');
  await popup.getByText('Brancas').click();
  await popup.locator('body').screenshot({ path: 'artifacts/painel.png', animations: 'disabled' });

  // Only in-process HTML fixtures on these routes. No human game is opened.
  const game = new Chess();
  const page = await context.newPage();
  const base = 'https://www.chess.com';
  const bots = base + '/pt-BR/play/computer';
  const overlay = page.locator('#chessbestmove-overlay');
  await page.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Fixture</title><wc-chess-board class="board" ' +
      'style="display:block;width:528px;height:528px" id="board-play-computer">' +
      pieceHtml(game) + '</wc-chess-board><wc-simple-move-list></wc-simple-move-list>',
  }));
  await page.goto(bots);
  await checkArrows(page, game);
  const board = page.locator('wc-chess-board');
  assert.deepEqual(await overlay.boundingBox(), await board.boundingBox());
  assert.equal(await overlay.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
  await board.evaluate(node => node.classList.add('flipped'));
  await page.waitForFunction(() => {
    const arrow = document.querySelector('#chessbestmove-overlay')?.shadowRoot.querySelector('[data-move]');
    if (!arrow) return false;
    const x = (104 - arrow.dataset.move.charCodeAt(0)) * 100 + 50;
    return arrow.querySelector('path').getAttribute('transform').startsWith('translate(' + x + ' ');
  });
  game.move('e4');
  await board.evaluate((node, pieces) => { node.innerHTML = pieces; }, pieceHtml(game));
  await overlay.waitFor({ state: 'detached' });
  game.move('c5');
  await board.evaluate((node, pieces) => { node.innerHTML = pieces; }, pieceHtml(game));
  await checkArrows(page, game);
  await popup.click('.switch');
  await overlay.waitFor({ state: 'detached' });
  await page.locator('wc-simple-move-list').evaluate(list => {
    for (const move of ['e4', 'c5']) {
      const node = document.createElement('div');
      node.className = 'node main-line-ply';
      node.textContent = move;
      list.append(node);
    }
  });
  await popup.click('.switch');
  await checkArrows(page, game);
  await board.evaluate(node => { node.game = { getFEN: () => 'invalid' }; });
  await overlay.waitFor({ state: 'detached' });
  await board.evaluate((node, fen) => { node.game = { getFEN: () => fen }; }, game.fen());
  await checkArrows(page, game);
  await board.evaluate(node => { node.id = 'board-live'; });
  await overlay.waitFor({ state: 'detached' });
  await board.evaluate(node => { node.id = 'board-play-computer'; });
  await checkArrows(page, game);
  await page.evaluate(() => {
    const title = document.createElement('div');
    title.className = 'game-over-modal-title-component';
    title.textContent = 'You won';
    document.body.append(title);
  });
  await overlay.waitFor({state:'detached'});
  await inspectReview(context, page, 2);
  await page.evaluate(() => history.pushState({}, '', '/game/live/42?unrated=true'));
  await overlay.waitFor({ state: 'detached' });
  await page.goto(base + '/game/daily/42');
  await page.waitForTimeout(650);
  assert.equal(await overlay.count(), 0);
  await page.close();
  await popup.close();
  console.log('Popup, leitura, controles, orientação e bloqueios passaram.');
}

try {
  const sw = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const url = sw.url().replace('background.js', '');
  await localTests(url);
  await botTests(url);
  await humanTests(context, url, pieceHtml, checkArrows);
  await reviewSwitchTest(context, pieceHtml);
  await reviewCompletionTest(context, pieceHtml);
  await simulationTest(context, url);
  await review960Test(context, url);
  await reviewSetupTest(context, pieceHtml);
  await preferencesTest(context, url);
  assert.deepEqual(errors, []);
} finally {
  await context.close();
}
