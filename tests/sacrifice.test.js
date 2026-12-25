import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from 'chess.js';
import { reviewChess } from '../src/review-chess.js';
import { exchange, pieceSacrifice } from '../src/sacrifice.js';

const offer = (fen, san) => pieceSacrifice(new Chess(fen).move(san));

test('a threatened queen can offer itself on a new square to force smothered mate', () => {
  const game = new Chess('1q3r1k/6pp/7N/1p6/2Q5/8/8/2K5 w - - 0 1');
  assert.equal(game.isAttacked('c4', 'b'), true);
  const result = pieceSacrifice(game.move('Qg8+'));
  assert.equal(result.square, 'g8');
  assert.deepEqual(game.moves(), [result.capture]);
  game.move(result.capture);
  game.move(result.counter);
  assert.equal(game.isCheckmate(), true);
});

test('a new deflection can be declined, while moving between two attacks alone is insufficient', () => {
  const fen = 'rnbq1rk1/p1p2pbp/4pnp1/6B1/Pp1P3P/2N2N2/1PP2PP1/R2QKB1R w KQ - 0 10';
  assert.deepEqual(offer(fen, 'Ne4'), { square:'e4', capture:'Nxe4', net:320, counter:'Bxd8' });
  assert.equal(offer('4k3/8/5n2/8/1p6/2N5/8/6K1 w - - 0 1', 'Ne4'), null);
});

test('renewing a rook offer can force stalemate if it is accepted', () => {
  const game = new Chess('4k3/3R4/8/8/8/8/5q2/7K w - - 0 1');
  const result = pieceSacrifice(game.move('Rd8+'));
  assert.equal(result.stalemate, true);
  game.move(result.capture);
  assert.equal(game.isStalemate(), true);
});

test('checking the king cannot turn an unrelated hanging piece into a new sacrifice', () => {
  assert.equal(offer('4r1k1/8/8/8/r7/8/8/N3K3 w - - 0 1', 'Kd2'), null);
  assert.equal(offer('4r1k1/8/8/8/8/3B4/8/4K3 w - - 0 1', 'Be4').square, 'e4');
  // Covering the check with a piece the opponent can take with mate is unsound.
  assert.equal(offer('7k/8/8/8/8/8/4BPPP/r5K1 w - - 0 1', 'Bd1'), null);
});

test('exchange sacrifices and a minor piece for two pawns count at their net cost', () => {
  assert.equal(offer('4k3/8/6p1/5b2/8/5R2/8/6K1 w - - 0 1', 'Rxf5').net, 170);
  assert.equal(offer('4k3/8/6p1/5p2/6P1/4N3/8/6K1 w - - 0 1', 'Nxf5').net, 120);
  assert.equal(offer('4k3/8/6p1/5b2/8/3B4/8/6K1 w - - 0 1', 'Bxf5'), null);
  assert.equal(offer('4k3/8/8/6p1/8/5P2/8/6K1 w - - 0 1', 'f4'), null);
  const promo = offer('7k/8/8/8/8/8/p7/2R3K1 w - - 0 1', 'Rb1');
  assert.equal(promo.capture, 'axb1=Q+');
  assert.equal(promo.net, 500);
});

test('the fifth recapture can balance what looked like a rook sacrifice', () => {
  const game = new Chess('7k/3r4/3r4/3r4/2R5/3R4/3R4/3R3K w - - 0 1');
  assert.equal(pieceSacrifice(game.move('Rcd4')), null);
  game.move('Rxd4');
  const fen = game.fen();
  assert.equal(exchange(game, 'd4', 4), 0);
  assert.equal(exchange(game, 'd4'), 500);
  assert.equal(game.fen(), fen);
  assert.equal(offer('7k/3r4/3r4/3r4/2R5/3R4/3R4/7K w - - 0 1', 'Rcd4').net, 500);
});

test('Chess960 compares the castling rook with its real starting square', () => {
  const castle = rank => reviewChess(rank + '/8/8/8/8/6n1/8/6KR w H - 0 1').move('O-O');
  assert.equal(pieceSacrifice(castle('k4r1r'), reviewChess), null);
  assert.equal(pieceSacrifice(castle('k4r2'), reviewChess).square, 'f1');
});
