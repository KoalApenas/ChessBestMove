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
  const quiet = line('c2c3', 50);
  const gift = line('d3h7', -40, 'g8h7');
  assert.deepEqual(rankMoves(greekGift, [quiet, gift], 'sacrifice', 'c2c3'), ['d3h7', 'c2c3']);
  assert.deepEqual(rankMoves(greekGift, [quiet, { ...gift, score: -200 }], 'sacrifice'), ['c2c3', 'd3h7']);
});

test('a likely brilliant outranks a setup, but the setup outranks a quiet line', () => {
  const quiet = line('f1e1', 50);
  const setup = line('c2c3', 10, 'a7a6', 'd3h7');
  const gift = line('d3h7', 45, 'g8h7');
  assert.deepEqual(rankMoves(greekGift, [quiet, setup, gift], 'sacrifice'), ['d3h7', 'c2c3']);
  assert.deepEqual(rankMoves(greekGift, [quiet, setup], 'sacrifice'), ['c2c3', 'f1e1']);
  // Black blocks the diagonal. A stale continuation is no longer legal.
  const changed = line('c2c3', 10, 'f6e4', 'd3h7');
  assert.deepEqual(rankMoves(greekGift, [quiet, changed], 'sacrifice'), ['f1e1', 'c2c3']);
  assert.deepEqual(rankMoves(greekGift, [line('c2c3', 350), line('d3h7', 340)], 'sacrifice'), ['c2c3', 'd3h7']);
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
