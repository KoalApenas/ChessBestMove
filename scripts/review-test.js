import { strict as assert } from 'node:assert';
import { Chess } from 'chess.js';

export async function inspectReview(context, page, count) {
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
  if (count === 4) {
    await review.click('#blunder-w');
    assert.equal(await review.locator('#category').textContent(), 'Capivarada');
    assert.equal(await review.locator('#arrows [data-move]').count(), 2);
    await review.screenshot({ path: 'artifacts/revisao.png', fullPage: true });
    await review.click('#alternative');
    assert.equal(await review.locator('#arrows [data-move]').count(), 0);
    await review.click('#next');
    assert.match(await review.locator('#explanation').textContent(), /mate/i);
    await review.click('#language');
    await review.getByText('Game review', { exact: true }).first().waitFor();
    await review.click('#history-tab');
    await review.locator('#history [data-index="2"]').click();
    assert.equal(await review.locator('#category').textContent(), 'Blunder');
    await review.keyboard.press('Home');
    assert.equal(await review.locator('#position').textContent(), '1 / 4');
    await review.click('#language');
    await review.locator('html[lang="pt-BR"]').waitFor({ state:'attached' });
  }
  await review.close();
}

export async function friendTests(context, url, pieceHtml, checkArrows) {
  const popup = await context.newPage();
  await popup.goto(url + 'popup.html');
  await popup.click('#language');
  await popup.getByText('Chess.com friend').first().waitFor();
  await popup.click('#manage-friend');
  await popup.locator('#friend-dialog').screenshot({ path: 'artifacts/friend.png' });
  await popup.fill('#friend', '@Member_1');
  await popup.click('#friend-form button[type=submit]');
  await popup.getByText('@member_1').waitFor();
  await popup.click('#language');
  await popup.getByText('Amigo no Chess.com').first().waitFor();
  const game = new Chess();
  const page = await context.newPage();
  const base = 'https://www.chess.com';
  const arrows = page.locator('#chessbestmove-overlay');
  const prompt = page.locator('#chessbestmove-review');
  const info = page.locator('.game-info-tab-component');
  const board = page.locator('#board-single');
  const infoRow = '<div>Variant: Standard (Unrated)</div>';
  await page.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Fixture</title>' +
      '<div id="board-layout-player-top"><div class="cc-user-username-component">Member_1</div></div>' +
      '<wc-chess-board id="board-single" style="display:block;width:528px;height:528px">' + pieceHtml(game) + '</wc-chess-board>' +
      '<div id="board-layout-player-bottom"><div class="cc-user-username-component">Member_2</div></div>' +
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
  await info.evaluate((el, html) => { el.innerHTML = html + '<div>Standard (Rated)</div>'; }, infoRow);
  await noHints();
  await info.evaluate((el, html) => { el.innerHTML = html; }, infoRow);
  await checkArrows(page,game);
  await info.evaluate(el => el.remove());
  game.move('e4');
  await board.evaluate((node, pieces) => { node.innerHTML = pieces; }, pieceHtml(game));
  await noHints();
  game.move('c5');
  await board.evaluate((node, pieces) => { node.innerHTML = pieces; }, pieceHtml(game));
  await checkArrows(page,game);
  await page.locator('#board-layout-player-top div').evaluate(node => { node.textContent = 'AnotherPlayer'; });
  await noHints();
  await page.locator('#board-layout-player-top div').evaluate(node => { node.textContent = 'Member_1'; });
  await noHints();
  await page.locator('#board-layout-sidebar').evaluate(el => {
    el.insertAdjacentHTML('afterbegin','<div class="game-info-tab-component"><div>Variante: Padrão (Sem rating)</div></div>');
  });
  await checkArrows(page, game);
  await page.evaluate(() => history.pushState({}, '', '/game/live/124'));
  await noHints();
  await info.evaluate(el => { el.innerHTML = '<div>Variant: Standard (Rated)</div>'; });
  await noHints();
  game.reset();
  await page.goto(base + '/play/online');
  await page.evaluate(() => history.pushState({}, '', '/pt-BR/game/live/125'));
  await info.evaluate((el, html) => { el.innerHTML = html; }, infoRow);
  await checkArrows(page,game);
  await popup.click('#manage-friend');
  await popup.click('#clear-friend');
  await noHints();
  await popup.click('.switch');
  await page.goto(base + '/game/daily/456');
  await info.evaluate(el => { el.innerHTML = '<div>Variant: Standard (Rated)</div>'; });
  await noHints();
  game.move('e4');
  game.move('c5');
  game.move('Nf3');
  await board.evaluate((node, pieces) => { node.innerHTML = pieces; }, pieceHtml(game));
  await info.evaluate(el => { el.outerHTML =
    '<wc-simple-move-list class="move-list">' + ['e4','c5','Nf3'].map(move =>
      '<div class="node main-line-ply"><span class="node-highlight-content">' + move + '</span></div>'
    ).join('') + '</wc-simple-move-list>'; });
  await noHints();
  await page.locator('.move-list').evaluate(el => el.insertAdjacentHTML('beforeend',
    '<div class="result-row"><span class="game-result">1-0</span></div>'));
  await inspectReview(context,page,3);
  await prompt.getByLabel('Fechar').click();
  await prompt.waitFor({state:'detached'});
  await page.goto(base + '/game/live/876');
  await info.evaluate(el => {
    el.innerHTML = '<div class="game-info-tab-result">Draw (½ - ½)</div><div>Variant: Standard (Rated)</div>';
    const tab = document.createElement('button');
    tab.role = 'tab';
    tab.textContent = 'Moves';
    tab.addEventListener('click', () => {
      el.outerHTML = '<wc-simple-move-list class="move-list">' +
        ['e4', 'c5','Nf3'].map(move => '<div class="main-line-ply">' + move + '</div>').join('') +
        '<div class="result-row">1/2-1/2</div></wc-simple-move-list>';
    });
    el.after(tab);
  });
  await inspectReview(context,page,3);
  await page.close();
  await popup.close();
  console.log('Friend, unrated evidence, rematch, SPA, review with hints off and language checks passed.');
}
