import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { lookupOpening } from '../src/opening-book.js';

function play(sequence) {
  const game = new Chess();
  return sequence.split(' ').map(san => game.move(san));
}

test('French Two Knights is recognized in both move orders up to the book exit', () => {
  const first = play('e4 e6 Nf3 d5 Nc3 dxe4').map(lookupOpening);
  const transposed = play('Nf3 e6 e4 d5 Nc3 dxe4').map(lookupOpening);
  assert.deepEqual(first[0], { eco: 'B00', name: "King's Pawn Game" });
  assert.equal(transposed[0].eco, 'A04');
  assert.equal(transposed[1].eco, 'A04');
  assert.deepEqual(transposed.slice(2), first.slice(2));
  assert.deepEqual(first[2], { eco: 'C00', name: 'French Defense: Knight Variation' });
  assert.deepEqual(first[3], first[2]);
  assert.deepEqual(first[4], { eco: 'C00', name: 'French Defense: Two Knights Variation' });
  assert.equal(first[5], null);
});

test('book membership requires both positions with the correct castling rights and turn', () => {
  const castle = play('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O').at(-1);
  assert.equal(lookupOpening(castle).eco, 'C78');
  assert.equal(lookupOpening({ ...castle, before: castle.before.replace('KQkq', 'Kkq') }), null);
  assert.equal(lookupOpening({ ...castle, after: castle.after.replace(' b ', ' w ') }), null);
});

test('legal en passant changes the book key', () => {
  const line = play('e4 d5 exd5 e5 dxe6');
  const capture = line.at(-1);
  assert.ok(capture.isEnPassant());
  assert.equal(lookupOpening(capture).eco, 'B01');
  assert.equal(lookupOpening({ ...capture, before: capture.before.replace(' e6 ', ' - ') }), null);
});

test('a novel reply and a later return to the initial board are not book', () => {
  assert.equal(lookupOpening(play('d4 a5').at(-1)), null);
  assert.equal(lookupOpening(play('Nf3 Nf6 Ng1 Ng8 e4').at(-1)), null);
});
