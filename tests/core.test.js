import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { isBotPage } from '../src/access.js';
import { validGame, placementFromClasses, recoverFen } from '../src/position.js';
import { onlineBest, parseLine, collectLines } from '../src/uci.js';
import { center } from '../src/arrows.js';

test('only HTTPS computer play paths, with optional locale and bot name', () => {
  for (const path of ['/play/computer', '/play/computer/', '/pt-BR/play/computer/Noam-Bot',
    '/es/play/computer?x=1', '/play/computer/3200']) {
    assert.equal(isBotPage('https://www.chess.com' + path), true, path);
  }
  for (const path of ['/game/live/42?unrated=true', '/play/online', '/game/daily/1',
    '/analysis', '/play/computerish', '/play/computer/../online', '/play/computer/a/b',
    '/play/computer%2Fbot', '/puzzles', '/pt-BR/game/live/42#play/computer']) {
    assert.equal(isBotPage('https://www.chess.com' + path), false, path);
  }
  for (const host of ['https://www.chess.com.example.org', 'http://www.chess.com',
    'https://www.chess.com:444', 'https://www.chess.com@other.org']) {
    assert.equal(isBotPage(host + '/play/computer'), false);
  }
  assert.equal(isBotPage('bad url'), false);
});

test('guard FEN syntax, non-moving king, castling rights and en passant', () => {
  assert.equal(validGame(DEFAULT_POSITION).fen(), DEFAULT_POSITION);
  for (const fen of [DEFAULT_POSITION + '\nquit', DEFAULT_POSITION + '\n', '4k3/8/8/8/8/8/8/4K3 w K - 0 1',
    '4k3/8/8/4K3/8/8/8/8 w - c6 0 4', '4k3/8/8/8/8/8/8/4R1K1 w - - 0 1',
    '4k3/8/8/8/8/8/8/4K3 w - - 7x 1', null, '']) {
    assert.equal(validGame(fen), null, fen);
  }
});

test('read real piece class format, reject overlapping squares', () => {
  const pieces = ['piece br square-88', 'piece bk square-58', 'piece wk square-51'];
  assert.equal(placementFromClasses(pieces), '4k2r/8/8/8/8/8/8/4K3');
  assert.equal(placementFromClasses([...pieces, 'piece wq square-88']), null);
  assert.equal(placementFromClasses(pieces.slice(1, 2)), null);
});

test('recover only matching positions including en passant, castling and promotion', () => {
  for (const moves of [
    ['e4', 'a6', 'e5', 'd5', 'exd6'],
    ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'O-O'],
    ['a4', 'h5', 'a5', 'h4', 'a6', 'h3', 'axb7', 'hxg2', 'bxa8=Q'],
  ]) {
    const chess = new Chess();
    const history = [];
    for (const move of moves) {
      const prev = chess.fen();
      chess.move(move);
      history.push(move);
      const placement = chess.fen().split(' ')[0];
      assert.equal(recoverFen(placement, prev), chess.fen());
      assert.equal(recoverFen(placement, null, history), chess.fen());
      assert.equal(recoverFen(placement, null, ['a3']), null);
    }
  }
});

test('same placement can have different castling rights after replay', () => {
  const game = new Chess();
  game.move('h4');
  game.move('a6');
  const previous = game.fen();
  for (const move of ['Rh3', 'Nf6', 'Rh1', 'Ng8']) game.move(move);
  assert.equal(recoverFen(previous.split(' ')[0], previous, game.history()), game.fen());
});

test('never treat the ponder reply or an invalid move as the alternative', () => {
  const legal = new Set(['e2e4', 'g1f3']);
  const data = { success: true, bestmove: 'bestmove e2e4 ponder e7e5', continuation: 'e2e4 e7e5' };
  assert.equal(onlineBest(data, legal), 'e2e4');
  assert.equal(onlineBest({ ...data, bestmove: 'bestmove e7e5' }, legal), null);
  assert.equal(onlineBest({ ...data, success: false }, legal), null);
  assert.equal(onlineBest({ ...data, bestmove: 'bestmove a7a8q' }, new Set(['a7a8q'])), 'a7a8q');
});

test('collect only complete rankings within one depth', () => {
  const line = (depth, index, score, pv) =>
    'info depth ' + depth + ' seldepth 6 multipv ' + index + ' score ' + score + ' nodes 66 pv ' + pv;
  const batches = [];
  const consume = collectLines(2, lines => batches.push(lines));
  consume(line(5, 1, 'cp 20', 'e2e4 e7e5'));
  consume(line(6, 1, 'mate 3', 'd2d4'));
  consume(line(6, 2, 'cp 40 lowerbound', 'g1f3'));
  assert.equal(batches.length, 0);
  consume(line(6, 2, 'mate -2', 'g1f3'));
  assert.deepEqual(batches[0].map(({ move, score }) => [move, score]), [['d2d4', 99997], ['g1f3', -99998]]);
  assert.equal(parseLine('bestmove e2e4 ponder e7e5'), null);
});

test('arrows follow board orientation independently of playing color', () => {
  assert.deepEqual(center('a1', false), [50, 750]);
  assert.deepEqual(center('a1', true), [750, 50]);
  assert.deepEqual(center('e4', true), [350, 350]);
});
