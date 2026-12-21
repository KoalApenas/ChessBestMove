import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { analyzeGame } from '../src/review-engine.js';

function useWorker(t, Worker) {
  const original = globalThis.Worker;
  globalThis.Worker = Worker;
  t.after(() => {
    if (original) globalThis.Worker = original;
    else delete globalThis.Worker;
  });
}

// Reproduce specific UCI scores to test category boundaries deterministically.
function scriptedWorker(t, responses) {
  const log = { commands: [], terminated: 0 };
  useWorker(t, class {
    postMessage(command) {
      log.commands.push(command);
      if (!command.startsWith('go ')) return;
      const lines = responses.shift();
      if (lines === null) return;
      assert.ok(lines, 'unexpected extra search');
      queueMicrotask(() => {
        lines.forEach(([score, pv], i) => {
          const value = typeof score === 'number' ? 'cp ' + score : score;
          this.onmessage?.({ data: 'info depth 8 multipv ' + (i + 1) + ' score ' + value + ' nodes 55 pv ' + pv });
        });
        this.onmessage?.({ data: 'bestmove ' + lines[0]?.[1].split(' ')[0] });
      });
    }
    terminate() { log.terminated++; }
  });
  return log;
}

test('reuses each root and reports White scores, mover loss and legal SAN for both colors', async t => {
  const worker = scriptedWorker(t, [
    [[50, 'e2e4 e7e5'], [25, 'd2d4']],
    [[-25, 'd7d5'], [-90, 'f7f5']],
    [[90, 'c2c4'], [75, 'g1f3']],
  ]);
  const steps = [];
  await analyzeGame({ moves: ['d2d4', 'f7f5'] }, step => steps.push(step));
  assert.equal(worker.terminated, 1);
  assert.equal(worker.commands.filter(cmd => cmd.startsWith('go ')).length, 3);
  assert.equal(worker.commands.at(-2), 'position fen ' + DEFAULT_POSITION + ' moves d2d4 f7f5');
  const [first, second] = steps;
  assert.equal(first.before, DEFAULT_POSITION);
  assert.equal(first.after, second.before);
  assert.deepEqual(first.pv, ['e2e4', 'e7e5']);
  assert.deepEqual(steps.map(s => [s.index, s.move, s.san, s.best, s.bestSan, s.scoreBefore, s.scoreAfter, s.loss, s.category]), [
    [0, 'd2d4', 'd4', 'e2e4', 'e4', 50, 25, 25, 'good'],
    [1, 'f7f5', 'f5', 'd7d5', 'd5', 25, 90, 65, 'inaccuracy'],
  ]);
});

test('distinguishes ten categories using tactical motifs, alternative lines and loss', async t => {
  const cases = [
    ['best', 'e2e4', 'e2e4', 50, 30, -40],
    ['excellent', 'e2e4', 'e2e4', 50, -150, 50],
    ['great', 'd2d4', 'e2e4', 50, 40, 40],
    ['good', 'd2d4', 'e2e4', 50, 20, 20],
    ['inaccuracy', 'd2d4', 'e2e4', 50, -15, -15],
    ['mistake', 'd2d4', 'e2e4', 50, -90, -90],
    ['blunder', 'd2d4', 'e2e4', 50, -300, -300],
    ['miss', 'd2d4', 'e2e4', 200, 0, 0],
    ['brilliant', 'd3h7', 'd3h7', 100, 0, 115, 'r1bq1rk1/ppp1bppp/2n1pn2/3pP3/3P4/3B1N2/PPP2PPP/RNBQ1RK1 w - - 0 1'],
    ['best', 'd3h7', 'd3h7', 350, 330, 355, 'r1bq1rk1/ppp1bppp/2n1pn2/3pP3/3P4/3B1N2/PPP2PPP/RNBQ1RK1 w - - 0 1'],
    ['tricky', 'd5e7', 'g1h1', 100, 60, 60, '2r3k1/8/8/3N4/8/8/8/6K1 w - - 0 1'],
    ['best', 'd5e7', 'd5e7', 100, 0, 115, '2r3k1/8/8/3N4/8/8/8/6K1 w - - 0 1'],
    ['tricky', 'd1h5', 'g1f3', 50, -40, -40, 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3'],
    ['inaccuracy', 'd1h5', 'd1f3', 50, -40, -40, 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3'],
  ];
  const responses = [];
  scriptedWorker(t, responses);
  for (const [category, move, best, score, second, resulting, startFen] of cases) {
    const game = new Chess(startFen);
    const other = best === move ? game.moves({ verbose: true }).find(m => m.lan !== best).lan : move;
    game.move(move);
    responses.push([[score, best], [second, other]],
      game.moves({ verbose: true }).slice(0, 2).map(m => [-resulting, m.lan]));
    const steps = [];
    await analyzeGame({ moves: [move], startFen }, step => steps.push(step));
    assert.equal(steps[0].category, category);
    if (best === move) assert.equal(steps[0].loss, 0);
  }
});

test('the review also excludes a simple recapture that forks the king and rook', async t => {
  const startFen = '2r3k1/4P3/6n1/3N4/8/8/8/6K1 b - - 0 13';
  scriptedWorker(t, [
    [[-50, 'g6e7'], [-90, 'g8h8']],
    [[50, 'g1h1'], [20, 'd5e7']],
    [[-20, 'g8g7'], [-25, 'g8h8']],
  ]);
  const steps = [];
  await analyzeGame({ startFen, moves: ['g6e7', 'd5e7'] }, step => steps.push(step));
  assert.equal(steps[1].san, 'Nxe7+');
  assert.equal(steps[1].category, 'good');
});

test('a missed mate ending in stalemate is a draw without another search', async t => {
  const startFen = 'k7/3Q4/2K5/8/8/8/8/8 w - - 0 1';
  scriptedWorker(t, [[['mate 1', 'd7b7'], [0, 'd7c7']]]);
  const steps = [];
  await analyzeGame({ startFen, moves: ['d7c7'] }, step => steps.push(step));
  assert.equal(steps[0].scoreBefore, 99999);
  assert.equal(steps[0].scoreAfter, 0);
  assert.equal(steps[0].category, 'miss');
  assert.equal(steps[0].loss, 2000);
});

test('threefold repetition uses the entire history and stops at a draw', async t => {
  const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  const moves = [...cycle, ...cycle];
  scriptedWorker(t, moves.map((move, i) => [[20, move], [0, i % 2 ? 'e7e5' : 'e2e4']]));
  const steps = [];
  await analyzeGame({ moves }, step => steps.push(step));
  assert.equal(steps.length, moves.length);
  assert.equal(steps.at(-1).scoreAfter, 0);
});

test('a claimable draw does not truncate a longer archived game', async t => {
  const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  const moves = [...cycle, ...cycle, 'e2e4'];
  const responses = moves.map((move, i) => [[20, move], [0, i % 2 ? 'd7d5' : 'd2d4']]);
  responses.push([[-25, 'e7e5'], [-28, 'e7e6']]);
  scriptedWorker(t, responses);
  const steps = [];
  await analyzeGame({ moves }, step => steps.push(step));
  assert.equal(steps.length, moves.length);
  assert.equal(steps[7].scoreAfter, 20);
  assert.equal(steps[8].san, 'e4');
  assert.equal(steps[8].scoreAfter, 25);
});

test('one legal reply works with MultiPV 2 and the 50-move rule', async t => {
  const startFen = '7k/5K2/8/8/8/8/8/R7 b - - 99 1';
  scriptedWorker(t, [[[0, 'h8h7']]]);
  const steps = [];
  await analyzeGame({ startFen, moves: ['h8h7'] }, step => steps.push(step));
  assert.equal(steps[0].bestSan, 'Kh7');
  assert.equal(steps[0].category, 'best');
  assert.equal(steps[0].scoreAfter, 0);
});

test('underpromotion can draw by insufficient material', async t => {
  const startFen = '7k/P7/8/8/8/8/8/4K3 w - - 0 1';
  scriptedWorker(t, [[['mate 8', 'a7a8q'], ['mate 15', 'a7a8r']]]);
  const steps = [];
  await analyzeGame({ startFen, moves: ['a7a8n'] }, step => steps.push(step));
  assert.equal(steps[0].san, 'a8=N');
  assert.equal(steps[0].bestSan, 'a8=Q+');
  assert.equal(steps[0].scoreAfter, 0);
});

test('invalid inputs never start Stockfish or emit partial reviews', async () => {
  const pastMate = ['f2f3', 'e7e5', 'g2g4', 'd8h4', 'a2a3'];
  for (const moves of [['e2e4', 'a8a1'], ['e2e4q'], ['e2e4\nquit'], [null], pastMate]) {
    await assert.rejects(analyzeGame({ moves }, assert.fail), /Lance inválido/);
  }
  await assert.rejects(analyzeGame({ startFen: DEFAULT_POSITION + '\nquit', moves: [] }, assert.fail), /Partida inválida/);
  await analyzeGame({ moves: [] }, assert.fail);
});

test('interrupting analysis terminates a pending worker without stale output', async t => {
  const worker = scriptedWorker(t, [null]);
  const controller = new AbortController();
  const pending = analyzeGame({ moves: ['e2e4'] }, assert.fail, controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(worker.terminated, 1);
  await assert.rejects(analyzeGame({ moves: ['e2e4'] }, assert.fail, controller.signal), { name: 'AbortError' });
  assert.equal(worker.terminated, 1);
});

test('missing engine output rejects cleanly instead of inventing an evaluation', async t => {
  const worker = scriptedWorker(t, [[]]);
  await assert.rejects(analyzeGame({ moves: ['e2e4'] }, assert.fail), /avaliação completa/);
  assert.equal(worker.terminated, 1);
});

test('the real bundled Stockfish detects Fool’s Mate and the preceding blunder', async t => {
  useWorker(t, class {
    constructor(file) {
      assert.equal(file, 'stockfish-18-lite-single.js');
      this.engine = spawn(process.execPath, ['node_modules/stockfish/bin/' + file]);
      this.engine.on('error', error => this.onerror?.(error));
      createInterface({ input: this.engine.stdout }).on('line', data => this.onmessage?.({ data }));
    }
    postMessage(command) { this.engine.stdin.write(command + '\n'); }
    terminate() { this.engine.kill(); }
  });
  const steps = [];
  await analyzeGame({ moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'] }, step => steps.push(step));
  assert.equal(steps.length, 4);
  assert.equal(steps[2].category, 'blunder');
  assert.equal(steps[2].scoreAfter, -99999);
  assert.equal(steps[3].bestSan, 'Qh4#');
  assert.equal(steps[3].scoreAfter, -100000);
  assert.equal(steps[3].loss, 0);
});
