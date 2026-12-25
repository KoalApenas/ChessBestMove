import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { analyzeGame } from '../src/review-engine.js';
import { expectedPoints, ordinaryCategory, pieceSacrifice, classify } from '../src/review-classifier.js';
import { validateReview } from '../src/review-store.js';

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
        this.onmessage?.({ data: 'bestmove ' + (lines.finalMove ?? lines[0]?.[1].split(' ')[0]) });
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
    [0, 'd2d4', 'd4', 'e2e4', 'e4', 50, 25, 25, 'book'],
    [1, 'f7f5', 'f5', 'd7d5', 'd5', 25, 90, 65, 'book'],
  ]);
  assert.equal(second.book.eco, 'A80');
  assert.equal(first.pointLoss, expectedPoints(50) - expectedPoints(25));
  assert.equal(second.pointLoss, expectedPoints(-25) - expectedPoints(-90));
  assert.ok(worker.commands.filter(cmd => cmd.startsWith('go ')).every(cmd => cmd.includes(' nodes ')));
  assert.ok(!worker.commands.some(cmd => cmd.includes('UCI_Chess960')));
});

test('explicit Chess960 positions retain king-to-rook UCI and skip the standard opening book', async t => {
  const startFen = DEFAULT_POSITION.replace('KQkq', 'HAha');
  const worker = scriptedWorker(t, [
    [[35, 'e2e4'], [30, 'd2d4']],
    [[-30, 'c7c5'], [-32, 'e7e5']],
  ]);
  const steps = [];
  await analyzeGame({ startFen, moves:['e2e4'] }, step => steps.push(step));
  const [step] = steps;
  assert.equal(worker.commands[0], 'setoption name UCI_Chess960 value true');
  assert.equal(worker.commands.at(-2), 'position fen ' + startFen + ' moves e2e4');
  assert.equal(step.category, 'best');
  assert.equal(step.book, undefined);
});

test('storage and review reject malformed Chess960 positions and illegal castling before search', async t => {
  const worker = scriptedWorker(t, []);
  const startFen = '4k3/8/8/8/8/8/8/2K1N2R w H - 0 1';
  for (const game of [
    { startFen, moves:['c1h1'] }, // The knight blocks the king.
    { startFen, moves:['c1b1\nquit'] },
    { startFen:startFen.replace(' H ', ' B '), moves:['c1b1'] },
    { startFen:startFen + '\nquit', moves:['c1b1'] },
  ]) {
    assert.equal(validateReview(game), null);
    await assert.rejects(analyzeGame(game, assert.fail), /Partida inválida|Lance inválido/);
  }
  assert.equal(worker.commands.length, 0);
});

test('distinguishes non-book categories using tactical motifs, alternative lines and loss', async t => {
  const setup = new Chess();
  setup.move('a3');
  setup.move('a6');
  const cases = [
    ['best', 'e2e4', 'e2e4', 50, 30, -40],
    ['best', 'd2d4', 'e2e4', 50, 50, 50],
    ['great', 'd2d4', 'e2e4', 50, 30, 55],
    ['excellent', 'e2e4', 'e2e4', 50, -150, 50],
    ['great', 'd2d4', 'e2e4', 50, 40, 40],
    ['good', 'd2d4', 'e2e4', 50, 20, 20],
    ['inaccuracy', 'd2d4', 'e2e4', 50, -15, -15],
    ['mistake', 'd2d4', 'e2e4', 50, -90, -90],
    ['mistake', 'd2d4', 'e2e4', 50, -300, -300],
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
  for (const [category, move, best, score, second, resulting, startFen = setup.fen()] of cases) {
    const game = new Chess(startFen);
    const other = best === move ? game.moves({ verbose: true }).find(m => m.lan !== best).lan : move;
    game.move(move);
    responses.push([[score, best], [second, other]],
      game.moves({ verbose: true }).slice(0, 2).map(m => [-resulting, m.lan]));
    const steps = [];
    await analyzeGame({ moves: [move], startFen }, step => steps.push(step));
    assert.equal(steps[0].category, category, move + ' should be ' + category);
    if (best === move) assert.equal(steps[0].loss, 0);
  }
});

test('public point-loss thresholds and rating-sensitive estimates are bounded and symmetric', () => {
  for (const [limit, category] of [[0,'best'], [0.001,'great'], [0.02,'great'], [0.021,'good'],
    [0.05,'good'], [0.051,'inaccuracy'], [0.10,'inaccuracy'], [0.101,'mistake'],
    [0.20,'mistake'], [0.201,'blunder'], [1,'blunder']]) assert.equal(ordinaryCategory(limit), category);
  for (const rating of [undefined, 625, 1500, 2300]) {
    assert.equal(expectedPoints(0, rating), 0.5);
    assert.equal(expectedPoints(99995, rating), 1);
    assert.equal(expectedPoints(-99998, rating), 0);
    assert.ok(Math.abs(expectedPoints(130, rating) + expectedPoints(-130, rating) - 1) < 1e-12);
    assert.ok(expectedPoints(100, rating) - 0.5 > expectedPoints(900, rating) - expectedPoints(800, rating));
  }
  assert.ok(expectedPoints(90, 625) < expectedPoints(90, 2200));
  assert.equal(expectedPoints(90, '625'), expectedPoints(90));
});

test('a declined sacrifice has a legal answer, while a prior hanging piece is not a new offer', () => {
  const game = new Chess();
  for (const san of 'Nf3 e6 e4 d5 Nc3 dxe4 Nxe4 Nf6 Nc3 g6 d4 Bg7 Bg5 O-O'.split(' ')) game.move(san);
  const move = game.move('Ne4');
  assert.deepEqual(pieceSacrifice(move), { square: 'e4', capture: 'Nxe4', net: 320, counter: 'Bxd8' });
  const position = { move, lines: [{move:'d1d2', score:72}, {move:'f1e2', score:41}], after:-1, variation:['b8d7'] };
  const trick = classify({ ...position, rating:625 });
  assert.equal(trick.category, 'tricky');
  assert.equal(trick.exclusion, 'different');
  assert.equal(trick.offer.counter, 'Bxd8');
  assert.equal(trick.sacrifice, undefined);
  assert.notEqual(classify({ ...position, rating:2200 }).category, 'brilliant');
  assert.notEqual(classify({ ...position, rating:625, after:-200 }).category, 'brilliant');
  game.move('Nbd7');
  assert.equal(pieceSacrifice(game.move('Bb5')), null);
});

test('Brilliant requires the exact first choice even for ties, novice ratings and changed evaluations', () => {
  const start = 'r1bq1rk1/ppp1bppp/2n1pn2/3pP3/3P4/3B1N2/PPP2PPP/RNBQ1RK1 w - - 0 1';
  const move = new Chess(start).move('Bxh7+');
  const top = {move:'c2c3',score:40};
  const candidate = {move:move.lan,score:40};
  for (const rating of [100, 625, 1200, 2200, 4000, undefined]) {
    for (const score of [40, 39, 35, 10]) {
      for (const after of [40, 39, 15, 60, 99996]) {
        const result = classify({ move, lines:[top, {...candidate,score}], after, rating });
        assert.notEqual(result.category, 'brilliant');
        assert.equal(result.sacrifice, undefined);
      }
    }
    const good = classify({move, lines:[candidate, top], after:40, rating, book:{eco:'C00'}});
    assert.equal(good.category, 'brilliant');
    assert.equal(good.pointLoss, 0);
    assert.equal(good.sacrifice.square, 'h7');
    const lines = [candidate, {...top,score:12}];
    assert.notEqual(classify({move, lines, after:-300, rating}).category, 'brilliant');
    assert.notEqual(classify({move, lines, after:40, terminal:true, rating}).category, 'brilliant');
    assert.notEqual(classify({move, lines:[candidate], after:40, rating}).category, 'brilliant');
    const won = classify({move, lines:[{...candidate,score:440},{...top,score:390}], after:450, rating});
    assert.equal(won.category, 'best');
    assert.equal(won.exclusion, 'winning');
  }
});

test('in the endgame a sacrifice must stand apart from any other good move', () => {
  const move = new Chess('4r1k1/8/8/8/8/3B4/8/4K3 w - - 0 1').move('Be4');
  const grade = second => classify({move, lines:[{move:move.lan,score:0},{move:'e1d1',score:second}], after:0});
  assert.equal(grade(-30).exclusion, 'endgame');
  assert.equal(grade(-30).category, 'best');
  assert.equal(grade(-85).category, 'brilliant');
  assert.equal(grade(-85).sacrifice.capture, 'Rxe4+');
});

test('a conflict between the final bestmove and the complete ranking gets one bounded recheck', async t => {
  const startFen = '1q3r1k/6pp/7N/1p6/2Q5/8/8/2K5 w - - 0 1';
  const record = {startFen, moves:['c4g8']};
  const complete = [['mate 2','c4g8'], [0,'c4b5']];
  const interrupted = Object.assign([...complete], {finalMove:'c4b5'});
  const reply = [['mate -1','f8g8']];
  const worker = scriptedWorker(t, [interrupted,complete,reply, interrupted,interrupted,reply]);
  const steps = [];
  for (let i = 0; i < 2; i++) await analyzeGame(record, step => steps.push(step));
  assert.equal(worker.commands.filter(s => s.startsWith('go ')).length, 6);
  assert.equal(steps[0].category, 'brilliant');
  assert.equal(steps[1].exclusion, 'unconfirmed');
  assert.notEqual(steps[1].category, 'brilliant');
});

test('check evasions can be evaluated without an illegal pass, including a sacrificed blocker', () => {
  const checked = new Chess('4r1k1/2p3pp/4p3/5p2/2P3q1/1P5b/P4Q1P/R3R1K1 w - - 2 27');
  assert.ok(checked.isCheck());
  const defense = checked.move('Qg3');
  assert.equal(pieceSacrifice(defense), null);
  assert.equal(classify({move:defense, lines:[{move:'f2g3',score:0},{move:'g1h1',score:-10}],
    after:0, rating:641}).category, 'best');
  const block = new Chess('4r1k1/8/8/8/8/3B4/8/4K3 w - - 0 1');
  assert.ok(block.isCheck());
  assert.equal(pieceSacrifice(block.move('Be4')).capture, 'Rxe4+');
});

test('recognizes an indirect queen offer and ignores an illegal capture, a pawn and equal trades', () => {
  const game = new Chess();
  for (const san of 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6'.split(' ')) game.move(san);
  assert.equal(pieceSacrifice(game.move('Nxe5')).square, 'd1');
  for (const [fen, san] of [
    ['4k3/4r2p/8/8/8/3B4/8/4R1K1 w - - 0 1', 'Bxh7'],
    ['4k3/8/6p1/5b2/8/3B4/8/6K1 w - - 0 1', 'Bxf5'],
    ['4k3/8/8/6p1/8/5P2/8/6K1 w - - 0 1', 'f4'],
    ['1q1r2k1/8/8/8/8/3R4/8/6KQ w - - 0 1', 'Rd4'],
  ]) assert.equal(pieceSacrifice(new Chess(fen).move(san)), null);
});

test('a blunder needs both a large drop and a material loss or forced mate', () => {
  const move = new Chess('3r2k1/8/8/8/8/2R5/8/Q5K1 w - - 0 1').move('Rd3');
  const testCase = { move, lines: [{move:'c3c7', score:20}, {move:'a1a3', score:15}], after:-500 };
  assert.equal(classify({ ...testCase, variation:['d8d3'] }).category, 'blunder');
  assert.equal(classify({ ...testCase, variation:['g8h7'] }).category, 'mistake');
  assert.equal(classify({ ...testCase, after:-99993 }).category, 'blunder');
  const lost = [{move:'c3c7', score:-1500}, {move:'a1a3', score:-1600}];
  assert.notEqual(classify({ ...testCase, after:-99993, lines:lost }).category, 'blunder');
});

test('a cross-board countercapture can repay a temporary material deficit', () => {
  const p = new Chess('3r2k1/q7/8/8/8/2R5/8/Q6K w - - 0 1');
  const move = p.move('Rd3');
  const lines = [{move:'a1a7', score:20}, {move:'a1a3', score:15}];
  assert.equal(classify({move, lines, after:-500, variation:['d8d3']}).category, 'blunder');
  assert.equal(classify({move, lines, after:-500, variation:['d8d3','a1a7']}).category, 'mistake');
  const winning = [{move:'a1a7', score:300}, {move:'a1a3', score:20}];
  assert.equal(classify({move, lines:winning, after:-150, variation:['d8d3','a1a7']}).category, 'miss');
});

test('a quiet king escape does not hide the material loss from a checking fork', () => {
  const game = new Chess('2r3k1/8/8/3N4/8/8/8/6K1 b - - 0 1');
  const move = game.move('Rc6');
  const lines = [{move:'c8d8',score:20}, {move:'c8f8',score:5}];
  const variation = ['d5e7','g8h7','e7c6'];
  assert.equal(classify({move, lines, after:-500, variation}).category, 'blunder');
});

test('a routine recapture needs a costly alternative to deserve a special label', () => {
  const game = new Chess();
  for (const san of 'Nf3 e6 e4 d5 Nc3 dxe4'.split(' ')) game.move(san);
  const move = game.move('Nxe4');
  const result = second => classify({move, after:58, rating:625,
    lines:[{move:move.lan, score:45}, {move:'f3g5', score:second}]}).category;
  assert.equal(result(-85), 'best');
  assert.equal(result(-220), 'excellent');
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
  assert.notEqual(steps[8].category, 'book');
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
