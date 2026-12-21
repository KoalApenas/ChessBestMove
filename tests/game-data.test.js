import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { gameRoute, canCoach, parseRating } from '../src/access.js';
import { defaults } from '../src/settings.js';
import { reviewSeats, durationMs, captureTimes } from '../src/review-data.js';
import { replayMoves, GameHistory, opponentProof } from '../src/game-data.js';
import { validateReview } from '../src/review-store.js';

test('only explicit opt-in and game-specific unrated evidence allow human training', () => {
  const live = gameRoute('https://www.chess.com/pt-BR/game/live/123?unrated=true');
  const proof = {kind: 'unrated', key: 'live/123', opponent: 'bob-22', rated: false};
  assert.equal(defaults.unrated, false);
  assert.equal('friend' in defaults, false);
  assert.equal(canCoach(live, proof, true), true);
  for (const setting of [undefined, null, false, 'true', 1, 'bob-22']) {
    assert.equal(canCoach(live, proof, setting), false);
  }
  for (const patch of [{rated:true}, {rated:undefined}, {rated:'false'}, {key:'live/124'}, {kind:'bot'}, {kind:'friend'}]) {
    assert.equal(canCoach(live,{...proof,...patch},true), false);
  }
  for (const path of ['game/live/456', 'game/daily/123','game/computer/123','game/live/0','live','play/online','analysis/game/live/123']) {
    assert.equal(canCoach(gameRoute('https://www.chess.com/' + path),proof,true),false);
  }
  assert.equal(canCoach(gameRoute('https://www.chess.com/game/daily/123'),{...proof,key:'daily/123'},true),true);
});

test('a conflicting board rating blocks even a computer URL', () => {
  const bot = gameRoute('https://www.chess.com/play/computer');
  for (const rated of ['true', '', '1', 'unknown']) {
    assert.equal(opponentProof(bot, {dataset:{rated}}, null, {}, {}),null);
  }
  assert.equal(opponentProof(bot, {dataset:{}}, null, {}, {}).kind,'bot');
});

test('identify players from clocks and keep the viewer through a manual flip', () => {
  const white = { name: 'AliceA', color: 'w' }, black = { name: 'BetoB', color: 'b' };
  const initial = reviewSeats(white, black, false);
  assert.deepEqual(initial.players, { w: 'AliceA', b: 'BetoB' });
  assert.equal(initial.viewer, 'b');
  assert.deepEqual(reviewSeats(black, white, false, initial), initial);
  assert.equal(reviewSeats({...black, self:true}, white, false).viewer, 'b');
  assert.equal(reviewSeats({name:'A'}, {name:'B'}, true).viewer, 'b');
  assert.equal(reviewSeats({}, {}, false).viewer, 'w');
});

test('timestamps support fractions, chess clocks, long daily games and missing data', () => {
  for (const [label, ms] of [['0.1s', 100], ['2,5 s',2500], ['0s',0], ['01:31.2',91200],
    ['1:00:07',3607000], ['1d 2h 3min 4s',93784000], ['2m',120000]]) {
    assert.equal(durationMs(label),ms);
  }
  for (const value of ['', '1.', null, '00:60', '2:90:00', '5 seconds?', '-1s','Nf3']) {
    assert.equal(durationMs(value),null);
  }
});

test('only validated display metadata enters session storage, with exact ply alignment', () => {
  const game = replayMoves(['e4', 'c5', 'Nf3']);
  const seats = reviewSeats({name:'Bob'}, {name:'Alice'}, true);
  const plies = ['0.1s', undefined, '1.2s'].map(elapsed => ({
    closest: () => null, classList:{ contains: () => false }, dataset: {elapsed}, querySelector: () => null,
  }));
  const details = { ...seats, times:captureTimes(game, plies) };
  assert.deepEqual(captureTimes(game, []), details.times);
  assert.deepEqual(validateReview({...game, ...details}), {
    startFen: DEFAULT_POSITION, moves:game.moves, players:{w:'Bob', b:'Alice'}, viewer:'b',
    times:[{elapsedMs:100},null,{elapsedMs:1200}],
  });
  const minimal = {startFen:DEFAULT_POSITION, moves:game.moves};
  assert.deepEqual(validateReview({...game,viewer:'bad', players:{w:'<script>', b:2}, times:[{}]}),minimal);
  assert.deepEqual(validateReview({...game,times:[{clockMs:0,extra:'a'}, {elapsedMs:-4}, {elapsedMs:'2'}]}),
    {...minimal,times:[{clockMs:0},null,null]});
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
  history.record.times = [{elapsedMs:500}];
  board.move('c5');
  assert.deepEqual(capture().times, [{elapsedMs:500}, null]);
  board.move('Nf3');
  board.move('d6');
  assert.equal(capture(),null);
  board.undo();
  assert.deepEqual(capture(['e4','c5','Cf3']).moves,['e2e4','c7c5','g1f3']);
  board.undo();
  assert.deepEqual(capture(board.history()).moves,['e2e4','c7c5']);
});

test('do not offer a post-game review just because a draw can be claimed', () => {
  const repeat = ['Nf3','Nf6','Ng1','Ng8'];
  assert.equal(replayMoves([...repeat,...repeat]).terminal, false);
});
