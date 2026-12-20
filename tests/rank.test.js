import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from 'chess.js';
import { rankMoves } from '../src/rank.js';

// Scores below isolate ranking decisions, independently of the engine version.
const start = new Chess().fen();
const line = (move, score, ...pv) => ({ move, score, pv: [move, ...pv], depth: 8 });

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

test('online-only analysis never calls the best move the worst one', () => {
  for (const style of ['default', 'sacrifice', 'tricky']) {
    assert.deepEqual(rankMoves(start, [], style, 'g1f3'), ['g1f3']);
  }
  assert.deepEqual(rankMoves(start, [], 'noob', 'g1f3'), []);
});

test('noob minimizes the score from Black’s perspective, including losing mates', () => {
  const fen = new Chess().move('e4').after;
  const lines = [line('e7e5', 5), line('g7g5', -180), line('f7f6', -99998)];
  assert.deepEqual(rankMoves(fen, lines, 'noob', 'e7e5'), ['f7f6', 'g7g5']);
});

test('sacrifice favors Bxh7+ within a limited cost in centipawns', () => {
  const fen = 'r1bq1rk1/ppp1bppp/2n1pn2/3pP3/3P4/3B1N2/PPP2PPP/RNBQ1RK1 w - - 0 1';
  const quiet = line('c2c3', 50);
  const gift = line('d3h7', -40, 'g8h7');
  assert.deepEqual(rankMoves(fen, [quiet, gift], 'sacrifice', 'c2c3'), ['d3h7', 'c2c3']);
  assert.deepEqual(rankMoves(fen, [quiet, { ...gift, score: -200 }], 'sacrifice'), ['c2c3', 'd3h7']);
});

test('a pinned defender or equal exchange does not count as an offer', () => {
  const pin = '4k3/4r2p/8/8/8/3B4/8/4R1K1 w - - 0 1';
  const swap = '4k3/8/6p1/5b2/8/3B4/8/6K1 w - - 0 1';
  for (const [fen, move] of [[pin, 'd3h7'], [swap, 'd3f5']]) {
    assert.deepEqual(rankMoves(fen, [line('g1h1', 1), line(move, 0)], 'sacrifice'), ['g1h1', move]);
  }
});

test('tricky spots a knight fork on a king and rook', () => {
  const fen = '2r3k1/8/8/3N4/8/8/8/6K1 w - - 0 1';
  const lines = [line('g1h1', 50), line('d5e7', -10)];
  assert.deepEqual(rankMoves(fen, lines, 'tricky'), ['d5e7', 'g1h1']);
  assert.deepEqual(rankMoves(fen, lines, 'default'), ['g1h1', 'd5e7']);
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
