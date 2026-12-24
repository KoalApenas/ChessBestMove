import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { is960, normalizeStart, reviewChess } from '../src/review-chess.js';

test('ordinary and odds games keep standard castling, while Chess960 names the eligible rook files', () => {
  const odds = 'r1bqkb1r/pppppppp/8/8/8/8/PPPPPPPP/NNNNKNNN w kq - 0 1';
  for (const start of [DEFAULT_POSITION, odds]) {
    assert.equal(normalizeStart(start), start);
    assert.ok(reviewChess(start) instanceof Chess);
    assert.equal(is960(start), false);
  }
  assert.equal(reviewChess(odds).move('Ndc3').lan, 'd1c3');
  assert.equal(normalizeStart(DEFAULT_POSITION, true), DEFAULT_POSITION.replace('KQkq', 'HAha'));
  const xfen = 'bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w KQkq - 0 1';
  const canonical = xfen.replace('KQkq', 'HFhf');
  assert.equal(normalizeStart(xfen), canonical);
  assert.equal(normalizeStart(xfen.replace('KQkq', 'FHfh')), canonical);
  assert.equal(normalizeStart(canonical), canonical);
  assert.equal(is960(canonical), true);
  const game = reviewChess(canonical);
  assert.equal(game.move('f4').after, game.fen());
  assert.equal(game.move('f5').after, game.fen());
  assert.equal(game.move('Rf3').after.split(' ')[2], 'Hhf');
  assert.equal(game.move('Rf6').after.split(' ')[2], 'Hh');
  game.move('a3');
  assert.equal(game.move('0-0').lan, 'g8h8');
});

test('all 960 legal starting ranks normalize to the correct rook files and round-trip', () => {
  function* ranks(remaining, prefix = '') {
    if (!remaining) yield prefix;
    for (const piece of new Set(remaining)) yield* ranks(remaining.replace(piece, ''), prefix + piece);
  }
  let count = 0;
  for (const rank of ranks('RNBQKBNR')) {
    // Bishops on opposite colors, with the king between the two rooks.
    if (!/R.*K.*R/.test(rank) || (rank.lastIndexOf('B') - rank.indexOf('B')) % 2 === 0) continue;
    const files = 'ABCDEFGH';
    const white = files[rank.lastIndexOf('R')] + files[rank.indexOf('R')];
    const xfen = rank.toLowerCase() + '/pppppppp/8/8/8/8/PPPPPPPP/' + rank + ' w KQkq - 0 1';
    const canonical = xfen.replace('KQkq', white + white.toLowerCase());
    const orthodox = white === 'HA' && rank[4] === 'K';
    assert.equal(normalizeStart(xfen), orthodox ? xfen : canonical);
    assert.equal(normalizeStart(xfen, true), canonical);
    assert.equal(normalizeStart(canonical), canonical);
    assert.equal(reviewChess(canonical).fen(), canonical);
    count++;
  }
  assert.equal(count, 960);
});

test('invalid rights, extra material, impossible check, imaginary ep and trailing commands are rejected', () => {
  const start = '4k3/8/8/8/8/8/8/2K2R1R w H - 0 1';
  for (const rights of ['KQ', 'A', 'HH', 'KH', 'Q', 'HF', 'Fh', 'C', 'KQkq']) {
    assert.equal(normalizeStart(start.replace(' H ', ' ' + rights + ' ')), null, rights);
  }
  assert.equal(normalizeStart(start.replace(' H ', ' F ')), start.replace(' H ', ' F '));
  for (const bad of [
    start + '\nquit', start + ' extra', start.replace(' - ', ' d6 '),
    start.replace('4k3', '5k2'), start.replace('2K2R1R', '2K2R1P'),
    start.replace('8/8/8', 'PPPPPPPP/PPPPPPPP/8'), start.replace('2K2R1R', '2K2RKR'),
    start.replace('8/2K2R1R', '2K5/5R1R'),
  ]) assert.equal(normalizeStart(bad), null, bad);
});

// Strip the nonparticipants from each possible king/rook pair. The king
// must start between the original rooks, including on files b and g.
test('all Chess960 castling geometries work from either side, including swaps and stationary pieces', () => {
  for (const rank of [1, 8]) for (let k = 1; k <= 6; k++) for (let r = 0; r < 8; r++) {
    if (k === r) continue;
    const files = 'abcdefgh';
    const back = Array(8).fill('.');
    back[k] = 'K';
    back[r] = 'R';
    const row = back.join('').replace(/\.+/g, empty => empty.length);
    const right = files[r];
    const fen = rank === 1
      ? '4k3/pppppppp/8/8/8/8/8/' + row + ' w ' + right.toUpperCase() + ' - 0 1'
      : row.toLowerCase() + '/8/8/8/8/8/PPPPPPPP/4K3 b ' + right + ' - 0 1';
    assert.equal(normalizeStart(fen), fen);
    const game = reviewChess(fen);
    const from = files[k] + rank, to = right + rank;
    const san = r < k ? 'O-O-O' : 'O-O';
    const expected = game.moves({ verbose:true, square:from }).find(m => m.san === san);
    assert.equal(expected?.lan, from + to, fen);
    for (const input of [san, from + to, { from, to }]) {
      const move = game.move(input);
      assert.equal(move.after, expected.after);
      assert.equal(move.captured, undefined);
      assert.equal(move.to, (r < k ? 'c' : 'g') + rank);
      assert.equal(move.rookFrom, to);
      assert.equal(move.rookTo, (r < k ? 'd' : 'f') + rank);
      assert.equal(game.get(move.to).type, 'k');
      assert.equal(game.get(move.rookTo).type, 'r');
      assert.equal(is960(game.fen()), false);
      assert.equal(game.undo().lan, from + to);
      assert.equal(game.fen(), fen);
    }
  }
});

test('moving a king one square is distinct from castling, and moving or losing a rook revokes its rights', () => {
  const game = reviewChess('3k4/8/8/8/8/8/8/5K1R w H - 0 1');
  assert.equal(game.move('f1g1').san, 'Kg1');
  assert.equal(game.get('h1').type, 'r');
  game.undo();
  assert.equal(game.move('f1h1').san, 'O-O');
  assert.equal(game.get('f1').type, 'r');
  const rooks = reviewChess('1rk4r/8/8/8/8/8/8/1RK4R w HBhb - 0 1');
  assert.equal(rooks.move('Rxb8+').after.split(' ')[2], 'Hh');
  assert.ok(rooks.isCheck());
  assert.deepEqual(rooks.attackers('c8', 'w'), ['b8']);
});

test('a pin on a castling rook, an attacked transit square or a blocked path prevents castling', () => {
  for (const fen of [
    '4k3/8/8/8/8/8/8/rRK5 w B - 0 1',
    '3rk3/8/8/8/8/8/8/2K4R w H - 0 1',
    '4k3/8/8/8/8/8/8/2KN3R w H - 0 1',
  ]) {
    const game = reviewChess(fen);
    assert.ok(!game.moves().some(m => m.startsWith('O-O')));
    assert.throws(() => game.move(fen.includes(' B ') ? 'c1b1' : 'c1h1'));
    assert.equal(game.fen(), fen);
  }
});

test('en passant, underpromotions, scratch turns, threefold repetition and undo survive file rights', () => {
  const root = '2k4r/8/8/3pP3/8/8/8/2K4R w Hh d6 0 9';
  const ep = reviewChess(normalizeStart(root));
  const capture = ep.move('exd6');
  assert.ok(capture.isEnPassant());
  assert.equal(capture.captured, 'p');
  assert.equal(ep.get('d5'), undefined);
  assert.equal(ep.board()[2][3].type, 'p');
  ep.undo();
  assert.equal(ep.fen(), root);
  assert.ok(ep.setTurn('b'));
  assert.equal(ep.fen().split(' ')[3], '-');
  const pawn = reviewChess('2k5/P7/8/8/8/8/8/2K4R w H - 0 1');
  assert.equal(pawn.moves({square:'a7'}).length, 4);
  assert.equal(pawn.move('a7a8n').promotion, 'n');
  const repeat = reviewChess(DEFAULT_POSITION.replace('KQkq', 'HAha'));
  for (const move of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']) repeat.move(move);
  assert.ok(repeat.isThreefoldRepetition());
  assert.ok(repeat.isGameOver());
  repeat.undo();
  assert.ok(!repeat.isGameOver());
});
