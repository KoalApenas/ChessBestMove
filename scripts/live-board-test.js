import { strict as assert } from 'node:assert';
import { Chess } from 'chess.js';

// Verify actual pixels, not just the SVG attributes. A site layer with a
// higher z-index used to be enough to cover an otherwise correct arrow.
async function checkPixels(page) {
  const png = await page.screenshot({ path: 'artifacts/setas.png' });
  const count = await page.evaluate(async data => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { x, y, width, height } = document.querySelector('#board-single').getBoundingClientRect();
    const pixels = ctx.getImageData(x, y, width, height).data;
    let primary = 0, secondary = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
      // Primary #18edb3 and the alternative #15cfff at 25% over white.
      if (r === 24 && g === 237 && b === 179) primary++;
      if (Math.abs(r - 196) <= 2 && Math.abs(g - 243) <= 2 && b === 255) secondary++;
    }
    return {primary, secondary};
  }, png.toString('base64'));
  assert.ok(count.primary > 100 && count.secondary > 100, JSON.stringify(count));
  console.log('Visible primary and secondary arrow pixels', count);
}

export async function liveBoardTest(context, popup, pieceHtml, checkArrows) {
  const tab = await context.newPage();
  // The bottom player is Black. The initial manual selection is White.
  const position = new Chess();
  for (const san of ['e4', 'c5', 'Nc3', 'Nc6', 'Nf3']) position.move(san);
  const html = '<!doctype html><style>wc-chess-board{display:block;position:relative;z-index:40;' +
    'width:696px;height:696px;background:white}</style>' +
    '<wc-chess-board id="board-live" style="position:absolute;left:-720px"></wc-chess-board>' +
    '<div class="move-list"><div class="result-row">1-0</div></div>' +
    '<div id="board-layout-player-top"><div class="clock-component clock-top clock-white">5:00</div></div>' +
    '<div id="board-layout-chessboard"><wc-chess-board id="board-single" class="board flipped" data-rated="false">' +
    '<div class="element-pool"><div class="piece wp square-12"></div></div>' +
    '<div class="piece"></div>' + pieceHtml(position) + '</wc-chess-board></div>' +
    '<div id="board-layout-player-bottom"><div class="clock-component clock-bottom clock-black clock-player-turn">5:00</div></div>' +
    '<div id="board-layout-sidebar"><wc-move-list></wc-move-list><wc-simple-move-list class="move-list">' +
    position.history().map(san => '<div class="main-line-ply"><span class="node-highlight-content">' +
      san + '</span></div>').join('') + '</wc-simple-move-list></div>';
  await tab.route('**/*', route => route.fulfill({ contentType:'text/html', body:html }));
  await tab.goto('https://www.chess.com/home');
  await tab.bringToFront();
  const status = async phase => {
    const banner = popup.locator('#game-status[data-phase="' + phase + '"]');
    await banner.waitFor({ state:'attached' });
    return banner.innerText();
  };
  await status('lobby');
  await tab.evaluate(() => history.pushState({}, '', '/game/live/782'));
  await tab.evaluate(() => history.replaceState({}, '', '/game/782'));
  assert.match(await status('turn'), /Auto/);
  assert.equal(await tab.locator('#chessbestmove-overlay').count(), 0);
  await popup.locator('label:has([value="auto"])').click();
  await tab.bringToFront();
  await checkArrows(tab, position);
  assert.match(await status('ready'), /2 setas para as pretas/);
  await checkPixels(tab);
  await popup.locator('body').screenshot({path:'artifacts/auto.png', animations:'disabled'});
  // A direct load starts on the short URL. A subsequent canonicalization
  // should leave the same overlay and worker session on screen.
  await tab.reload();
  await checkArrows(tab, position);
  await tab.evaluate(() => history.replaceState({}, '', '/game/live/782'));
  await checkArrows(tab, position);
  await tab.evaluate(() => history.replaceState({}, '', '/game/782'));
  await checkArrows(tab, position);
  assert.match(await status('ready'), /2 setas para as pretas/);

  // A newly paired player with White should see both arrows on the short
  // URL before either player moves. Aborting must remove them immediately.
  const start = new Chess();
  await tab.evaluate(pieces => {
    history.pushState({}, '', '/play/online');
    document.querySelector('#board-live').remove();
    const board = document.querySelector('#board-single');
    board.classList.remove('flipped');
    board.innerHTML = pieces;
    document.querySelector('#board-layout-sidebar').innerHTML =
      '<wc-simple-move-list class="move-list"></wc-simple-move-list>';
    for (const side of ['top', 'bottom']) {
      const clock = document.querySelector('.clock-' + side);
      clock.className = 'clock-component clock-' + side +
        (side === 'bottom' ? ' clock-white clock-player-turn' : ' clock-black');
      clock.textContent = '10:00';
    }
  }, pieceHtml(start));
  await status('lobby');
  await tab.evaluate(() => history.pushState({}, '', '/game/783'));
  await checkArrows(tab, start);
  assert.match(await status('ready'), /2 setas para as brancas/);
  await checkPixels(tab);
  async function abortWithoutMoves(expected, title = 'Partida abortada') {
    await tab.evaluate(label => {
      document.querySelector('wc-simple-move-list').innerHTML = '<div class="result-row">1/2-1/2</div>';
      const modal = document.createElement('div');
      modal.className = 'game-over-modal-title-component';
      modal.textContent = label;
      document.body.append(modal);
    }, title);
    await tab.locator('#chessbestmove-overlay').waitFor({state:'detached'});
    assert.equal(await status('ended'), expected);
    assert.equal(await tab.locator('.main-line-ply, #chessbestmove-review').count(), 0);

    // Keep the score. Catch even a briefly reattached overlay while the
    // board and the popup each complete another status check.
    const reappeared = await tab.evaluate(async () => {
      const found = [];
      const observer = new MutationObserver(changes => {
        for (const change of changes) for (const node of change.addedNodes) {
          if (node.matches?.('#chessbestmove-overlay, #chessbestmove-review')) found.push(node.id);
        }
      });
      observer.observe(document.body, {childList:true, subtree:true});
      document.querySelector('.game-over-modal-title-component').remove();
      await new Promise(resolve => setTimeout(resolve, 1250));
      observer.disconnect();
      return found;
    });
    assert.deepEqual(reappeared, []);
    assert.equal(await tab.locator('#chessbestmove-overlay, #chessbestmove-review').count(), 0);
    assert.equal(await status('ended'), expected);
  }
  await abortWithoutMoves('Partida abortada. 2 setas para as brancas.');

  // Reuse the same board and starting position for a different game.
  // Black has not had a turn, so the previous game's count must be gone.
  await popup.locator('label:has([value="b"])').click();
  await popup.locator('input[value=b]:checked').waitFor({state:'attached'});
  await tab.bringToFront();
  await tab.evaluate(() => {
    document.querySelector('wc-simple-move-list').replaceChildren();
    history.pushState({}, '', '/game/784');
  });
  assert.match(await status('turn'), /Vez das brancas.*pretas/);
  assert.equal(await tab.locator('#chessbestmove-overlay').count(), 0);
  await abortWithoutMoves('Partida abortada. Sem setas registradas.');

  // A hidden SVG is not evidence that a player could see the arrows.
  await popup.locator('label:has([value="w"])').click();
  await popup.locator('input[value=w]:checked').waitFor({state:'attached'});
  await popup.click('#language');
  await popup.locator('html[lang=en]').waitFor({state:'attached'});
  await tab.bringToFront();
  await tab.addStyleTag({content:'#chessbestmove-overlay { opacity: 0 !important; }'});
  await tab.evaluate(() => {
    document.querySelector('wc-simple-move-list').replaceChildren();
    history.pushState({}, '', '/game/785');
  });
  await checkArrows(tab, start);
  await status('ready');
  await abortWithoutMoves('Game aborted. No arrows recorded.', 'Game Aborted');
  await tab.close();
  await popup.click('#language');
  await popup.locator('html[lang="pt-BR"]').waitFor({state:'attached'});
}
