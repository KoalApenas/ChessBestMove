import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { Chess } from 'chess.js';
import { analyzeGame } from '../src/review-engine.js';
import { analyzeVariation } from '../src/simulation-engine.js';

// Use the release engine and both real search orders. Review searches the
// parent first, whereas Explore evaluates the new position first.
function stockfish(t) {
  const previous = globalThis.Worker;
  t.after(() => {
    if (previous) globalThis.Worker = previous;
    else delete globalThis.Worker;
  });
  globalThis.Worker = class {
    constructor(file) {
      assert.equal(file, 'stockfish-18-lite-single.js');
      this.engine = spawn(process.execPath, ['node_modules/stockfish/bin/' + file]);
      this.engine.on('error', error => this.onerror?.(error));
      createInterface({ input: this.engine.stdout }).on('line', data => this.onmessage?.({ data }));
    }
    postMessage(command) { this.engine.stdin.write(command + '\n'); }
    terminate() { this.engine.kill(); }
  };
}

function checkBrilliant(step) {
  if (step?.category !== 'brilliant') return;
  assert.equal(step.move, step.best);
  assert.equal(step.loss, 0);
  assert.equal(step.pointLoss, 0);
  assert.ok(step.sacrifice);
}

async function both(record) {
  const steps = [];
  await analyzeGame(record, step => {
    checkBrilliant(step);
    steps.push(step);
  });
  const variation = await analyzeVariation(record, update => {
    if (!update.final) assert.notEqual(update.step?.category, 'brilliant');
    checkBrilliant(update.step);
  });
  assert.ok(variation.final);
  return [steps.at(-1), variation.step];
}

test('the same declined knight offer earns Brilliant only where Stockfish actually recommends it', async t => {
  stockfish(t);
  const game = new Chess();
  for (const san of 'Nf3 e6 e4 d5 Nc3 dxe4 Nxe4 Nf6 Nc3 g6 d4 Bg7 Bg5 O-O'.split(' ')) game.move(san);
  const offer = rating => ({ startFen: game.fen(), moves: ['c3e4'], ratings: { w: rating } });

  // At move 8, the old novice tolerance rewarded Ne4 even though Qd2
  // scored higher. The tempting Nxe4 Bxd8 line is insufficient on its own.
  for (const step of await both(offer(625))) {
    assert.equal(step.bestSan, 'Qd2');
    assert.notEqual(step.category, 'brilliant');
  }

  // Even a difference of a few centipawns disqualifies a non-top offer.
  game.move('h4');
  game.move('a6');
  for (const step of await both(offer(1500))) {
    assert.equal(step.bestSan, 'h5');
    assert.ok(step.loss < 20);
    assert.notEqual(step.category, 'brilliant');
  }
  game.undo();

  // After ...b4, the c3 knight is attacked. Moving it to e4 makes a new
  // offer that deflects the f6 knight from the queen on d8. Black declines.
  for (const san of ['b5', 'a4', 'b4']) game.move(san);
  for (const step of await both(offer(625))) {
    assert.equal(step.category, 'brilliant');
    assert.equal(step.bestSan, 'Ne4');
    assert.equal(step.sacrifice.capture, 'Nxe4');
    assert.equal(step.sacrifice.counter, 'Bxd8');
    assert.notEqual(step.replySan, step.sacrifice.capture);
  }
});

test('an attacked queen can make a new sacrifice to force smothered mate', async t => {
  stockfish(t);
  const startFen = '1q3r1k/6pp/7N/1p6/2Q5/8/8/2K5 w - - 0 1';
  const moves = ['c4g8', 'f8g8', 'h6f7'];
  for (const step of await both({ startFen, moves: moves.slice(0, 1) })) {
    assert.equal(step.category, 'brilliant');
    assert.equal(step.bestSan, 'Qg8+');
    assert.equal(step.replySan, 'Rxg8');
    assert.equal(step.sacrifice.counter, 'Nf7#');
  }
  for (const step of await both({ startFen, moves })) {
    assert.equal(step.san, 'Nf7#');
    assert.equal(step.category, 'best');
  }
});

test('Black can earn Brilliant even though the displayed evaluation favors Black with a negative sign', async t => {
  stockfish(t);
  const startFen = '2k5/8/8/2q5/1P6/7n/6PP/1Q3R1K b - - 0 1';
  for (const step of await both({ startFen, moves:['c5g1'], ratings:{ b:2100 } })) {
    assert.equal(step.category, 'brilliant');
    assert.equal(step.bestSan, 'Qg1+');
    assert.equal(step.sacrifice.counter, 'Nf2#');
    assert.ok(step.scoreBefore < 0 && step.scoreAfter < 0);
  }
});
