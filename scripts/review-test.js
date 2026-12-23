import { strict as assert } from 'node:assert';
import { Chess } from 'chess.js';
import { liveBoardTest } from './live-board-test.js';

const tones = {
  brilliant:'#26C2A3', excellent:'#749BBF', tricky:'#7A66F4', book:'#D5A47D',
  best:'#81B64C', great:'#81B64C', good:'#95B776', inaccuracy:'#F7C631',
  mistake:'#FFA459', miss:'#FF7769', blunder:'#FA412D',
};

async function checkBadges(review, count, english = false) {
  const theme = english ? 'light' : 'dark';
  await review.locator('html[lang="' + (english ? 'en' : 'pt-BR') + '"][data-theme=' + theme + ']').waitFor();
  const result = await review.evaluate(() => {
    const badges = selector => [...document.querySelectorAll(selector)].map(node => {
      const style = getComputedStyle(node);
      const { width, height } = node.getBoundingClientRect();
      return {
        category:node.dataset.category, color:style.backgroundColor, opacity:style.opacity,
        symbol:style.color, radius:style.borderRadius, width, height, label:node.ariaLabel,
        thumb:!!node.querySelector('use[href="#icon-great"]') && !node.textContent.includes('↑'),
      };
    });
    return {
      summary:badges('#counts .badge'), history:badges('#history .badge'), board:badges('#board .move-badge'),
      markers:[...document.querySelectorAll('#markers circle')].map(node =>
        [node.dataset.category, getComputedStyle(node).fill]),
      hasThumb:!!document.querySelector('#icon-great path'),
    };
  });
  const color = key => 'rgb(' + tones[key].slice(1).match(/../g).map(n => parseInt(n, 16)).join(', ') + ')';
  assert.deepEqual(result.summary.map(b => b.category).sort(), Object.keys(tones).sort());
  assert.equal(result.history.length, count);
  assert.equal(result.board.length, 1);
  assert.ok(result.hasThumb);
  for (const badge of [...result.summary, ...result.history, ...result.board]) {
    assert.equal(badge.color, color(badge.category), theme + ' ' + badge.category);
    assert.equal(badge.opacity, '1');
    assert.equal(badge.symbol, 'rgb(255, 255, 255)');
    assert.equal(badge.radius, '50%');
    if (badge.width) assert.ok(Math.abs(badge.width - badge.height) < 1, JSON.stringify(badge));
    assert.equal(badge.thumb, badge.category === 'great');
    if (badge.thumb) assert.equal(badge.label, english ? 'Excellent' : 'Ótimo');
  }
  for (const [category, fill] of result.markers) assert.equal(fill, color(category));
}

async function checkGraph(review) {
  const graph = await review.evaluate(() => {
    const palette = new Map([...document.querySelectorAll('#counts tr')].map(row => {
      const badge = row.querySelector('.badge');
      return [badge.dataset.category, {
        category: row.querySelector('button').id.slice(0, -2),
        tone: badge.style.getPropertyValue('--tone'),
      }];
    }));
    const moves = [...document.querySelectorAll('#history button')].map(button => ({
      ...palette.get(button.querySelector('.badge').dataset.category), index: button.dataset.index,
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
  const excluded = ['book', 'best', 'great', 'good', 'inaccuracy'];
  assert.deepEqual(graph.markers, graph.moves.filter(move => !excluded.includes(move.category)));
}

async function checkBook(review) {
  // 1. e4 c5 is in the bundled opening book for both sides.
  assert.equal(await review.textContent('#category'), 'Livro');
  assert.match(await review.textContent('#explanation'), /^Abertura · B00 · .+/);
  assert.equal(await review.locator('#history .badge[data-category=book]').count(), 2);
  assert.equal(await review.locator('#board [data-square=e4] .move-badge[aria-label=Livro] use[href="#icon-book"]').count(), 1);
  assert.equal(await review.textContent('#book-w'), '1');
  assert.equal(await review.textContent('#book-b'), '1');
  await review.click('#book-b');
  assert.equal(await review.textContent('#position'), '2 / 2');
  assert.match(await review.textContent('#explanation'), /B20 · Sicilian Defense/);
  await review.click('#language');
  await review.locator('html[lang=en]').waitFor({ state:'attached' });
  assert.equal(await review.textContent('#category'), 'Book');
  assert.match(await review.textContent('#explanation'), /^Opening · B20 · Sicilian Defense/);
  assert.equal(await review.locator('#history [data-index="1"] .badge').getAttribute('aria-label'), 'Book');
  await review.click('#info');
  assert.match(await review.innerText('#formula'), /expected points lost/);
  await review.click('#info');
  await review.click('#language');
  await review.locator('html[lang="pt-BR"]').waitFor({ state:'attached' });
  const desktop = review.viewportSize();
  await review.setViewportSize({ width: 375, height: 812 });
  assert.ok(await review.evaluate(() => {
    const summary = document.getElementById('summary');
    return document.documentElement.scrollWidth <= innerWidth && summary.scrollHeight <= summary.clientHeight;
  }));
  await review.setViewportSize(desktop);
  await review.screenshot({ path: 'artifacts/livro.png', fullPage: true, animations: 'disabled' });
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
  assert.equal(await review.locator('#counts tr').count(), 11);
  assert.equal(await review.locator('#board [data-square]').count(), 64);
  assert.equal(await review.locator('#counts button').evaluateAll(cells => cells.reduce((sum,cell) => sum + Number(cell.textContent),0)), count);
  for (const color of ['w', 'b']) assert.match(await review.textContent('#accuracy-' + color), /^(\d{1,2}|100)%$/);
  await checkGraph(review);
  await checkBadges(review, count);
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
  if (count === 2) {
    await checkBook(review);
  } else if (count === 4) {
    // In both Fool's Mate fixtures, the next White move from ply 2 permits mate.
    await review.click('#next');
    await review.click('#blunder-w');
    assert.equal(await review.textContent('#position'), '3 / 4');
    assert.equal(await review.locator('#category').textContent(), 'Capivarada');
    await review.click('#compare');
    assert.equal(await review.locator('#arrows [data-move]').count(), 2);
    const badge = review.locator('#board [data-square=g4] .move-badge[data-category=blunder]');
    assert.equal(await badge.textContent(), '??');
    const marker = review.locator('#markers circle[data-index="2"][data-category=blunder]');
    assert.equal(await badge.evaluate(el => getComputedStyle(el).backgroundColor),
      await marker.evaluate(el => getComputedStyle(el).fill));
    if (!elapsed.length) {
      const saved = await review.evaluate(() => chrome.storage.local.get(['theme','language']));
      try {
        await review.evaluate(() => chrome.storage.local.set({theme:'light', language:'en'}));
        await review.click('#history-tab');
        await checkBadges(review, count, true);
      } finally {
        await review.evaluate(async settings => {
          await chrome.storage.local.remove(['theme','language'].filter(key => !(key in settings)));
          await chrome.storage.local.set(settings);
        }, saved);
        await review.locator('html[lang="pt-BR"][data-theme=dark]').waitFor();
        await review.click('#summary-tab');
      }
    }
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
    // Only the reply to the alternative belongs on the resulting position.
    await review.locator('#arrows[data-phase=ready] [data-move]').waitFor();
    assert.equal(await review.locator('#arrows [data-move]').count(), 1);
    const alternative = new Chess(await review.getAttribute('#board','aria-label'));
    assert.ok(alternative.move(await review.getAttribute('#arrows [data-move]', 'data-move')));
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

async function openConfirmation(popup, english = false) {
  const body = popup.locator('body');
  const { width, height } = await body.boundingBox();
  assert.ok(height <= 600);
  await popup.setViewportSize({ width: Math.ceil(width), height: Math.ceil(height) });
  assert.match(await popup.innerText('#warning'), /ban/i);
  await popup.locator('label:has(#human)').click();
  const dialog = popup.locator('#human-dialog');
  await dialog.waitFor();
  assert.equal(await popup.isChecked('#human'), false);
  assert.equal(await popup.locator('#cancel-human:focus').count(), 1);
  assert.equal(await popup.innerText('#confirm-human'), english ? 'Confirm' : 'Confirmar');
  const warning = await dialog.innerText();
  for (const pattern of english ? [/ban/i, /friends/i, /consent/i, /no rating filter/i, /all tabs/i]
    : [/ban/i, /amigos/i, /consentimento/i, /sem filtro de rating/i, /todas as abas/i]) {
    assert.match(warning, pattern);
  }
  const bounds = await dialog.boundingBox();
  assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= Math.ceil(height));
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= Math.ceil(width));
  if (!english) await body.screenshot({ path: 'artifacts/confirmacao.png', animations: 'disabled' });
}

async function noHints(page) {
  const arrows = page.locator('#chessbestmove-overlay');
  await arrows.waitFor({state:'detached'});
  await page.waitForTimeout(560); // Include the next periodic board check.
  assert.equal(await arrows.count(), 0);
  assert.equal(await page.locator('#chessbestmove-review').count(), 0);
}

export async function humanTests(context, url, pieceHtml, checkArrows) {
  const popup = await context.newPage();
  await popup.goto(url + 'popup.html');
  // An old opt-in only covered verified unrated games. It cannot grant
  // the broader permission introduced by the new confirmation dialog.
  await popup.evaluate(() => chrome.storage.local.set({ unrated:true }));
  await popup.reload();
  await popup.locator('#enabled:checked').waitFor({ state:'attached' });
  const dialog = popup.locator('#human-dialog');
  const human = popup.locator('#human');
  assert.equal(await human.isChecked(), false);
  assert.equal(await popup.getByRole('switch').count(), 2);
  assert.equal(await dialog.isVisible(), false);

  // Both tabs use only local HTML. The live game has neither names nor
  // an Info panel. The daily game supplies explicit rating metadata.
  const game = new Chess();
  const page = await context.newPage();
  const live = await context.newPage();
  const base = 'https://www.chess.com';
  const prompt = page.locator('#chessbestmove-review');
  const info = page.locator('.game-info-tab-component');
  const players = { w: 'VentoNorte', b: 'MarAzul' };
  const boardHtml = '<wc-chess-board class="flipped" id="board-single" style="display:block;width:528px;height:528px">' +
    pieceHtml(game) + '</wc-chess-board>';
  await live.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><div id="board-layout-chessboard">' + boardHtml + '</div><wc-simple-move-list></wc-simple-move-list>',
  }));
  await page.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Fixture</title>' +
      '<div id="board-layout-player-top"><div class="cc-user-username-component">' + players.w +
        '</div><div class="clock-component clock-white">8:55</div></div>' + boardHtml +
      '<div id="board-layout-player-bottom"><div class="cc-user-username-component">' + players.b +
        '</div><div class="clock-component clock-black">9:50</div></div>' +
      '<div id="board-layout-sidebar"><div class="game-info-tab-component"><div>Variant: Standard (Unrated)</div></div></div>',
  }));
  await live.goto(base + '/game/live/123');
  await page.goto(base + '/game/daily/456');
  const neither = () => Promise.all([noHints(live), noHints(page)]);
  const both = () => Promise.all([checkArrows(live, game), checkArrows(page, game)]);
  await neither();

  await popup.click('#language');
  await popup.locator('html[lang=en]').waitFor({state:'attached'});
  await openConfirmation(popup, true);
  await neither();
  await popup.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await human.isChecked(), false);
  await neither();
  await popup.click('#language');
  await popup.locator('html[lang="pt-BR"]').waitFor({state:'attached'});
  await openConfirmation(popup);
  await popup.click('#cancel-human');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await human.isChecked(), false);
  await neither();

  await page.locator('#board-single').evaluate(board => { board.dataset.rated = 'true'; });
  await info.evaluate(el => { el.innerHTML = '<div>Variant: Standard (Rated)</div>'; });
  await popup.click('.switch');
  await popup.locator('#enabled:not(:checked)').waitFor({state:'attached'});
  await openConfirmation(popup);
  assert.equal(await popup.isChecked('#enabled'), false);
  await neither();
  await popup.click('#confirm-human');
  await dialog.waitFor({state:'hidden'});
  await both();
  await popup.reload();
  await popup.locator('#human:checked').waitFor({ state:'attached' });
  assert.equal(await popup.isChecked('#enabled'), true);

  // A newly opened unrated game also works, with no manual Info step.
  await page.goto(base + '/game/daily/457');
  await checkArrows(page, game);
  await popup.locator('label:has(#human)').click();
  await neither();
  assert.equal(await popup.isChecked('#enabled'), true);
  assert.equal(await human.isChecked(), false);
  assert.equal(await dialog.isVisible(), false);
  await popup.locator('label:has(#human)').click();
  await popup.click('#confirm-human');
  await both();

  // A different board ID inside the board region and a placement-only
  // FEN are usable when the legal history confirms the position.
  const board = live.locator('wc-chess-board');
  const line = new Chess();
  for (const san of ['e4', 'c5']) {
    line.move(san);
    await board.evaluate((node, { pieces, placement, san }) => {
      node.id = 'board-custom';
      node.game = { getFEN: () => placement };
      node.innerHTML = pieces;
      const ply = document.createElement('div');
      ply.className = 'main-line-ply';
      ply.textContent = san;
      document.querySelector('wc-simple-move-list').append(ply);
    }, { pieces:pieceHtml(line), placement:line.fen().split(' ')[0], san });
    if (line.turn() === 'b') await noHints(live);
    else await checkArrows(live, line);
  }

  // Reusing a board in SPA navigation must never mix up game identities.
  await board.evaluate(node => { node.dataset.gameId = '123'; });
  await live.evaluate(() => history.pushState({}, '', '/game/live/124'));
  await noHints(live);
  await board.evaluate(node => { node.dataset.gameId = '124'; });
  await checkArrows(live, line);
  await live.evaluate(() => history.pushState({}, '', '/play/online'));
  await noHints(live);
  await board.evaluate(node => { delete node.dataset.gameId; });
  await live.evaluate(() => history.pushState({}, '', '/pt-BR/game/live/125'));
  await checkArrows(live, line);
  await live.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<div class="game-over-modal-title-component">Game over</div>');
  });
  await live.locator('#chessbestmove-review').waitFor();
  await live.locator('#chessbestmove-overlay').waitFor({state:'detached'});
  await live.close();

  await liveBoardTest(context, popup, pieceHtml, checkArrows);
  await checkArrows(page, game);
  await popup.click('.switch');
  await noHints(page);
  assert.equal(await human.isChecked(), false);
  assert.equal(await popup.isChecked('#enabled'), false);
  await popup.click('.switch');
  await noHints(page);
  assert.equal(await popup.isChecked('#enabled'), true);
  assert.equal(await human.isChecked(), false);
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
  await noHints(page);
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
  console.log('Confirmation, cancellation, cross-tab controls, live and daily boards, SPA and review passed.');
}
