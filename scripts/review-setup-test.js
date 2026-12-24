import assert from 'node:assert/strict';
import { Chess } from 'chess.js';

// An anonymized Odds Chess score. The first knight starts on d1 and the
// final board has five white knights. Guessing a normal array fails on ply 1.
const odds = 'r1bqkb1r/pppppppp/8/8/8/8/PPPPPPPP/NNNNKNNN w kq - 0 1';
const mate = '8/8/8/p2N1p1p/1pN1kN2/1N4P1/PPPNP2P/4K3 b - - 2 29';
const moves = ('Ndc3 c6 f4 d5 Nab3 g6 Nf2 Bg7 d4 Bf5 Ne3 O-O g3 b5 Nxf5 gxf5 Nfd3 Rb8 Ndc5 b4 ' +
  'N3a4 h5 Na6 Rb5 Nd3 f6 Nf3 Qd6 N4c5 e5 dxe5 fxe5 fxe5 Qg6 Nf4 Qg4 Nc7 Rb6 N7e6 a5 ' +
  'Nxf8 Kxf8 Nd7+ Ke7 Nxb6 Bxe5 Nxe5 c5 Nxg4 c4 Nbxd5+ Kd6 Nge3 Ke5 Nxc4+ Ke4 N1d2#').split(' ');

// The current Share field is the *last* position. The initial FEN only
// appears in PGN after the site has opened its dialog and selected the tab.
function fixture(pieces, line, label, headers, start) {
  const list = line.map(san => '<div class="node main-line-ply"><span class="node-highlight-content">' +
    san.replace(/^[KQRBN]/, '<span data-figurine="$&"></span>') + ' </span></div>').join('');
  return `<!doctype html>
    <div id="board-layout-chessboard">
      <wc-chess-board id="board-single" style="display:block;width:450px;height:450px">${pieces}</wc-chess-board>
    </div>
    <div id="board-layout-sidebar">
      <span class="eco-opening-name">${label}</span>
      <wc-simple-move-list class="move-list">${list}<div class="result-row"><span class="game-result">1-0</span></div></wc-simple-move-list>
      <div class="game-icons-container-component">
        <button aria-label="Compartilhar"><svg data-glyph="graph-nodes-share"></svg></button>
      </div>
    </div>
    <dialog><button class="cc-modal-header-close">Close</button>
      <button id="tab-pgn" aria-selected="false">PGN</button><input id="share-fen" value="${mate}">
      <button id="copy">Copy</button>
    </dialog>
    <script>
      const board = document.querySelector('wc-chess-board');
      board.game = {getFEN:()=>'${mate}', getInitialFEN:()=>${JSON.stringify(start)}};
      const modal = document.querySelector('dialog');
      const tab = document.getElementById('tab-pgn');
      window.opens = 0;
      document.querySelector('.game-icons-container-component button').onclick = () => {
        window.opens++;
        setTimeout(() => modal.showModal(), 50);
      };
      tab.onclick = () => {
        tab.setAttribute('aria-selected','true');
        setTimeout(() => {
          const field = document.createElement('textarea');
          field.name = 'pgn';
          field.readOnly = true;
          field.value = ${JSON.stringify(headers)};
          modal.append(field);
        }, 70);
      };
      document.querySelector('.cc-modal-header-close').onclick = () => modal.close();
      document.getElementById('copy').onclick = () => { throw Error('Unexpected clipboard action'); };
    </script>`;
}

export async function reviewSetupTest(context, pieceHtml) {
  const game = new Chess(odds);
  const line = moves.map(san => game.move(san).lan);
  assert.equal(game.fen(), mate);
  const frc = '4rkr1/4p1p1/8/8/8/8/8/6KR w K - 0 1';
  const pgn = '[Event "Live Chess - Odds Chess"]\n[SetUp "1"]\n[FEN "' + odds + '"]\n' +
    '[Link "https://www.chess.com/game/live/361?move=0"]\n\n' + moves.join(' ');
  const cases = [
    { id:361, html:fixture(pieceHtml(game), moves, 'Posição personalizada', pgn), count:57, info:true,
      start:odds, moves:line, last:mate, san:'29. C1d2#', opens:1 },
    { id:362, html:fixture(pieceHtml(new Chess(frc.replace(' w K ', ' w - '))), ['O-O#'], 'Chess960', '', frc),
      count:1, start:frc.replace(' w K ', ' w H '), moves:['g1h1'], last:'4rkr1/4p1p1/8/8/8/8/8/5RK1 b - - 1 1', san:'1. O-O#', opens:0 },
  ];
  for (const sample of cases) {
    const page = await context.newPage();
    await page.route('**/*', route => route.fulfill({contentType:'text/html', body:sample.html}));
    await page.goto('https://www.chess.com/game/live/' + sample.id);
    if (sample.info) await page.evaluate(() => {
      const list = document.querySelector('.move-list');
      list.querySelector('.result-row').remove();
      const info = document.createElement('div');
      info.innerHTML = '<div class="game-info-tab-result">1-0</div><button role="tab">Lances</button>';
      info.querySelector('button').onclick = () => info.replaceWith(list);
      list.replaceWith(info);
    });
    const button = page.locator('#chessbestmove-review').getByText('Revisar grátis');
    await button.waitFor();
    if (sample.info) await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.opens), 0);
    const [review] = await Promise.all([context.waitForEvent('page'), button.click()]);
    assert.equal(await page.evaluate(() => window.opens), sample.opens);
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await review.locator('#status[data-phase=done]').waitFor({timeout:60000});
    const stored = await review.evaluate(async () => {
      const key = 'review:' + location.hash.slice(1);
      return (await chrome.storage.session.get(key))[key].game;
    });
    assert.equal(stored.startFen, sample.start);
    assert.deepEqual(stored.moves, sample.moves);
    assert.equal(await review.locator('#history button .badge').count(), sample.count);
    assert.equal(await review.locator('#history [data-category=book]').count(), 0);
    await review.click('#compare');
    assert.equal(await review.getAttribute('#board','aria-label'), sample.start);
    await review.click('#played');
    if (sample.count > 1) await review.click('#last');
    assert.equal(await review.getAttribute('#board','aria-label'), sample.last);
    assert.equal(await review.textContent('#selected'), sample.san);
    assert.equal(await review.textContent('#explanation'), 'Xeque-mate.');
    await review.screenshot({path:'artifacts/initial-setup-' + sample.count + '.png', fullPage:true, animations:'disabled'});
    await review.close();
    await page.close();
    console.log('Single-click review', sample.count, sample.san);
  }
}
