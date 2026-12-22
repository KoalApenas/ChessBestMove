import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_POSITION } from 'chess.js';
import { readPlacement, resolveBoardFen } from '../src/position.js';
import { abortVisible, historyPlies, replayMoves, resultVisible } from '../src/game-data.js';

function piece(classes, state = 'active') {
  return {
    getAttribute: () => 'piece ' + classes,
    closest: selector => state === 'pooled' && selector.includes('.element-pool'),
    checkVisibility: options => state !== 'hidden' || !options.checkVisibilityCSS,
  };
}

test('piece pools, hidden duplicates and helpers do not corrupt the placement', () => {
  const pieces = [piece('wk square-51'), piece('bk square-58'), piece('wr square-11'),
    piece('br square-51', 'pooled'), piece('wp square-21', 'hidden'), piece('square-12-helper')];
  const board = {querySelectorAll: () => pieces};
  assert.equal(readPlacement(board), '4k3/8/8/8/8/8/8/R3K3');
  pieces.push(piece('wp square-11'));
  assert.equal(readPlacement(board), null);
});

test('light and shadow DOM representations are never combined', () => {
  const white = piece('wk square-51'), black = piece('bk square-58');
  const board = {querySelectorAll: () => [white], shadowRoot: {querySelectorAll: () => [black]}};
  assert.equal(readPlacement(board), null);
  board.shadowRoot.querySelectorAll = () => [white, black, piece('bq square-48')];
  assert.equal(readPlacement(board), '3qk3/8/8/8/8/8/8/4K3');
});

test('board data accepts horizontal whitespace and matching partial FEN only', () => {
  const {fen} = replayMoves(['e4','c5','Nf3','Nc6']);
  const [placement] = fen.split(' ');
  for (let n = 1; n <= 6; n++) {
    const raw = '  ' + fen.split(' ').slice(0, n).join(' \t ') + ' ';
    assert.equal(resolveBoardFen(placement, raw, fen), fen);
  }
  for (const raw of [placement + ' b', placement + ' w -', fen + '\n', fen + '\rquit', 'invalid']) {
    assert.equal(resolveBoardFen(placement, raw, fen), null);
  }
});

test('if piece nodes cannot be read, a complete legal FEN and the replay must agree', () => {
  const {fen} = replayMoves(['e4','c5']);
  assert.equal(resolveBoardFen(null, fen, fen), fen);
  for (const replay of [undefined, DEFAULT_POSITION, fen.replace(' w ', ' b ')]) {
    assert.equal(resolveBoardFen(null, fen, replay), null);
  }
  assert.equal(resolveBoardFen(null, fen.split(' ')[0], fen), null);
  assert.equal(resolveBoardFen(null, 'invalid', 'invalid'), null);
});

function list(moves, gameId, hidden = false) {
  const plies = moves.map(textContent => ({textContent, checkVisibility: () => !hidden}));
  return {
    closest: () => ({dataset:{gameId}}),
    querySelector: selector => selector.includes('.main-line-ply') && plies[0],
    querySelectorAll: () => plies,
    checkVisibility: () => !hidden,
    contains(node) { return node.list === this; },
  };
}

function sidebar(t, lists, results = []) {
  const scope = {querySelectorAll: () => lists, contains: node => lists.includes(node.list)};
  globalThis.document = {getElementById: () => scope, querySelectorAll: () => results};
  t.after(() => { delete globalThis.document; });
}

test('select the active sidebar list over stale, hidden and empty lists', t => {
  const lists = [list(['f3'], '123'), list(['h4'], '456', true), list([]), list(['e4','c5'])];
  sidebar(t, lists);
  assert.deepEqual(historyPlies('456').map(node => node.textContent), ['e4','c5']);
  lists.push(list(['d4'], '456'));
  assert.deepEqual(historyPlies('456').map(node => node.textContent), ['d4']);
});

test('only complete scores in the current game end live analysis', t => {
  const game = list(['e4'], '456');
  const row = {
    list: game, textContent: '1-0', closest: () => null, checkVisibility: () => true, matches: () => false,
  };
  sidebar(t, [game], [row]);
  for (const score of ['1-0', '0 – 1', 'Draw (½ - ½)', '1/2-1/2']) {
    row.textContent = score;
    assert.ok(resultVisible('456'));
  }
  for (const score of ['11-0', '20-10', '1-01', '1-1', '']) {
    row.textContent = score;
    assert.equal(resultVisible('456'), false);
  }
  row.textContent = '1-0';
  row.list = list(['d4']);
  assert.equal(resultVisible('456'), false);
  row.matches = selector => selector.includes('game-over-modal');
  row.closest = () => ({dataset:{gameId:'123'}});
  assert.equal(resultVisible('456'), false);
  row.closest = () => ({dataset:{gameId:'456'}});
  assert.ok(resultVisible('456'));
});

test('a visible abort label is distinct from a draw, an old modal or another game', t => {
  const label = { textContent:'Partida abortada', closest: () => null, checkVisibility: () => true };
  sidebar(t, [], [label]);
  assert.equal(abortVisible('7'), true);
  for (const title of ['Game Aborted', 'Jogo abortado', 'Aborted game', 'Partida\nabortada']) {
    label.textContent = title;
    assert.equal(abortVisible('7'), true);
  }
  for (const title of ['½ - ½', 'Empate (½ - ½)', 'Abort game', 'Game over']) {
    label.textContent = title;
    assert.equal(abortVisible('7'), false);
  }
  label.textContent = 'Partida abortada';
  label.closest = () => ({dataset:{gameId:'8'}});
  assert.equal(abortVisible('7'), false);
  label.checkVisibility = () => false;
  assert.equal(abortVisible('8'), false);
});
