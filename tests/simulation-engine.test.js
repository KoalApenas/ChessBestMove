import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { analyzeGame, ReviewEngineError } from '../src/review-engine.js';
import { analyzeVariation } from '../src/simulation-engine.js';
import { validateReview } from '../src/review-store.js';

function useWorker(t, Worker) {
  const original = globalThis.Worker;
  globalThis.Worker = Worker;
  t.after(() => {
    if (original) globalThis.Worker = original;
    else delete globalThis.Worker;
  });
}

function scripted(t, searches) {
  const log = { roots: [], closed: 0 };
  useWorker(t, class {
    postMessage(command) {
      if (command.startsWith('position ')) log.roots.push(command);
      if (!command.startsWith('go ')) return;
      const lines = searches.shift();
      assert.ok(lines, 'unexpected search');
      queueMicrotask(() => {
        for (const depth of [7, 12]) {
          lines.forEach(([cp, pv], index) => {
            const score = depth === 7 ? cp - 10 : cp;
            this.onmessage?.({ data: 'info depth ' + depth + ' multipv ' + (index + 1) +
              ' score cp ' + score + ' nodes 42 pv ' + pv });
          });
        }
        this.onmessage?.({ data: 'bestmove ' + lines[0]?.[1].split(' ')[0] });
      });
    }
    terminate() { log.closed++; }
  });
  return log;
}

test('live updates prioritize the reply, then grade the last ply with the archived review rules', async t => {
  const root = [[50, 'e2e4 e7e5'], [35, 'd2d4']];
  const first = [[-40, 'e7e5 g1f3'], [-45, 'c7c5']];
  const second = [[45, 'g1f3'], [25, 'b1c3']];
  const log = scripted(t, [first, root, second, root, first, second]);
  const updates = [];
  const state = await analyzeVariation({ moves: ['e2e4'] }, state => updates.push(state));
  assert.equal(updates.at(-1), state);
  assert.ok(updates.some(u => !u.final && u.reply === 'e7e5' && !u.step && u.score === 50));
  assert.ok(updates.some(u => !u.final && u.step?.category));
  assert.equal(state.final, true);
  assert.equal(state.score, 40);
  assert.equal(state.replySan, 'e5');
  assert.equal(state.depth, 12);
  assert.deepEqual(state.pv, ['e7e5', 'g1f3']);
  assert.equal(state.step.category, 'book');
  state.pv.length = 0; // A view formatting its copy cannot mutate cached lines.
  const moves = ['e2e4', 'c7c5'];
  const branch = await analyzeVariation({ moves });
  assert.equal(branch.score, 45);
  assert.equal(branch.step.best, 'e7e5');
  assert.equal(branch.reply, 'g1f3');
  assert.equal(branch.step.replySan, 'Nf3');
  assert.equal(branch.step.scoreAfter, branch.score);
  assert.deepEqual(branch.step.pv, ['e7e5', 'g1f3']);
  const initial = await analyzeVariation({ moves: [] });
  assert.equal(initial.step, null);
  assert.equal(initial.score, 50);
  assert.equal(initial.reply, 'e2e4');
  assert.deepEqual(await analyzeVariation({ moves }), branch);
  const prefix = 'position fen ' + DEFAULT_POSITION;
  assert.deepEqual(log.roots, [prefix + ' moves e2e4', prefix, prefix + ' moves e2e4 c7c5']);
  assert.equal(log.closed, 2);
  const archived = [];
  await analyzeGame({ moves }, step => archived.push(step));
  assert.deepEqual([state.step, branch.step], archived);
});

test('threefold repetition and a last legal move reaching 50 moves are draws without reply arrows', async t => {
  const log = scripted(t, [[[10, 'f6g8'], [5, 'd7d5']], [[0, 'h8h7']]]);
  const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  const moves = [...cycle, ...cycle];
  const repetition = await analyzeVariation({ moves });
  const draw = await analyzeVariation({ startFen: '7k/5K2/8/8/8/8/8/R7 b - - 99 1', moves: ['h8h7'] });
  for (const state of [repetition, draw]) {
    assert.ok(state.terminal && !state.mate);
    assert.equal(state.score, 0);
    assert.equal(state.reply, null);
    assert.equal(state.replySan, null);
    assert.equal(state.step.reply, null);
    assert.deepEqual(state.pv, []);
  }
  assert.notEqual(repetition.step.category, 'book');
  assert.equal(log.roots.length, 2);
  assert.equal(log.roots[0], 'position fen ' + DEFAULT_POSITION + ' moves ' + moves.slice(0, -1).join(' '));
});

test('invalid or past-mate sequences cannot reach Stockfish, and empty terminal boards need no worker', async t => {
  const log = scripted(t, []);
  const mate = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
  for (const moves of [['e2e4q'], ['e2e4', 'e2e3'], ['g1f3\nquit'], [...mate, 'h2h3']]) {
    await assert.rejects(analyzeVariation({ moves }, assert.fail), /Lance inválido/);
  }
  await assert.rejects(analyzeVariation({ startFen: DEFAULT_POSITION + '\nquit', moves: [] }), /Partida inválida/);
  const game = new Chess();
  for (const move of mate) game.move(move);
  const done = await analyzeVariation({ startFen: game.fen(), moves: [] });
  assert.equal(done.mate, true);
  assert.equal(done.score, -100000);
  assert.equal(done.reply, null);
  assert.equal(done.step, null);
  assert.equal(log.closed, 0);
});

test('an incomplete engine response never fabricates a score or stays in the cache', async t => {
  const log = scripted(t, [[], [[15, 'a7a6'], [0, 'd7d6']]]);
  await assert.rejects(analyzeVariation({ moves: ['a2a4'] }, assert.fail), ReviewEngineError);
  await assert.rejects(analyzeVariation({ moves: ['a2a4'] }, () => { throw Error('view closed'); }), /view closed/);
  assert.equal(log.roots.length, 2);
  assert.equal(log.closed, 2);
});

test('the bundled engine finds a forced reply and then grades checkmate with no further arrow', async t => {
  const log = stockfish(t);
  const moves = ['f2f3', 'e7e5', 'g2g4'];
  const wrong = await analyzeVariation({ moves });
  assert.equal(wrong.score, -99999);
  assert.equal(wrong.step.category, 'blunder');
  assert.equal(wrong.reply, 'd8h4');
  assert.equal(wrong.replySan, 'Qh4#');
  const mate = await analyzeVariation({ moves: [...moves, wrong.reply] });
  assert.ok(mate.final && mate.mate && mate.terminal);
  assert.equal(mate.score, -100000);
  assert.equal(mate.step.category, 'best');
  assert.equal(mate.step.bestSan, 'Qh4#');
  assert.equal(mate.reply, null);
  assert.equal(log.closed, 1);
});

test('Stockfish and Explore both find mate by castling with a stationary Chess960 king', async t => {
  stockfish(t);
  const startFen = '4rkr1/4p1p1/8/8/8/8/8/6KR w H - 0 1';
  const position = await analyzeVariation({ startFen, moves: [] });
  assert.equal(position.reply, 'g1h1');
  assert.equal(position.replySan, 'O-O#');
  assert.equal(position.score, 99999);
  const record = validateReview({ startFen, moves:[position.reply] });
  assert.deepEqual(record, { startFen, moves:['g1h1'] });
  const final = await analyzeVariation(record);
  const steps = [];
  await analyzeGame(record, step => steps.push(step));
  assert.ok(final.mate && final.terminal);
  assert.deepEqual(steps, [final.step]);
  assert.equal(final.step.after, '4rkr1/4p1p1/8/8/8/8/8/5RK1 b - - 1 1');
  assert.equal(final.step.bestSan, 'O-O#');
  assert.equal(final.step.category, 'best');
});

test('the complete Chess960 root remains active after both castling rights expire', async t => {
  stockfish(t);
  const record = validateReview({
    startFen:'1rk4r/pppppppp/8/8/8/8/PPPPPPPP/1RK4R w KQkq - 0 1',
    moves:['c1b1','c8h8'],
  });
  assert.equal(record.startFen, '1rk4r/pppppppp/8/8/8/8/PPPPPPPP/1RK4R w HBhb - 0 1');
  const archived = [];
  await analyzeGame(record, step => archived.push(step));
  assert.deepEqual(archived.map(step => step.san), ['O-O-O', 'O-O']);
  const after = '1r3rk1/pppppppp/8/8/8/8/PPPPPPPP/2KR3R w - - 2 2';
  const branch = await analyzeVariation(record);
  assert.equal(archived[1].after, after);
  assert.equal(branch.step.after, after);
  for (const reply of [archived[1].reply, branch.reply]) {
    assert.equal(new Chess(after).move(reply).lan, reply);
  }
});

test('aborting a real preview terminates work and cannot serve a shallow cached result', async t => {
  const log = stockfish(t);
  const controller = new AbortController();
  const moves = ['d2d4', 'g8f6', 'c2c4', 'e7e6'];
  const updates = [];
  await assert.rejects(analyzeVariation({ moves }, state => {
    updates.push(state);
    controller.abort();
  }, controller.signal), { name: 'AbortError' });
  await assert.rejects(analyzeVariation({ moves }, assert.fail, controller.signal), { name: 'AbortError' });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].final, false);
  assert.equal(log.closed, 1);
  const final = await analyzeVariation({ moves });
  assert.ok(final.final && final.depth > updates[0].depth);
  assert.equal(final.step.scoreAfter, final.score);
  const board = new Chess();
  for (const uci of [...moves, ...final.pv]) assert.equal(board.move(uci).lan, uci);
  assert.equal(log.searches, 3);
  assert.equal(log.closed, 2);
});

function stockfish(t) {
  const log = { searches: 0, closed: 0 };
  useWorker(t, class {
    constructor(file) {
      assert.equal(file, 'stockfish-18-lite-single.js');
      this.engine = spawn(process.execPath, ['node_modules/stockfish/bin/' + file]);
      this.engine.on('error', error => this.onerror?.(error));
      createInterface({ input: this.engine.stdout }).on('line', data => this.onmessage?.({ data }));
    }
    postMessage(command) {
      if (command.startsWith('go ')) log.searches++;
      this.engine.stdin.write(command + '\n');
    }
    terminate() {
      log.closed++;
      this.engine.kill();
    }
  });
  return log;
}
