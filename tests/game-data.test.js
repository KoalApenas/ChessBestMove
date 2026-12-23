import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { gameRoute, canCoach, matchesGame, allowRequest } from '../src/access.js';
import { resolveBoardFen } from '../src/position.js';
import { defaults, setSettings } from '../src/settings.js';
import { reviewSeats, durationMs, captureTimes } from '../src/review-data.js';
import { completedGame, historyMoves, replayMoves, GameHistory } from '../src/game-data.js';
import { validateReview } from '../src/review-store.js';

test('human hints require explicit consent regardless of URL parameters, rating or player labels', () => {
  assert.equal(defaults.humanConfirmed, false);
  for (const old of ['friend', 'unrated']) assert.equal(old in defaults, false);
  for (const type of ['live', 'daily']) {
    const route = gameRoute('https://www.chess.com/pt-BR/game/' + type + '/123?unrated=true');
    for (const choice of [undefined, null, false, 'true', 1, 'bob-22']) {
      assert.equal(canCoach(route, choice), false);
    }
    for (const rated of [undefined, 'true', 'false', '', 'unknown']) {
      assert.ok(matchesGame(route, {dataset: { rated, gameId:'123' }}));
      assert.equal(canCoach(route, true), true);
    }
    assert.equal(matchesGame(route, {dataset:{gameId:'456'}}),false);
    assert.equal(canCoach(route, true, {...route, kind:'bot'}),false);
    assert.equal(canCoach(route, true, {...route, key:type + '/456'}),false);
  }
  assert.equal(canCoach(gameRoute('https://www.chess.com/play/computer'),false),true);
  for (const path of ['game/computer/123','game/live/0','live','play/online','analysis/game/live/123']) {
    assert.equal(canCoach(gameRoute('https://www.chess.com/' + path),true),false);
  }
});

test('the short live URL preserves the match identity and the human opt-in', () => {
  const base = 'https://www.chess.com';
  const long = gameRoute(base + '/game/live/812345678901');
  for (const path of ['/game/812345678901', '/pt-BR/game/812345678901/?flip=true', '/es/game/812345678901#board']) {
    const current = gameRoute(base + path);
    assert.deepEqual(current, long);
    assert.equal(canCoach(current, false), false);
    assert.equal(canCoach(current, true, long), true);
    assert.equal(canCoach(current, true, gameRoute(base + '/game/812345678902')), false);
    assert.equal(canCoach(current, true, gameRoute(base + '/game/daily/812345678901')), false);
  }
  for (const path of ['/game/0', '/game/01', '/game/?x=1', '/game//123',
    '/game/123/extra', '/analysis/game/123', '/game/123abc', '/game/123456789012345678901']) {
    assert.equal(gameRoute(base + path), null);
  }
  assert.equal(gameRoute('https://example.com/game/123'), null);
});

test('worker authorization binds confirmation to a matching game, sender and frame', t => {
  globalThis.chrome = { runtime:{ id:'cbm', getURL: page => 'chrome-extension://cbm/' + page } };
  t.after(() => { delete globalThis.chrome; });
  const sender = { id:'cbm', frameId:0, url:'https://www.chess.com/play/online',
    tab:{url:'https://www.chess.com/game/live/987'} };
  const target = gameRoute(sender.tab.url);
  assert.equal(allowRequest(sender, target, true),true);
  assert.equal(allowRequest(sender, target, false),false);
  assert.equal(allowRequest(sender, undefined, true),false);
  sender.tab.url = 'https://www.chess.com/game/987';
  assert.equal(allowRequest(sender, target, true),true);
  assert.equal(allowRequest(sender, target, false),false);
  for (const change of [{frameId:1}, {id:'other'}, {url:'https://example.com/'},
    {tab:{url:'https://www.chess.com/game/live/988'}}]) {
    assert.equal(allowRequest({...sender,...change}, target, true),false);
  }
});

test('switching all hints off atomically revokes human consent, other settings leave it alone', async t => {
  const saved = { enabled:true, humanConfirmed:true };
  globalThis.chrome = {storage:{local:{set: changes => Object.assign(saved, changes)}}};
  t.after(() => { delete globalThis.chrome; });
  await setSettings({color:'b', language:'en'});
  assert.equal(saved.humanConfirmed,true);
  await setSettings({enabled:false});
  assert.deepEqual(saved, {enabled:false, humanConfirmed:false, color:'b', language:'en'});
  await setSettings({enabled:true, unrated:true});
  assert.equal(saved.humanConfirmed,false);
  await setSettings({humanConfirmed:true, enabled:true});
  await setSettings({humanConfirmed:false});
  assert.equal(saved.enabled,true);
  assert.equal(saved.humanConfirmed,false);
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

test('recover abbreviated FEN only if the verified history agrees with all provided fields', () => {
  const {fen} = replayMoves(['e4','c5']);
  const placement = fen.split(' ')[0];
  const short = fen.split(' ').slice(0,4).join(' ');
  for (const raw of [null, placement, short, fen]) {
    assert.equal(resolveBoardFen(placement, raw, fen),fen);
  }
  assert.equal(resolveBoardFen(placement, fen, null),fen);
  for (const raw of [placement, short]) {
    assert.equal(resolveBoardFen(placement, raw, undefined),null);
    assert.equal(resolveBoardFen(placement, raw, DEFAULT_POSITION),null);
  }
  for (const raw of ['invalid', short.replace(' w ', ' b '), DEFAULT_POSITION, short + ' 1']) {
    assert.equal(resolveBoardFen(placement, raw, fen),null);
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

test('read figurines in SAN order for promotions, captures and regular back-rank moves', () => {
  function ply(textContent, icon, prefix) {
    const figure = icon ? {getAttribute: () => icon, previousSibling: prefix && {textContent:prefix}} : null;
    return {textContent, querySelector: selector => selector === '[data-figurine]' ? figure : null};
  }
  assert.deepEqual(historyMoves([
    ply('c1=+', 'Q', 'c1='), ply(' c1+ ', 'Q', ' c1 '), ply('c1+', 'Q'),
    ply('c1=Q+', 'Q', 'c1='), ply('c1=D+'), ply('Qxa5', 'Q'), ply('xa5', 'Q'),
    ply('bxa8=#', 'R', 'bxa8='), ply('h8', 'N', 'h8'), ply('a8', 'B'),
  ]), ['c1=Q+', 'c1=Q+', 'Qc1+', 'c1=Q+', 'c1=D+', 'Qxa5', 'Qxa5', 'bxa8=R#', 'h8=N', 'Ba8']);
  const prefix = 'a4 h5 a5 h4 a6 h3 axb7 hxg2'.split(' ').map(san => ply(san));
  for (const icon of ['Q', 'B', 'N', 'R']) {
    const line = historyMoves([...prefix, ply('bxa8=', icon, 'bxa8='), ply('gxh1', icon, 'gxh1')]);
    assert.deepEqual(completedGame(line, DEFAULT_POSITION.split(' ')[0]).moves.slice(-2),
      ['b7a8' + icon.toLowerCase(), 'g2h1' + icon.toLowerCase()]);
  }
});

test('Portuguese promotion text does not turn English rook icons into kings', () => {
  const opening = 'a4 h5 Ra3 Rh6 a5 h4 a6 h3 axb7 hxg2'.split(' ');
  for (const [pt, en] of [['D','Q'], ['T','R'], ['C','N']]) {
    const expected = replayMoves([...opening, 'bxa8=' + en, 'gxh1=' + en]);
    assert.ok(expected);
    const mixed = [...opening, 'bxa8=' + pt, 'gxh1=' + pt];
    const report = {};
    assert.deepEqual(completedGame(mixed, expected.fen.split(' ')[0], null, null, report), expected);
    assert.deepEqual(report, { count:12, promotions:2, localized:2, checks:0, reason:'ok', source:'mixed' });
    const localized = mixed.map(san => san.replace(/^R/, 'T'));
    assert.deepEqual(completedGame(localized, null), expected);
    const history = new GameHistory();
    history.capture(replayMoves(mixed.slice(0,-1)).fen.split(' ')[0], mixed.slice(0,-1));
    assert.deepEqual(history.capture(expected.fen.split(' ')[0], mixed), expected);
  }
});

test('diagnostics distinguish unreadable moves, an unrelated board and a missing list', () => {
  const line = ['a4','h5','Ra3','Rh6'];
  const invalid = {};
  assert.equal(completedGame([...line, 'e9'], null, null, null, invalid), null);
  assert.equal(invalid.reason, 'invalid-move');
  assert.equal(invalid.ply, 5);
  const mismatch = {};
  assert.equal(completedGame(line, replayMoves(['e4']).fen.split(' ')[0], null, null, mismatch), null);
  assert.equal(mismatch.reason, 'board-mismatch');
  assert.equal(mismatch.ply, undefined);
  const missing = {};
  assert.equal(completedGame([], null, null, null, missing), null);
  assert.equal(missing.reason, 'missing-list');
  const pt = {};
  assert.ok(completedGame(['e4', 'e5', 'Cf3'], null, null, null, pt));
  assert.equal(pt.reason, 'ok');
  assert.equal(pt.source, 'localized');
  assert.equal(pt.ply, undefined);
});

test('the displayed legal archive replaces an older line, even at equal or shorter length', () => {
  const old = replayMoves(['e4', 'e5', 'Nf3', 'Nc6']);
  old.times = [{ elapsedMs: 400 }, null, null, null];
  for (const moves of [['Cf3', 'e6', 'e4'], ['Cf3', 'e6', 'e4', 'd5']]) {
    const current = replayMoves(moves, true);
    for (const placement of [current.fen, DEFAULT_POSITION, replayMoves(['Nf3']).fen]) {
      assert.deepEqual(completedGame(moves, placement.split(' ')[0], old, old), current);
    }
    assert.equal(completedGame(moves, old.fen.split(' ')[0], old, old), null);
  }
  assert.equal(completedGame(['e4','e5','Nf3','Nc6'], null, old, null), old);
  assert.equal(completedGame([], null, null, old), old);
  assert.equal(completedGame(['e5'], null, null, old), null);
});

test('session ratings must be numeric, plausible and assigned to a color', () => {
  const game = replayMoves(['e4']);
  const { startFen, moves } = game;
  for (const invalid of [-100, 0, 5, 4001, 1600.5, '625', null, {}]) {
    assert.deepEqual(validateReview({ ...game, ratings:{w:625, b:invalid, other:1710} }),
      {startFen, moves, ratings:{w:625}});
  }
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
