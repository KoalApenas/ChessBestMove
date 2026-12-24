import { strict as assert } from 'node:assert';
import { defaults } from '../src/settings.js';

const square = (page, name) => page.locator('#board [data-square=' + name + ']');
const white = '1k6/8/8/8/8/8/8/5RK1 b - - 1 1';

// These positions make the king's destination alone insufficient to encode
// the move. Expected positions are independent of the rules adapter.
const cases = [
  { startFen:'1k6/8/8/8/8/8/8/6KR w H - 0 1', move:'g1h1', motion:['f1'], after:white },
  { startFen:'1k6/8/8/8/8/8/8/2K2R2 w F - 0 1', move:'c1f1', motion:['g1'], after:white },
  { startFen:'2rk4/8/8/8/8/8/8/1K6 b c - 0 19', move:'d8c8', motion:['c8','d8'],
    after:'2kr4/8/8/8/8/8/8/1K6 w - - 1 20', viewer:'b' },
  { startFen:'1k6/8/8/8/8/8/8/5K1R w H - 0 1', move:'f1h1', motion:['f1','g1'], after:white },
];

async function checkCastle(page, { startFen, move, motion, after, viewer = 'w' }) {
  const from = move.slice(0, 2), rook = move.slice(2);
  const king = viewer === 'w' ? 'g1' : 'c8';
  const board = page.locator('#board');
  const checkResult = async () => {
    assert.equal(await board.getAttribute('aria-label'), after);
    assert.equal(await square(page, king).getAttribute('data-piece'), viewer + 'k');
    assert.equal(await square(page, king).locator('.move-badge').count(), 1);
    assert.equal(await page.textContent('#selected'), viewer === 'w' ? '1. O-O' : '19… O-O-O');
  };
  await page.locator('#status[data-phase=done]').waitFor({ timeout:15000 });
  await checkResult();
  await page.click('#compare');
  assert.equal(await board.getAttribute('aria-label'), startFen);
  assert.ok(await page.locator('#arrows [data-move=' + move + ']').isVisible());
  assert.match(await page.textContent('#hint'), /Chess960/);
  assert.ok(await page.textContent('#pv'));
  // Inspect animation targets synchronously, before any animations finish.
  await page.evaluate(() => document.getElementById('played').addEventListener('click', () => {
    window.castlingSlides = document.getElementById('board').getAnimations({subtree:true})
      .filter(a => a.id === 'chess-move').map(a => a.effect.target.parentElement.dataset.square).sort();
  }, { once:true }));
  await page.click('#played');
  await checkResult();
  assert.deepEqual(await page.evaluate(() => window.castlingSlides), motion);

  await page.click('#compare');
  if (move === 'f1h1') {
    // A regular step to g1 is also legal here. It must leave the rook on h1.
    await square(page, from).click();
    await square(page, 'g1').click();
    assert.equal(await board.getAttribute('aria-label'), '1k6/8/8/8/8/8/8/6KR b - - 1 1');
    await page.click('#return');
  }
  if (viewer === 'b') {
    const start = await square(page, from).boundingBox();
    const end = await square(page, rook).boundingBox();
    await page.mouse.move(start.x + start.width/2, start.y + start.height/2);
    await page.mouse.down();
    await page.mouse.move(end.x + end.width/2, end.y + end.height/2, { steps:5 });
    await page.mouse.up();
  } else {
    await square(page, from).click();
    assert.match(await square(page, rook).getAttribute('aria-label'), /Roque/);
    await square(page, rook).click();
  }
  await page.locator('#board[data-view=simulation]').waitFor();
  await page.locator('#analysis-state[data-phase=done]').waitFor({ timeout:15000 });
  await checkResult();
  await page.click('#prev');
  assert.equal(await board.getAttribute('aria-label'), startFen);
  await page.click('#next');
  assert.equal(await board.getAttribute('aria-label'), after);
  await page.click('#return');
  assert.equal(await board.getAttribute('aria-label'), startFen);
}

// Run only in the browser suite's disposable extension profile.
export async function review960Test(context, url) {
  const page = await context.newPage();
  try {
    await page.emulateMedia({reducedMotion:'no-preference'});
    for (const fixture of cases) {
      await page.goto(url + 'diagnostics.html');
      const id = await page.evaluate(async ({ game, settings }) => {
        const key = crypto.randomUUID();
        await chrome.storage.local.set(settings);
        await chrome.storage.session.set({ ['review:' + key]: { game, time:Date.now() } });
        return key;
      }, { game:{ startFen:fixture.startFen, moves:[fixture.move], viewer:fixture.viewer ?? 'w' }, settings:defaults });
      await page.goto(url + 'review.html#' + id);
      await checkCastle(page, fixture);
      await page.evaluate(key => chrome.storage.session.remove('review:' + key), id);
    }
  } finally {
    await page.close();
  }
  console.log('Chess960 review, simulation, castling gestures and stationary pieces passed.');
}
