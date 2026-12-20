import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { gameRoute, canCoach, parseRating } from '../src/access.js';
import { normalizeFriend } from '../src/settings.js';
import { replayMoves, GameHistory } from '../src/game-data.js';
import { validateReview } from '../src/review-store.js';

test('strict friend identity and explicit game-specific unrated evidence', () => {
  const live = gameRoute('https://www.chess.com/pt-BR/game/live/123?unrated=true');
  const proof = {kind: 'friend', key: 'live/123', opponent: 'bob-22', rated: false};
  assert.equal(canCoach(live, proof, ' @Bob-22 '), true);
  for (const friend of ['', 'other', 'bob-22x', 'bob', 'bób-22']) {
    assert.equal(canCoach(live, proof, friend), false);
  }
  assert.equal(normalizeFriend(' @User_23 '), 'user_23');
  for (const input of [null, 32, '../bob', '@@bob', 'bob+jane', 'two names']) assert.equal(normalizeFriend(input), '');
  for (const patch of [{rated:true}, {rated:undefined}, {rated:'false'}, {key:'live/124'}, {kind:'bot'}]) {
    assert.equal(canCoach(live,{...proof,...patch},'bob-22'), false);
  }
  for (const path of ['game/live/456', 'game/daily/123','game/computer/123','game/live/0','live','play/online','analysis/game/live/123']) {
    assert.equal(canCoach(gameRoute('https://www.chess.com/' + path),proof,'bob-22'),false);
  }
  assert.equal(canCoach(gameRoute('https://www.chess.com/game/daily/123'),{...proof,key:'daily/123'},'bob-22'),true);
});

test('recognizes exact status in English and Portuguese but never guesses from unrelated text', () => {
  for (const text of ['Variant: Standard (Unrated)', 'Variante: Padrão (Sem rating)', 'Padrão (Não classificada)']) {
    assert.equal(parseRating(text),false);
  }
  for (const text of ['Variant: Standard (Rated)','Variante: Padrão (Com rating)','Standard (pending)']) {
    assert.equal(parseRating(text),true);
  }
  for (const text of ['unrated', 'hey! Standard (Unrated)', 'Standard', 'Variant: Chess960 (Unrated)', '']) {
    assert.equal(parseRating(text),null);
  }
});

test('postgame records replay localized moves, reject garbage and distinguish two games', () => {
  const data = replayMoves(['f3', 'e5', 'g4', 'Qh4#']);
  assert.deepEqual(data.moves, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  assert.equal(data.terminal,true);
  assert.deepEqual(replayMoves(['f3','e5','g4','Dh4#'],true), data);
  assert.equal(replayMoves(['e5']),null);
  assert.deepEqual(validateReview(data), {startFen:DEFAULT_POSITION,moves:data.moves});
  assert.equal(validateReview({...data,moves:['e2e5']}), null);
  assert.equal(validateReview({...data,moves:[]}), null);
  assert.equal(validateReview({...data,moves:['e2e4q']}), null);
});

test('track legal changes without Moves tab and resynchronize once it returns', () => {
  const history = new GameHistory();
  const board = new Chess();
  const capture = (moves = []) => history.capture(board.fen().split(' ')[0],moves);
  assert.equal(capture().moves.length,0);
  board.move('e4');
  assert.deepEqual(capture().moves,['e2e4']);
  board.move('c5');
  board.move('Nf3');
  assert.equal(capture(),null);
  assert.deepEqual(capture(['e4','c5','Cf3']).moves,['e2e4','c7c5','g1f3']);
  board.undo();
  assert.deepEqual(capture(board.history()).moves,['e2e4','c7c5']);
});

test('do not offer a post-game review just because a draw can be claimed', () => {
  const repeat = ['Nf3','Nf6','Ng1','Ng8'];
  assert.equal(replayMoves([...repeat,...repeat]).terminal, false);
});
