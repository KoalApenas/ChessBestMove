import { strict as assert } from 'node:assert';
import { Chess } from 'chess.js';

function archive(line, elapsed, result) {
  const game = new Chess();
  const moves = line.split(' ').map(san => game.move(san).lan);
  const list = game.history().map((san, i) => {
    const time = elapsed[i] ? ' data-elapsed="' + elapsed[i] + 's"' : '';
    return '<span class="main-line-ply"' + time + '>' + san + '</span>';
  }).join(' ') + '<div class="result-row">' + result + '</div>';
  return { game, moves, list };
}

export async function reviewSwitchTest(context, pieceHtml) {
  const first = archive('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7 Nbd2 Bb7 ' +
    'Bc2 Re8 Nf1 Bf8 Ng3 g6 a4 c5 d5 c4 Be3 Nc5 Nh2 h5 axb5 axb5 Rxa8 Qxa8 Qd2 h4', { 0: 0.4, 1: 3 }, '0-1');
  const second = archive('Nf3 e6 e4 d5 Nc3 dxe4 Nxe4 Nf6 Nc3 g6 d4 Bg7 Bg5 O-O Ne4 Nbd7 Bb5 c5 Bxd7 Nxe4 ' +
    'Bxd8 Rxd8 Bxc8 Rxd4 Nxd4 cxd4 Qf3 Rxc8 Qxe4 Rxc2 Qxc2', { 0: 2.3, 14: 9.3 }, '1-0');
  assert.equal(first.moves.length, 42);
  assert.equal(second.moves.length, 31);
  const players = { w: 'Jogador A', b: 'Jogador B' };
  const ratings = { w: 625, b: 586 };
  const seat = (side, name, rating) => '<span class="cc-user-username-component">' + name + '</span>' +
    '<span class="cc-user-rating-white">(' + rating + ')</span><div class="clock-component clock-' + side + '">8:00</div>';
  const page = await context.newPage();
  await page.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><div id="board-layout-player-top">' + seat('black', 'B1', 900) + '</div>' +
      '<div id="board-layout-chessboard"><wc-chess-board id="board-single" style="display:block;width:480px;height:480px">' +
      pieceHtml(first.game) + '</wc-chess-board></div>' +
      '<div id="board-layout-player-bottom">' + seat('white', 'A1', 850) + '</div>' +
      '<div id="board-layout-sidebar"><wc-simple-move-list>' + first.list + '</wc-simple-move-list></div>',
  }));
  await page.goto('https://www.chess.com/game/live/101');
  const open = page.locator('#chessbestmove-review').getByText('Revisar grátis');
  await open.waitFor();

  // Simulate a route change before the page replaces the old board, then
  // a second delay before the untagged move list and result catch up.
  await page.evaluate(() => history.pushState({}, '', '/game/live/102'));
  await page.waitForTimeout(550); // Include a periodic board check with stale content.
  assert.equal(await open.count(), 0);
  await page.evaluate(({ pieces, top, bottom }) => {
    document.getElementById('board-single').innerHTML = pieces;
    document.getElementById('board-layout-player-top').innerHTML = top;
    document.getElementById('board-layout-player-bottom').innerHTML = bottom;
  }, {
    pieces: pieceHtml(second.game), top: seat('black', players.b, ratings.b), bottom: seat('white', players.w, ratings.w),
  });
  await page.waitForTimeout(550);
  assert.equal(await open.count(), 0);
  await page.locator('wc-simple-move-list').evaluate((list, html) => { list.innerHTML = html; }, second.list);
  await page.waitForTimeout(550);
  const pending = context.waitForEvent('page');
  await open.click();
  const review = await pending;
  await review.waitForURL('**/review.html#*');
  const stored = await review.evaluate(async () => {
    const key = 'review:' + location.hash.slice(1);
    return (await chrome.storage.session.get(key))[key].game;
  });
  assert.equal(stored.moves.length, 31, 'The shorter archive must replace the stale 42-ply game.');
  assert.deepEqual(stored.moves, second.moves);
  assert.deepEqual(stored.players, players);
  assert.deepEqual(stored.ratings, ratings);
  assert.deepEqual(stored.times, second.moves.map((_, i) =>
    i === 0 ? { elapsedMs: 2300 } : i === 14 ? { elapsedMs: 9300 } : null));
  await review.locator('#status[data-phase=done]').waitFor({ timeout: 30000 });
  assert.equal(await review.textContent('#selected'), '1. Cf3');
  assert.equal(await review.textContent('#category'), 'Livro');
  assert.equal(await review.textContent('#player-bottom [data-elapsed-ms]'), '2,3 s');
  assert.equal(await review.locator('#history button').count(), 31);
  await review.click('#history-tab');
  await review.click('#history [data-index="14"]');
  await review.click('#summary-tab');
  await review.click('#played');
  assert.equal(await review.textContent('#selected'), '8. Ce4');
  assert.equal(await review.textContent('#best'), 'Dd2');
  assert.equal(await review.textContent('#category'), 'Traiçoeiro');
  assert.equal(await review.textContent('#brilliant-w'), '0');
  assert.equal(await review.textContent('#excellent-w'), '1');
  assert.match(await review.textContent('#explanation'), /Cxe4.*Dd2/);
  await review.screenshot({ path:'artifacts/revisao-tatica.png', fullPage:true, animations:'disabled' });
  await review.close();

  // The same knight now starts under attack. This time the offer really
  // is the top choice, and taking it deflects the defender of the queen.
  const third = archive('Nf3 e6 e4 d5 Nc3 dxe4 Nxe4 Nf6 Nc3 g6 d4 Bg7 Bg5 O-O h4 b5 a4 b4 Ne4 Nxe4 Bxd8',
    {18:9.3}, '1-0');
  await page.evaluate(({pieces, list}) => {
    history.pushState({}, '', '/game/live/103');
    document.getElementById('board-single').innerHTML = pieces;
    document.querySelector('wc-simple-move-list').innerHTML = list;
  }, {pieces:pieceHtml(third.game), list:third.list});
  const [sacrifice] = await Promise.all([context.waitForEvent('page'), open.click()]);
  await sacrifice.locator('#status[data-phase=done]').waitFor({ timeout:30000 });
  await sacrifice.click('#brilliant-w');
  assert.equal(await sacrifice.textContent('#selected'), '10. Ce4');
  assert.equal(await sacrifice.textContent('#category'), 'Brilhante');
  assert.equal(await sacrifice.textContent('#brilliant-w'), '1');
  assert.equal(await sacrifice.textContent('#move'), await sacrifice.textContent('#best'));
  assert.match(await sacrifice.textContent('#explanation'), /Primeira escolha.*Cxe4.*Bxd8/);
  assert.equal(await sacrifice.locator('#board [data-category=brilliant]').count(), 1);
  await sacrifice.screenshot({ path:'artifacts/revisao-brilhante.png', fullPage:true, animations:'disabled' });
  await sacrifice.close();
  await page.close();
  console.log('Archive switch, opening book, ratings, Tricky 8.Ne4 and Brilliant 10.Ne4 passed.');
}
