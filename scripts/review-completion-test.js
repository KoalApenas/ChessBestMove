import { strict as assert } from 'node:assert';
import { Chess } from 'chess.js';

const promotionGame = {
  result: '0-1', ratings: { w: 602, b: 633 }, black: true,
  plies: 96, focus: 92, label: '46… c1=D+',
  line: 'e4 d5 e5 e6 d4 Nc6 Nf3 f6 c3 fxe5 Nxe5 Nxe5 dxe5 Bc5 Be3 Bxe3 fxe3 Qh4+ g3 Qe4 Qh5+ g6 ' +
    'Qh3 Qxh1 Qg2 Qxg2 Bxg2 Nh6 h3 O-O Nd2 Nf5 Ke2 Nxg3+ Kd3 Nf5 Rf1 Bd7 e4 Bb5+ c4 Ng3 Rxf8+ Rxf8 ' +
    'cxb5 dxe4+ Nxe4 Nxe4 Bxe4 Rd8+ Kc3 g5 a4 h5 Bf3 Rd5 Bxd5 exd5 Kd4 Kg7 Kxd5 Kg6 Ke4 c5 e6 Kf6 ' +
    'Kd5 Ke7 b3 g4 hxg4 hxg4 Ke4 Kxe6 Kf4 Kd5 Kxg4 Kd4 Kf3 Kc3 Ke3 Kxb3 Kd3 c4+ Kd4 c3 Kd3 c2 Kd2 Kb2 ' +
    'a5 c1=Q+ Kd3 Qc3+ Ke4 Qxa5',
};

const archives = [
  {
    // The review used to stop at 52/69, just before 27.Qg3.
    path: '/game/live/201', result: '1-0', ratings: { w: 641, b: 636 },
    plies: 69, focus: 53, label: '27. Dg3',
    line: 'e4 e6 d4 d5 Nc3 Bb4 Bd2 Nc6 Nf3 dxe4 Nxe4 Bxd2+ Nexd2 Nf6 Bd3 O-O O-O Re8 Ne4 Nxe4 ' +
      'Bxe4 f5 Bxc6 bxc6 Ne5 Qd5 Re1 Bb7 c4 Qd6 Nf3 c5 dxc5 Qxc5 b3 Rad8 Qc2 Be4 Qc3 Rd3 Qe5 Qc6 ' +
      'Nd4 Rxd4 Qxd4 Bxg2 Qxa7 Bh3 f3 Qxf3 Qf2 Qg4+ Qg3 Qxg3+ hxg3 e5 a4 e4 a5 c5 a6 Ra8 a7 g5 b4 g4 b5 Kg7 b6',
  },
  // The same promotion can be rendered as an icon or as Portuguese text.
  { ...promotionGame, path: '/game/live/202?move=0', initial: true },
  { ...promotionGame, path: '/game/live/204', mixed: true },
  {
    // International rook icons, en passant and TWO Portuguese promotions.
    path: '/game/live/205?move=0', result: '0-1', ratings: { w: 605, b: 641 }, black: true,
    plies: 100, focus: 78, label: '39… b1=D', initial: true, mixed: true,
    line: 'e4 d5 exd5 Qxd5 d3 Qd8 Nc3 Nf6 d4 Nc6 Bc4 Nxd4 Nf3 Nxf3+ gxf3 e5 Qxd8+ Kxd8 Bg5 Be7 ' +
      'O-O-O+ Ke8 Bb5+ c6 Ba4 Bf5 Rhe1 Bd6 Rxd6 Rd8 Rxd8+ Kxd8 Rxe5 Re8 Rxe8+ Kxe8 h4 Bc8 Ne4 Nxe4 ' +
      'fxe4 a5 f4 b5 Bb3 a4 Bxf7+ Kxf7 f5 g6 fxg6+ hxg6 e5 Bf5 c3 Be6 a3 Bd5 Kc2 Ke6 Bf4 Kf5 Bh2 Bc4 ' +
      'Kd2 Kg4 Ke3 Kxh4 Kf4 Be6 Bg3+ Kh5 b4 axb3 Ke3 b2 Kd4 b1=Q c4 Qd1+ Kc5 bxc4 Kxc6 Kg4 Bf2 Qd5+ ' +
      'Kc7 c3 a4 c2 Be3 Qxe5+ Kd8 Qxe3 Ke7 c1=Q Kf6 Qf1+ Kxg6 Qf7#',
  },
];

function fixture(archive, pieces, moves) {
  const seat = color => '<span class="cc-user-username-component">Jogador ' + (color === 'w' ? 'A' : 'B') + '</span>' +
    '<span class="cc-user-rating-white">(' + archive.ratings[color] + ')</span>' +
    '<div class="clock-component clock-' + (color === 'w' ? 'white' : 'black') + '">10:00</div>';
  const list = moves.map(({ san }) => {
    const notation = archive.mixed ? san.replace('=Q', '=D') : san;
    const content = notation.replace(/[KQRBN]/g, '<span data-figurine="$&"></span>');
    return '<span class="main-line-ply"><span class="node-highlight-content">' + content + '</span></span>';
  }).join(' ');
  return '<!doctype html><div id="board-layout-player-top">' + seat(archive.black ? 'w' : 'b') + '</div>' +
    '<div id="board-layout-chessboard"><wc-chess-board id="board-single" style="display:block;width:480px;height:480px">' +
    pieces + '</wc-chess-board></div><div id="board-layout-player-bottom">' + seat(archive.black ? 'b' : 'w') + '</div>' +
    '<div id="board-layout-sidebar"><button role="tab" aria-selected="true">Lances</button>' +
    '<wc-simple-move-list>' + list + '<div class="result-row">' + archive.result + '</div></wc-simple-move-list></div>';
}

// A visible but malformed move list must not request that same tab forever.
// Fixing it after the timeout must not unexpectedly open a new review.
async function checkUnreadableList(context, pieceHtml) {
  const page = await context.newPage();
  const html = fixture(archives[1], pieceHtml(new Chess()), [{san:'e4'}, {san:'e8'}]);
  await page.route('**/*', route => route.fulfill({ contentType:'text/html', body:html }));
  await page.goto('https://www.chess.com/game/live/203?move=0');
  const prompt = page.locator('#chessbestmove-review');
  const start = prompt.getByText('Revisar grátis');
  const count = context.pages().length;
  await start.click();
  await prompt.getByText('Falha ao ler lances · Tentar de novo').waitFor();
  assert.equal(context.pages().length, count);
  await page.locator('.main-line-ply').last().evaluate(node => { node.textContent = 'd5'; });
  await start.waitFor();
  assert.equal(context.pages().length, count);
  const [retry] = await Promise.all([context.waitForEvent('page'), start.click()]);
  await retry.locator('#status[data-phase=done]').waitFor();
  assert.equal(await retry.textContent('#status'), 'Revisão concluída · 2/2');
  const popup = await context.newPage();
  await popup.goto(new URL('popup.html', retry.url()).href);
  const [log] = await Promise.all([context.waitForEvent('page'), popup.click('#diagnostics')]);
  await log.waitForURL('**/diagnostics.html');
  const failure = log.locator('#entries li[data-stage=read][data-reason=invalid-move]');
  await failure.filter({hasText:'Meio-lance 2'}).waitFor();
  await log.click('#clear');
  await log.locator('#empty').waitFor();
  assert.equal(await log.locator('#entries li').count(), 0);
  await retry.reload();
  await retry.locator('#status[data-phase=done]').waitFor();
  await log.locator('#entries li[data-stage=analysis][data-reason=ok]').filter({hasText:'Total 2'}).waitFor();
  await log.close();
  await popup.close();
  await retry.close();
  await page.close();
}

export async function reviewCompletionTest(context, pieceHtml) {
  for (const archive of archives) {
    const game = new Chess();
    const moves = archive.line.split(' ').map(san => game.move(san));
    assert.equal(moves.length, archive.plies);
    const page = await context.newPage();
    const body = fixture(archive, pieceHtml(archive.initial ? new Chess() : game), moves);
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body }));
    await page.goto('https://www.chess.com' + archive.path);
    const button = page.locator('#chessbestmove-review').getByText('Revisar grátis');
    await button.waitFor();
    const previous = context.pages().length;
    const [review] = await Promise.all([context.waitForEvent('page'), button.click()]);
    await review.waitForURL('**/review.html#*');
    const stored = await review.evaluate(async () => {
      const key = 'review:' + location.hash.slice(1);
      return (await chrome.storage.session.get(key))[key].game;
    });
    assert.deepEqual(stored.moves, moves.map(move => move.lan));
    assert.deepEqual(stored.ratings, archive.ratings);
    await review.locator('#status:is([data-phase=done], [data-phase=failed])').waitFor({ timeout: 90000 });
    assert.equal(await review.textContent('#status'), 'Revisão concluída · ' + archive.plies + '/' + archive.plies);
    assert.equal(context.pages().length, previous + 1);
    assert.equal(await review.locator('#history button .badge').count(), archive.plies);
    const total = await review.locator('#counts button').evaluateAll(cells =>
      cells.reduce((sum, cell) => sum + Number(cell.textContent), 0));
    assert.equal(total, archive.plies);
    await review.click('#history-tab');
    await review.click('#history [data-index="' + (archive.focus - 1) + '"]');
    await review.click('#played');
    assert.equal(await review.textContent('#selected'), archive.label);
    assert.equal(await review.getAttribute('#board', 'aria-label'), moves[archive.focus - 1].after);
    const focused = moves[archive.focus - 1];
    if (focused.promotion) {
      assert.equal(await review.getAttribute('#board [data-square=' + focused.to + ']', 'data-piece'), 'bq');
    }
    const suffix = archive.mixed ? '-mista' : '';
    await review.screenshot({ path: 'artifacts/revisao-' + archive.plies + suffix + '.png', fullPage: true, animations: 'disabled' });
    if (archive.mixed) {
      const log = await context.newPage();
      await log.goto(new URL('diagnostics.html', review.url()).href);
      await log.locator('#entries li:first-child[data-stage=analysis][data-reason=ok]')
        .filter({hasText:'Total ' + archive.plies}).waitFor();
      await log.locator('#entries li[data-stage=read][data-reason=ok]')
        .filter({hasText:'Notação mista · Total ' + archive.plies})
        .filter({hasText:'Promoções ' + (archive.plies === 100 ? 2 : 1)}).waitFor();
      await log.close();
    }
    await review.close();
    await page.close();
    console.log('Completed ' + archive.plies + ' plies from one review click, including ' + archive.label + suffix);
  }
  await checkUnreadableList(context, pieceHtml);
  console.log('Unreadable history, bounded wait and manual retry passed.');
}
