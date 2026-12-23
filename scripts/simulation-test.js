import { strict as assert } from 'node:assert';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { defaults } from '../src/settings.js';

// Seed a review only in the browser suite's temporary extension profile.
// These checks never open a Chess.com tab or send moves to a website.
async function fixture(context, url, moves, run, startFen = DEFAULT_POSITION) {
  const page = await context.newPage();
  try {
    await page.goto(url + 'diagnostics.html');
    const id = await page.evaluate(async ({ game, settings }) => {
      const key = crypto.randomUUID();
      await chrome.storage.local.set(settings);
      await chrome.storage.session.set({ ['review:' + key]: { game, time: Date.now() } });
      return key;
    }, { game: { moves, startFen, viewer: 'w' }, settings: defaults });
    await page.goto(url + 'review.html#' + id);
    await page.locator('#status[data-phase=done]').waitFor({ timeout: 15000 });
    await page.locator('#board[data-view=compare]').waitFor();
    assert.equal(await page.getAttribute('#board', 'aria-label'), startFen);
    await run(page, new Chess(startFen));
    const stored = await page.evaluate(async id => {
      const key = 'review:' + id;
      const record = (await chrome.storage.session.get(key))[key];
      await chrome.storage.session.remove(key);
      return record.game;
    }, id);
    assert.deepEqual(stored, { moves, startFen, viewer: 'w' });
  } finally {
    await page.close();
  }
}

const cell = (page, square) => page.locator('#board [data-square=' + square + ']');
async function clickMove(page, uci) {
  await cell(page, uci.slice(0, 2)).click();
  await cell(page, uci.slice(2, 4)).click();
}

async function drag(page, uci, button) {
  const from = await cell(page, uci.slice(0, 2)).boundingBox();
  const to = await cell(page, uci.slice(2, 4)).boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down({ button });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 6 });
  await page.mouse.up({ button });
}

async function translucent(item) {
  await item.waitFor();
  const opacity = await item.evaluate(node => {
    let alpha = 1;
    for (let el = node.querySelector('path') ?? node; el; el = el.parentElement) {
      alpha *= Number(getComputedStyle(el).opacity);
    }
    return alpha;
  });
  assert.ok(opacity > 0 && opacity < 1, 'Expected a translucent arrow or ring, got ' + opacity);
}

async function annotations(page) {
  const mark = page.locator('#annotations [data-annotation=e2e4]');
  await drag(page, 'e2e4', 'right');
  await translucent(mark);
  const transform = await mark.getAttribute('transform');
  await page.click('#flip');
  assert.notEqual(await mark.getAttribute('transform'), transform);
  await drag(page, 'e2e4', 'right');
  assert.equal(await mark.count(), 0);
  await cell(page, 'd4').click({ button: 'right' });
  await translucent(page.locator('#annotations circle[data-annotation=d4d4]'));
  await drag(page, 'a1h8', 'right');
  assert.equal(await page.locator('#annotations [data-annotation]').count(), 2);
  await cell(page, 'e3').click();
  assert.equal(await page.locator('#annotations [data-annotation]').count(), 0);
  await page.click('#flip');
  assert.equal(await page.getAttribute('#board', 'aria-label'), DEFAULT_POSITION);
}

async function verifyPosition(page, game) {
  await page.locator('#board[data-view=simulation]').waitFor();
  await page.locator('#analysis-state[data-phase=done]').waitFor({ state: 'attached', timeout: 15000 });
  assert.equal(await page.getAttribute('#board', 'aria-label'), game.fen());
  const score = await page.getAttribute('#evaluation-bar', 'data-score');
  assert.match(score, /^-?\d+$/);
  const arrows = page.locator('#arrows [data-move]');
  if (game.isGameOver()) {
    assert.equal(await arrows.count(), 0);
    assert.equal(Number(score), game.isCheckmate() ? (game.turn() === 'w' ? -100000 : 100000) : 0);
    return;
  }
  assert.equal(await arrows.count(), 1);
  await translucent(arrows);
  const reply = await arrows.getAttribute('data-move');
  assert.ok(game.moves({ verbose: true }).some(move => move.lan === reply), 'Illegal reply ' + reply);
  assert.ok(await page.isVisible('#reply') && await page.isEnabled('#reply'));
  return reply;
}

const archive = page => page.evaluate(() => ({
  history: [...document.querySelectorAll('#history button')].map(button => [
    button.textContent, button.querySelector('.badge').dataset.category, button.querySelector('small').textContent,
  ]),
  accuracy: ['w', 'b'].map(color => document.getElementById('accuracy-' + color).textContent),
  curve: document.querySelector('#curve').getAttribute('d'),
  score: document.querySelector('#score').textContent,
}));

async function branchTest(page, game) {
  const original = await archive(page);
  const bar = await page.locator('#evaluation-bar').boundingBox();
  const board = await page.locator('#board').boundingBox();
  assert.ok(bar.width > 0 && bar.x + bar.width <= board.x + 1 && Math.abs(bar.height - board.height) < 3);
  await annotations(page);
  // "Best" may be different from the actual move. Continue from the
  // position that was displayed, not from the recorded move list.
  const replacement = await page.locator('#arrows [data-move]:not([data-played])').getAttribute('data-move');
  await page.click('#alternative');
  const alternative = new Chess();
  alternative.move(replacement);
  const next = await page.locator('#arrows[data-phase=ready] [data-move]').getAttribute('data-move');
  assert.equal(await page.getAttribute('#board','aria-label'), alternative.fen());
  const san = alternative.move(next).san.replace(/[KQRBN]/g, letter =>
    ({ K:'R', Q:'D', R:'T', B:'B', N:'C' })[letter]);
  assert.equal((await page.textContent('#pv')).split(' ')[0], san);
  await clickMove(page, next);
  await verifyPosition(page, alternative);
  await page.click('#return');
  await page.click('#compare');
  await clickMove(page, 'e7e5'); // Wrong side.
  await clickMove(page, 'e2e5'); // Illegal destination.
  assert.equal(await page.getAttribute('#board', 'data-view'), 'compare');
  assert.equal(await page.getAttribute('#board', 'aria-label'), game.fen());
  await clickMove(page, 'e2e4');
  game.move('e2e4');
  const reply = await verifyPosition(page, game);
  assert.equal(await page.textContent('#category'), 'Livro');
  await page.click('#reply');
  game.move(reply);
  await verifyPosition(page, game);
  await page.click('#prev');
  game.undo();
  await verifyPosition(page, game);
  await page.click('#next');
  game.move(reply);
  await verifyPosition(page, game);
  await page.click('#prev');
  game.undo();
  const fork = reply === 'c7c5' ? 'e7e5' : 'c7c5';
  await drag(page, fork, 'left');
  game.move(fork);
  await verifyPosition(page, game);
  if (await page.isEnabled('#next')) await page.click('#next');
  assert.equal(await page.getAttribute('#board', 'aria-label'), game.fen());
  await cell(page, 'g1').focus();
  for (const key of ['Enter', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'Enter']) await page.keyboard.press(key);
  game.move('g1f3');
  await verifyPosition(page, game);
  await page.screenshot({ path: 'artifacts/simulacao.png', animations: 'disabled', fullPage: true });
  await page.click('#return');
  assert.equal(await page.getAttribute('#board', 'aria-label'), DEFAULT_POSITION);
  assert.deepEqual(await archive(page), original);

  // Synchronous keyboard-style activations force cancellation before any
  // worker message can arrive, including returning during a pending search.
  await page.evaluate(() => {
    for (const id of ['d2', 'd3']) document.querySelector('#board [data-square=' + id + ']').click();
    document.getElementById('return').click();
    for (const id of ['f2', 'f3', 'e7', 'e5', 'g2', 'g4']) {
      document.querySelector('#board [data-square=' + id + ']').click();
    }
  });
  game.reset();
  for (const move of ['f2f3', 'e7e5', 'g2g4']) game.move(move);
  assert.equal(await verifyPosition(page, game), 'd8h4');
  assert.equal(await page.textContent('#category'), 'Capivarada');
  assert.equal(await page.getAttribute('#evaluation-bar', 'data-score'), '-99999');
  await page.click('#reply');
  game.move('d8h4');
  await verifyPosition(page, game);
  assert.equal(await page.textContent('#category'), 'Melhor');
  await page.click('#return');
  assert.deepEqual(await archive(page), original);
}

async function promotionTest(page, game) {
  await clickMove(page, 'a7a8');
  await page.locator('#choices [data-type=n]').waitFor();
  assert.equal(await page.locator('#choices [data-type]').count(), 4);
  await page.click('#choices [data-type=n]');
  game.move('a7a8n');
  await verifyPosition(page, game);
  assert.equal(await cell(page, 'a8').getAttribute('data-piece'), 'wn');
}

async function captureTest(page, game) {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.click('[data-settings]');
  const select = (group, value) => page.locator('#preferences label:has(input[name=' + group + '][value="' + value + '"])').click();
  await select('theme', 'light');
  await select('boardTheme', 'wood');
  await select('pieceSet', 'chessnut');
  await page.click('#pref-tab-animation');
  await page.locator('#pref-speed').press('Home');
  await page.click('#pref-close');
  await page.waitForFunction(() => [...document.querySelectorAll('#board img.piece')].filter(img =>
    img.complete && img.naturalWidth && img.src.includes('/chessnut/')).length === 32);

  // In "played", start from the position AFTER the move, retaining the
  // history that created the right to capture en passant.
  await page.click('#played');
  await page.click('#last');
  for (const move of ['e2e4','a7a6','e4e5','d7d5']) game.move(move);
  await page.click('#simulate');
  await verifyPosition(page, game);
  await page.evaluate(() => {
    // Freeze only Web Animations, independently of engine/thread scheduling.
    const animate = Element.prototype.animate;
    Element.prototype.animate = function(frames, options) {
      const animation = animate.call(this, frames, options);
      if (animation.id === 'chess-move' && this.closest('#board')) {
        animation.pause();
        animation.currentTime = 280;
      }
      return animation;
    };
  });
  await clickMove(page, 'e5d6');
  game.move('e5d6');
  await verifyPosition(page, game);
  const captured = cell(page, 'd5').locator('.departing');
  await captured.waitFor();
  assert.match(await captured.getAttribute('src'), /chessnut\/bP\.svg$/);
  assert.equal(await cell(page, 'd6').getAttribute('data-piece'), 'wp');
  const effect = await captured.evaluate(victim => ({
    opacity: Number(getComputedStyle(victim).opacity),
    motion: getComputedStyle(victim).transform,
    duration: victim.getAnimations()[0].effect.getTiming().duration,
    count: document.querySelector('#board').getAnimations({subtree:true}).length,
  }));
  assert.ok(effect.opacity > 0 && effect.opacity < 1 && effect.motion !== 'none');
  assert.equal(effect.count, 3);
  assert.ok(Math.abs(effect.duration - 495) < 0.01);
  await page.screenshot({path:'artifacts/captura.png', fullPage:true});
  await page.evaluate(() => document.querySelector('#board').getAnimations({subtree:true}).forEach(a => a.finish()));
  await captured.waitFor({state:'detached'});
  assert.equal(await page.locator('#board .impact').count(), 0);
  await page.click('#flip');
  await page.waitForFunction(() => {
    const bar = document.getElementById('evaluation-bar');
    const fill = document.getElementById('white-share');
    return bar.dataset.flipped === 'true' && fill.offsetTop === 0 && fill.offsetHeight > 0;
  });
  await page.click('#language');
  await page.locator('html[lang=en]').waitFor({state:'attached'});
  await verifyPosition(page, game);
  for (const [width,height] of [[1366,768],[840,660],[390,844],[320,670]]) {
    await page.setViewportSize({width,height});
    await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth);
    const board = await page.locator('#board').boundingBox();
    const bar = await page.locator('#evaluation-bar').boundingBox();
    assert.ok(Math.abs(board.width-board.height) < 1 && Math.abs(bar.height-board.height) < 1);
    assert.ok(bar.x < board.x && bar.x >= 0 && board.x+board.width <= width);
    if (width === 390 || width === 1366) {
      await page.screenshot({path:'artifacts/review-light-' + width + '.png', fullPage:true, animations:'disabled'});
    }
  }
  await page.keyboard.press('Escape');
  game.undo();
  assert.equal(await page.getAttribute('#board','aria-label'), game.fen());
  await page.emulateMedia({ reducedMotion:'reduce' });
  await clickMove(page, 'e5d6');
  game.move('e5d6');
  await verifyPosition(page, game);
  assert.equal(await page.locator('#board .departing, #board .impact').count(), 0);
  await page.evaluate(settings => chrome.storage.local.set(settings), defaults);
}

export async function simulationTest(context, url) {
  await fixture(context, url, ['d2d4', 'd7d5', 'c2c4', 'e7e6'], branchTest);
  await fixture(context, url, ['a7a8q'], promotionTest, '7k/P7/8/8/8/8/8/4K3 w - - 0 1');
  await fixture(context, url, ['e2e4','a7a6','e4e5','d7d5'], captureTest);
  console.log('Simulation, annotated arrows, forks, cancellation, mate, promotion and archive integrity passed.');
}
