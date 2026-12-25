import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from 'chess.js';
import { rankMoves } from '../src/rank.js';
import { inspectMove } from '../src/tactics.js';

// Scores below isolate ranking decisions, independently of the engine version.
const start = new Chess().fen();
const line = (move, score, ...pv) => ({ move, score, pv: [move, ...pv], depth: 8 });
const greekGift = 'r1bq1rk1/ppp1bppp/2n1pn2/3pP3/3P4/3B1N2/PPP2PPP/RNBQ1RK1 w - - 0 1';
const fork = '2r3k1/8/8/3N4/8/8/8/6K1 w - - 0 1';
const scholar = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3';

test('default uses the online root and the best distinct legal local root', () => {
  const lines = [
    line('e2e4', 26, 'e7e5'),
    line('d2d4', 25),
    line('e7e5', 900),
    line('a2a4', NaN),
    { ...line('d2d4', 70), depth: 5 },
  ];
  assert.deepEqual(rankMoves(start, lines, 'default', 'd2d4'), ['d2d4', 'e2e4']);
  assert.deepEqual(rankMoves(start, lines, 'default', 'e7e5'), ['e2e4', 'd2d4']);
  assert.deepEqual(rankMoves(start, lines.slice(0, 1), 'default', 'e2e4'), ['e2e4']);
});

test('a late API result cannot displace a deeper comparison, forced mate or clear refutation', () => {
  const deep = [line('e2e4', 26), line('d2d4', 25)].map(item => ({ ...item, depth: 14 }));
  assert.deepEqual(rankMoves(start, deep, 'default', 'd2d4'), ['e2e4', 'd2d4']);
  assert.deepEqual(rankMoves(start, deep, 'default', 'g1f3'), ['e2e4', 'd2d4']);
  assert.deepEqual(rankMoves(start, [line('e2e4', 10), line('f2f3', -200)], 'default', 'f2f3'), ['e2e4', 'f2f3']);
  const win = '7k/8/6K1/8/8/8/8/4Q3 w - - 0 1';
  const mate = [line('e1e5', 99998), line('e1e8', 99999)];
  assert.deepEqual(rankMoves(win, mate, 'default', 'e1e5'), ['e1e8', 'e1e5']);
  assert.equal(rankMoves(win, [line('e1e5', 99998)], 'default', 'e1e8')[0], 'e1e8');
});

test('online-only analysis never calls the best move the worst one', () => {
  for (const style of ['default', 'sacrifice', 'tricky']) {
    assert.deepEqual(rankMoves(start, [], style, 'g1f3'), ['g1f3']);
  }
  assert.deepEqual(rankMoves(start, [], 'noob', 'g1f3'), []);
});

test('noob minimizes the score from Black’s perspective, including losing mates', () => {
  const fen = new Chess().move('e4').after;
  const scores = { e7e5: 5, g7g5: -180, f7f6: -99998 };
  const lines = new Chess(fen).moves({ verbose: true }).map(({ lan }) => line(lan, scores[lan] ?? 0));
  assert.deepEqual(rankMoves(fen, lines, 'noob', 'e7e5'), ['f7f6', 'g7g5']);
});

test('noob waits for all legal choices including underpromotions at one depth', () => {
  const fen = '7k/P7/8/8/8/8/8/4K3 w - - 0 1';
  const moves = new Chess(fen).moves({ verbose: true }).map(move => move.lan);
  const complete = moves.map(uci => line(uci, uci === 'a7a8b' ? -200 : uci === 'a7a8n' ? -20 : 10));
  const missing = complete.filter(item => item.move !== 'a7a8b');
  const wrongDepth = { ...line('a7a8b', 300), depth: 9 };
  assert.deepEqual(rankMoves(fen, [...missing, wrongDepth, line('h7h6', -500)], 'noob'), []);
  assert.deepEqual(rankMoves(fen, [...complete, wrongDepth], 'noob'), ['a7a8b', 'a7a8n']);
  const tied = moves.map((uci, i) => ({ ...line(uci, 0), index: i + 1 }));
  assert.deepEqual(rankMoves(fen, tied, 'noob'), moves.slice(-2).reverse());
});

test('sacrifice favors Bxh7+ within a limited cost in expected points', () => {
  const quiet = line('c2c3', 50);
  const gift = line('d3h7', -40, 'g8h7');
  assert.deepEqual(rankMoves(greekGift, [quiet, gift], 'sacrifice', 'c2c3'), ['d3h7', 'c2c3']);
  assert.deepEqual(rankMoves(greekGift, [quiet, { ...gift, score: -200 }], 'sacrifice'), ['c2c3', 'd3h7']);
});

test('the top sacrifice outranks preparation, which outranks a speculative offer', () => {
  const quiet = line('f1e1', 50);
  const setup = line('c2c3', 10, 'a7a6', 'd3h7');
  const gift = line('d3h7', 55, 'g8h7');
  assert.deepEqual(rankMoves(greekGift, [quiet, setup, gift], 'sacrifice'), ['d3h7', 'c2c3']);
  assert.deepEqual(rankMoves(greekGift, [quiet, setup, { ...gift, score: 49 }], 'sacrifice'), ['c2c3', 'd3h7']);
  // Even on an exact tie, only Stockfish's first line gets first priority.
  assert.equal(rankMoves(greekGift, [{ ...gift, index: 2 }, setup, { ...quiet, score: 55, index: 1 }], 'sacrifice')[0], 'c2c3');
  assert.deepEqual(rankMoves(greekGift, [quiet, setup], 'sacrifice'), ['c2c3', 'f1e1']);
  // Black blocks the diagonal. A stale continuation is no longer legal.
  const changed = line('c2c3', 10, 'f6e4', 'd3h7');
  assert.deepEqual(rankMoves(greekGift, [quiet, changed], 'sacrifice'), ['f1e1', 'c2c3']);
  assert.deepEqual(rankMoves(greekGift, [line('c2c3', 350), line('d3h7', 340)], 'sacrifice'), ['c2c3', 'd3h7']);
});

test('sacrifice avoids spending a clear advantage on a shaky piece offer', () => {
  assert.equal(rankMoves(greekGift, [line('f1e1', 180), line('d3h7', 90)], 'sacrifice')[0], 'f1e1');
});

test('sacrifice spots the exposed queen in Légal’s trap even though the knight moves', () => {
  const game = new Chess();
  for (const san of ['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'g6']) game.move(san);
  const fen = game.fen();
  const move = game.move('Nxe5');
  assert.equal(inspectMove(move).offer, 470); // Queen less pawn and possible bishop recapture.
  const lines = [line('h2h3', 80), line('f3e5', 72, 'g4d1', 'c4f7')];
  assert.deepEqual(rankMoves(fen, lines, 'sacrifice'), ['f3e5', 'h2h3']);
});

test('a pinned defender or equal exchange does not count as an offer', () => {
  const pin = '4k3/4r2p/8/8/8/3B4/8/4R1K1 w - - 0 1';
  const swap = '4k3/8/6p1/5b2/8/3B4/8/6K1 w - - 0 1';
  for (const [fen, move] of [[pin, 'd3h7'], [swap, 'd3f5']]) {
    assert.deepEqual(rankMoves(fen, [line('g1h1', 1), line(move, 0)], 'sacrifice'), ['g1h1', move]);
  }
});

test('tricky spots forks for both sides but rejects routine checks and out-of-band scores', () => {
  const lines = [line('g1h1', 50), line('d5e7', -10)];
  assert.deepEqual(rankMoves(fork, lines, 'tricky'), ['d5e7', 'g1h1']);
  assert.deepEqual(rankMoves(fork, lines, 'default'), ['g1h1', 'd5e7']);
  const black = '6k1/8/8/8/3n4/8/8/2R3K1 b - - 0 1';
  assert.deepEqual(rankMoves(black, [line('g8h8', 50), line('d4e2', -10)], 'tricky'), ['d4e2', 'g8h8']);
  for (const alt of [line('d5f6', 20), line('d5e7', 49), line('d5e7', -60)]) {
    assert.equal(rankMoves(fork, [lines[0], alt], 'tricky')[0], 'g1h1');
  }
});

test('tricky uses expected points and requires a legal, new fork', () => {
  // The same centipawn gap can be an Excellent move in a decided game.
  assert.equal(rankMoves(fork, [line('g1h1', 900), line('d5e7', 810)], 'tricky')[0], 'g1h1');
  assert.equal(rankMoves(fork, [line('g1h1', 180), line('d5e7', 90)], 'tricky')[0], 'g1h1');
  const pin = new Chess('4r2k/8/5q2/2r5/8/6N1/8/4K3 w - - 0 1');
  assert.equal(inspectMove(pin.move('Ne4')).fork, false);
});

test('tricky distinguishes accepting en passant from declining the pawn', () => {
  const fen = 'k7/8/8/5b2/3p4/8/4P3/6K1 w - - 0 1';
  const quiet = line('g1h1', 50);
  assert.equal(rankMoves(fen, [quiet, line('e2e4', 10, 'd4e3')], 'tricky')[0], quiet.move);
  assert.equal(rankMoves(fen, [quiet, line('e2e4', 10, 'f5e4')], 'tricky')[0], quiet.move);
  assert.equal(rankMoves(fen, [quiet, line('e2e4', 10, 'a8a7')], 'tricky')[0], 'e2e4');
  // Without the bishop the pawn no longer creates a threat.
  assert.equal(rankMoves(fen.replace('5b2', '8'), [quiet, line('e2e4', 10, 'a8a7')], 'tricky')[0], quiet.move);
});

test('a verified mate threat is only tricky when the best move lacks that threat', () => {
  const threat = line('d1h5', -40, 'g7g6');
  assert.equal(inspectMove(new Chess(scholar).move('Qh5')).mate, true);
  assert.equal(rankMoves(scholar, [line('g1f3', 50), threat], 'tricky')[0], 'd1h5');
  assert.equal(rankMoves(scholar, [line('d1f3', 50), threat], 'tricky')[0], 'd1f3');
  const noBishop = scholar.replace('2B1P3', '4P3');
  assert.equal(inspectMove(new Chess(noBishop).move('Qh5')).mate, false);
  assert.equal(rankMoves(noBishop, [line('g1f3', 50), threat], 'tricky')[0], 'g1f3');
});

test('tricky rejects retreats and recaptures, even if they also produce a fork', () => {
  const retreat = '7K/8/8/3N4/8/8/2r3k1/8 w - - 0 1';
  assert.equal(rankMoves(retreat, [line('h8g8', 30), line('d5e3', 0)], 'tricky')[0], 'h8g8');
  const capture = '2r3k1/4n3/8/3N4/8/8/8/6K1 w - - 0 14';
  const lines = [line('g1h1', 30), line('d5e7', 0)];
  assert.equal(rankMoves(capture, lines, 'tricky', null, 'h8g8')[0], 'd5e7');
  assert.equal(rankMoves(capture, lines, 'tricky', null, 'g6e7')[0], 'g1h1');
});

test('tricky reevaluates bait when the main line declines the Evans Gambit', () => {
  const fen = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
  const quiet = line('d2d3', 40);
  assert.deepEqual(rankMoves(fen, [quiet, line('b2b4', 0, 'c5b4')], 'tricky'), ['d2d3', 'b2b4']);
  assert.deepEqual(rankMoves(fen, [quiet, line('b2b4', 0, 'c5b6')], 'tricky'), ['b2b4', 'd2d3']);
});

test('styles preserve a forced mate and reject stale, invalid or finished positions', () => {
  const fen = '7k/8/6K1/8/8/8/8/4Q3 w - - 0 1';
  const lines = [line('e1e5', 900), line('e1e8', 99999)];
  const mate = new Chess(fen).move('Qe8#').after;
  for (const style of ['sacrifice', 'tricky']) {
    assert.deepEqual(rankMoves(fen, lines, style), ['e1e8', 'e1e5']);
    assert.deepEqual(rankMoves(start, lines, style), []);
    assert.deepEqual(rankMoves('invalid', lines, style), []);
    assert.deepEqual(rankMoves(mate, lines, style), []);
  }
});
