import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_POSITION } from 'chess.js';
import { gameRoute } from '../src/access.js';
import { completedGame, replayMoves } from '../src/game-data.js';
import { pgnStart } from '../src/review-setup.js';
import { validateReview } from '../src/review-store.js';

const route = gameRoute('https://www.chess.com/game/361');
const odds = 'r1bqkb1r/pppppppp/8/8/8/8/PPPPPPPP/NNNNKNNN w kq - 0 1';
const headers = '[Event "Live Chess - Odds Chess"]\n[SetUp "1"]\n[FEN "' + odds + '"]\n' +
  '[Link "https://www.chess.com/pt-BR/game/live/361?move=0"]';

test('the PGN root is scoped to this game and headers, even when the board is on another ply', () => {
  assert.equal(pgnStart(headers + '\n\n1. Ndc3 c6', route), odds);
  assert.equal(pgnStart(headers.replaceAll('\n', '\r\n'), route), odds);
  for (const bad of [
    headers.replace('361', '362'), headers.replace('live/', 'daily/'), headers.replace('www.chess.com', 'example.org'),
    headers.replace('SetUp "1"', 'SetUp "0"'), headers.replace(odds, odds + '\nquit'),
    headers + '\n[FEN "' + odds + '"]', headers + '\n[Link "unclosed]', headers + '\n[Variant "Crazyhouse"]',
    headers.replace(odds, '8/8/8/8/8/8/8/8 w - - 0 1'), '1. Ndc3 c6\n' + headers,
    '[Event "Odds Chess"]\n\n1. Ndc3 c6\n' + headers, headers + ' '.repeat(512000), null,
  ]) assert.equal(pgnStart(bad, route), null);
});

test('a Chess960 tag preserves castling conventions even on an orthodox starting rank', () => {
  const pgn = '[Variant "Chess960"]\n[FEN "' + DEFAULT_POSITION + '"]';
  assert.equal(pgnStart(pgn, route), DEFAULT_POSITION.replace('KQkq', 'HAha'));
  const start = pgnStart('[Event "Fischer Random"]\n[FEN "4rkr1/4p1p1/8/8/8/8/8/6KR w K - 0 1"]', route);
  const game = replayMoves(['O-O#'], false, null, {}, start);
  assert.deepEqual(game.moves, ['g1h1']);
  assert.ok(game.terminal);
  assert.equal(validateReview(game).startFen, start);
});

test('seven knights are replayed from the genuine root with English or Portuguese notation', () => {
  const diagnostic = {};
  const english = ['Ndc3', 'c6', 'f4', 'd5', 'Nab3'];
  assert.equal(replayMoves(english, false, null, diagnostic), null);
  assert.equal(diagnostic.ply, 1);
  const game = replayMoves(english, false, odds.split(' ')[0], {}, odds);
  assert.deepEqual(game.moves, ['d1c3', 'c7c6', 'f2f4', 'd7d5', 'a1b3']);
  const pt = english.map(san => san.replace('N', 'C'));
  assert.deepEqual(completedGame(pt, game.fen.split(' ')[0], null, null, diagnostic, odds), game);
  assert.equal(diagnostic.source, 'localized');
  assert.equal(completedGame(english, DEFAULT_POSITION.split(' ')[0], null, null, diagnostic, odds), null);
  assert.equal(diagnostic.reason, 'board-mismatch');
  assert.equal(completedGame(english, null, null, game, diagnostic, null), null);
  assert.equal(diagnostic.reason, 'invalid-setup');
});

test('custom setups keep the side to move, en passant and move counters', () => {
  const fen = '4k3/8/8/8/3pP3/8/8/4K3 b - e3 0 36';
  const record = replayMoves(['dxe3'], false, null, {}, fen);
  assert.deepEqual(record.moves, ['d4e3']);
  assert.equal(record.fen, '4k3/8/8/8/8/4p3/8/4K3 w - - 0 37');
  assert.equal(validateReview(record).startFen, fen);
});

test('identical moves from different setups do not share timestamps or cached games', () => {
  const original = replayMoves(['e4']);
  original.times = [{elapsedMs:100}];
  const current = completedGame(['e4'], null, original, original, {}, odds);
  assert.equal(current.startFen, odds);
  assert.equal(current.times, undefined);
  assert.equal(completedGame([], null, original, original, {}, odds), null);
  assert.equal(completedGame([], null, original, current, {}, odds), current);
});
