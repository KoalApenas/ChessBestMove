import { strict as assert } from 'node:assert';
import { Chess } from 'chess.js';

async function checkGraph(review) {
  const graph = await review.evaluate(() => {
    const palette = new Map([...document.querySelectorAll('#counts tr')].map(row => {
      const badge = row.querySelector('.badge');
      return [badge.textContent, {
        category: row.querySelector('button').id.slice(0, -2),
        tone: badge.style.getPropertyValue('--tone'),
      }];
    }));
    const moves = [...document.querySelectorAll('#history button')].map(button => ({
      ...palette.get(button.querySelector('.badge').textContent), index: button.dataset.index,
    }));
    const markers = [...document.querySelectorAll('#markers circle')].map(marker => ({
      category: marker.dataset.category, index: marker.dataset.index, tone: marker.getAttribute('fill'),
    }));
    const fill = id => getComputedStyle(document.getElementById(id)).fill;
    return { moves, markers, white: fill('fill'), black: fill('fill-black') };
  });
  assert.equal(graph.white, 'rgb(255, 255, 255)');
  assert.equal(graph.black, 'rgb(5, 7, 10)');
  // Compare the actual classifications instead of assuming a stable engine score.
  const excluded = ['best', 'great', 'good', 'inaccuracy'];
  assert.deepEqual(graph.markers, graph.moves.filter(move => !excluded.includes(move.category)));
}

async function checkOrientation(review, viewer, players) {
  const black = viewer === 'b';
  assert.equal(await review.getAttribute('#board', 'data-flipped'), String(black));
  assert.equal(await review.locator('#board [data-square]').first().getAttribute('data-square'), black ? 'h1' : 'a8');
  for (const [side, color] of [['bottom', viewer], ['top', black ? 'w' : 'b']]) {
    const player = review.locator('#player-' + side);
    assert.equal(await player.getAttribute('data-color'), color);
    if (players) assert.equal(await player.locator('.player-name').textContent(), players[color]);
  }
}

async function checkPlayback(review) {
  const playback = review.locator('#playback');
  await review.bringToFront();
  await playback.click();
  await review.locator('#playback[data-playing=true]').waitFor();
  await review.locator('#position').filter({ hasText: '2 / 4' }).waitFor();
  await review.keyboard.press('k');
  assert.equal(await playback.getAttribute('data-playing'), 'false');
  assert.equal(await review.getAttribute('#board', 'data-view'), 'played');
  const position = await review.textContent('#position');
  await review.waitForTimeout(1200); // Longer than the 1100ms playback interval.
  assert.equal(await review.textContent('#position'), position);
}

export async function inspectReview(context, page, count, { viewer, players, elapsed = [] } = {}) {
  const prompt = page.locator('#chessbestmove-review');
  await prompt.getByText('Revisar grátis').waitFor();
  const rect = await prompt.boundingBox();
  assert.ok(rect.x > 900 && rect.y > 700 && rect.width < 280);
  const pending = context.waitForEvent('page');
  await prompt.getByText('Revisar grátis').click();
  const review = await pending;
  await review.locator('#status[data-phase=done]').waitFor({ timeout: 15000 });
  assert.ok(review.url().includes('/review.html#'));
  assert.equal(await review.locator('#history button').count(), count);
  assert.equal(await review.locator('#counts tr').count(), 10);
  assert.equal(await review.locator('#board [data-square]').count(), 64);
  assert.equal(await review.locator('#counts button').evaluateAll(cells => cells.reduce((sum,cell) => sum + Number(cell.textContent),0)), count);
  await checkGraph(review);
  if (viewer) await checkOrientation(review, viewer, players);
  if (players) {
    for (const table of ['#summary', '#moves']) {
      assert.deepEqual(await review.locator(table + ' [data-player]').allTextContents(), [players.w, players.b]);
    }
  }
  assert.deepEqual(await review.locator('#history [data-elapsed-ms]').evaluateAll(items =>
    items.map(item => Number(item.dataset.elapsedMs))), elapsed);
  assert.equal(await review.locator('#history [data-clock-ms]').count(), 0);
  if (!elapsed.length) assert.equal(await review.locator('.timing').count(), 0);
  if (count === 4) {
    // In both Fool's Mate fixtures, the next White move from ply 2 permits mate.
    await review.click('#next');
    await review.click('#blunder-w');
    assert.equal(await review.textContent('#position'), '3 / 4');
    assert.equal(await review.locator('#category').textContent(), 'Capivarada');
    assert.equal(await review.locator('#arrows [data-move]').count(), 2);
    const badge = review.locator('#board [data-square=g4] .move-badge[data-category=blunder]');
    assert.equal(await badge.textContent(), '??');
    const marker = review.locator('#markers circle[data-index="2"][data-category=blunder]');
    assert.equal(await badge.evaluate(el => getComputedStyle(el).backgroundColor),
      await marker.evaluate(el => getComputedStyle(el).fill));
    if (elapsed.length) {
      await review.click('#history-tab');
      assert.equal(await review.textContent('#player-top [data-elapsed-ms]'), '3,7 s');
      assert.equal(await review.locator('#player-bottom [data-elapsed-ms]').count(), 0);
      await review.screenshot({ path: 'artifacts/tempo.png', fullPage: true, animations: 'disabled' });
    }
    await review.click('#flip');
    await checkOrientation(review, 'w', players);
    await review.keyboard.press('f');
    await checkOrientation(review, 'b', players);
    await review.click('#alternative');
    assert.equal(await review.locator('#arrows [data-move]').count(), 0);
    assert.equal(await review.locator('#board .move-badge').count(), 0);
    await review.click('#next');
    assert.match(await review.locator('#explanation').textContent(), /mate/i);
    await review.click('#language');
    await review.getByText('Game review', { exact: true }).first().waitFor();
    await review.click('#history-tab');
    await review.locator('#history [data-index="2"]').click();
    assert.equal(await review.locator('#category').textContent(), 'Blunder');
    if (elapsed.length) {
      assert.equal(await review.textContent('#history [data-index="2"] [data-elapsed-ms]'), '3.7 s');
      await checkOrientation(review, 'b', players);
    }
    await review.keyboard.press('Home');
    assert.equal(await review.locator('#position').textContent(), '1 / 4');
    if (elapsed.length) await checkPlayback(review);
    await review.click('#language');
    await review.locator('html[lang="pt-BR"]').waitFor({ state:'attached' });
  } else if (count > 20) {
    // An archive with a scrolling history and an unavailable timestamp.
    await review.click('#history-tab');
    assert.equal(await review.locator('#history [data-index="3"] .timing').count(), 0);
    await review.click('#played');
    await review.locator('#history [data-index="10"]').click();
    await review.locator('#board [data-square=f7] .move-badge').waitFor();
    await review.screenshot({ path:'artifacts/revisao.png', fullPage:true, animations:'disabled' });
    await review.click('#playback');
    await review.locator('#playback[data-playing=true]').waitFor();
    await review.keyboard.press('End');
    assert.equal(await review.getAttribute('#playback', 'data-playing'), 'false');
    assert.equal(await review.textContent('#position'), count + ' / ' + count);
  }
  await review.close();
}

export async function unratedTests(context, url, pieceHtml, checkArrows) {
  const popup = await context.newPage();
  await popup.goto(url + 'popup.html');
  await popup.locator('#enabled:checked').waitFor({ state: 'attached' });
  assert.equal(await popup.isChecked('#unrated'), false);
  assert.equal(await popup.getByRole('switch').count(), 2);
  assert.equal(await popup.locator('dialog, input[type=text]').count(), 0);
  await popup.getByText(/pode perder a conta/).waitFor();
  await popup.getByText(/Partidas com rating ou sem confirmação/).waitFor();
  assert.ok((await popup.locator('body').boundingBox()).height <= 600);
  await popup.click('#language');
  await popup.getByText(/risk losing your account/).waitFor();
  await popup.getByText(/unknown rating status stay blocked/).waitFor();
  assert.ok((await popup.locator('body').boundingBox()).height <= 600);
  const game = new Chess();
  const page = await context.newPage();
  const base = 'https://www.chess.com';
  const arrows = page.locator('#chessbestmove-overlay');
  const prompt = page.locator('#chessbestmove-review');
  const info = page.locator('.game-info-tab-component');
  const board = page.locator('#board-single');
  const infoRow = '<div>Variant: Standard (Unrated)</div>';
  const players = { w: 'VentoNorte', b: 'MarAzul' };
  await page.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Fixture</title>' +
      '<div id="board-layout-player-top"><div class="cc-user-username-component">' + players.w +
        '</div><div class="clock-component clock-white">8:55</div></div>' +
      '<wc-chess-board class="flipped" id="board-single" style="display:block;width:528px;height:528px">' +
        pieceHtml(game) + '</wc-chess-board>' +
      '<div id="board-layout-player-bottom"><div class="cc-user-username-component">' + players.b +
        '</div><div class="clock-component clock-black">9:50</div></div>' +
      '<div id="board-layout-sidebar"><div class="game-info-tab-component"></div>' +
      '<div id="chat">Variant: Standard (Unrated)</div></div>',
  }));
  async function noHints() {
    await arrows.waitFor({state:'detached'});
    await page.waitForTimeout(560);
    assert.equal(await arrows.count(),0);
    assert.equal(await prompt.count(),0);
  }
  await page.goto(base + '/game/live/123?unrated=1');
  await noHints();
  await info.evaluate((el, html) => { el.innerHTML = html; }, infoRow);
  await noHints(); // Valid unrated evidence alone cannot enable hints.
  await info.evaluate(el => { el.replaceChildren(); });
  await popup.getByRole('switch', { name: /Unrated only/ }).click();
  await popup.reload();
  await popup.locator('#unrated:checked').waitFor({ state: 'attached' });
  await popup.click('#language');
  await popup.getByText(/Só sem rating/).waitFor();
  await noHints(); // The query parameter and chat text cannot substitute for Info.
  await info.evaluate((el, html) => { el.innerHTML = html + '<div>Standard (Rated)</div>'; }, infoRow);
  await noHints();
  await info.evaluate(el => { el.innerHTML = '<div>Variant: Standard (Rated)</div>'; });
  await noHints();
  await info.evaluate((el, html) => { el.innerHTML = html; }, infoRow);
  await checkArrows(page,game);
  await board.evaluate(node => { node.dataset.rated = 'true'; });
  await noHints();
  await board.evaluate(node => { delete node.dataset.rated; });
  await checkArrows(page, game);
  await info.evaluate(el => el.remove());
  game.move('e4');
  await board.evaluate((node, pieces) => { node.innerHTML = pieces; }, pieceHtml(game));
  await noHints();
  game.move('c5');
  await board.evaluate((node, pieces) => { node.innerHTML = pieces; }, pieceHtml(game));
  await checkArrows(page,game);
  const opponent = page.locator('#board-layout-player-top .cc-user-username-component');
  await opponent.evaluate(node => { node.textContent = 'AnotherPlayer'; });
  await noHints();
  await opponent.evaluate((node, name) => { node.textContent = name; }, players.w);
  await noHints();
  await opponent.evaluate(node => { node.textContent = 'AnotherPlayer'; });
  await page.locator('#board-layout-sidebar').evaluate(el => {
    el.insertAdjacentHTML('afterbegin','<div class="game-info-tab-component"><div>Variante: Padrão (Sem rating)</div></div>');
  });
  await checkArrows(page, game);
  await popup.click('#unrated');
  await noHints();
  assert.equal(await popup.isChecked('#enabled'), true);
  await popup.click('#unrated');
  await checkArrows(page, game);
  await page.evaluate(() => history.pushState({}, '', '/game/live/124'));
  await noHints();
  await info.evaluate(el => {
    el.outerHTML = '<div class="game-info-tab-component"><div>Variant: Standard (Rated)</div></div>';
  });
  await noHints();
  game.reset();
  await page.goto(base + '/play/online');
  await page.evaluate(() => history.pushState({}, '', '/pt-BR/game/live/125'));
  await info.evaluate((el, html) => { el.innerHTML = html; }, infoRow);
  await checkArrows(page,game);
  await page.goto(base + '/game/daily/456');
  await info.evaluate(el => { el.innerHTML = '<div>Variant: Standard (Rated)</div>'; });
  await noHints();
  await popup.click('#unrated');
  await popup.click('.switch');

  // The clocks above show the present time, never historical ply times.
  const row = (white, black, wTime, bTime) =>
    '<div class="main-line-row move-list-row">' +
      '<div class="node white-move main-line-ply"><span class="node-highlight-content">' + white + '</span></div>' +
      (black ? '<div class="node black-move main-line-ply"><span class="node-highlight-content">' + black + '</span></div>' : '') +
      '<div class="time-white">' + wTime + '</div>' +
      (black ? '<div class="time-black">' + bTime + '</div>' : '') + '</div>';
  const opening = row('f3', 'e5', '0.1s', '0.9s');
  for (const move of ['f3','e5','g4']) game.move(move);
  await page.evaluate(({ pieces, moves }) => {
    document.querySelector('#board-single').innerHTML = pieces;
    document.querySelector('.game-info-tab-component').outerHTML =
      '<wc-simple-move-list class="move-list">' + moves + '</wc-simple-move-list>';
  }, { pieces: pieceHtml(game), moves: opening + row('g4', null, '3.7s') });
  await noHints();
  game.move('Qh4#');
  await page.evaluate(({ pieces, moves }) => {
    document.querySelector('#board-single').innerHTML = pieces;
    document.querySelector('.move-list').innerHTML = moves +
      '<div class="result-row"><span class="game-result">0-1</span></div>';
  }, { pieces: pieceHtml(game), moves: opening + row('g4', 'Qh4#', '3.7s', '1.2s') });
  await inspectReview(context, page, 4, { viewer: 'b', players, elapsed: [100, 900, 3700, 1200] });
  await prompt.getByLabel('Fechar').click();
  await prompt.waitFor({state:'detached'});
  game.reset();
  for (const move of 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Nb4 a3 Nxc2+ Kd1 Nxa1 Nxd5'.split(' ')) {
    game.move(move);
  }
  const moves = game.history();
  const seconds = [0.3,0.9,1.4,null,1.1,2,4.9,12,6,3.5,15.6,2.9,1.3,11.2,5,8,9,7,1.7,19,7.1];
  const label = i => seconds[i] == null ? '' : seconds[i] + 's';
  let historyRows = '';
  for (let i = 0; i < moves.length; i += 2) historyRows += row(moves[i], moves[i+1], label(i), label(i+1));
  await page.goto(base + '/game/live/876');
  // An archived game may be opened with the viewer on top. Match their
  // account profile without using the color selected for hints.
  await page.evaluate(() => {
    document.body.insertAdjacentHTML('afterbegin',
      '<nav id="sidebar-main-menu"><a class="nav-link-user" href="/member/ventonorte">VentoNorte</a></nav>');
  });
  await info.evaluate((el, rows) => {
    el.innerHTML = '<div class="game-info-tab-result">Draw (½ - ½)</div><div>Variant: Standard (Rated)</div>';
    const tab = document.createElement('button');
    tab.role = 'tab';
    tab.textContent = 'Moves';
    tab.addEventListener('click', () => {
      el.outerHTML = '<wc-simple-move-list class="move-list">' + rows +
        '<div class="result-row">1/2-1/2</div></wc-simple-move-list>';
    });
    el.after(tab);
  }, historyRows);
  await inspectReview(context, page, moves.length, {
    viewer: 'w', players, elapsed: seconds.filter(value => value !== null).map(value => Math.round(value * 1000)),
  });
  await page.close();
  await popup.close();
  console.log('Unrated opt-in, rating checks, new opponents, SPA, review, timing, playback and languages passed.');
}
