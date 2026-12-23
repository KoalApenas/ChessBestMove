import { Chess, DEFAULT_POSITION } from 'chess.js';
import { validGame } from './position.js';
import { MATE } from './tactics.js';
import { lookupOpening } from './opening-book.js';
import { classify } from './review-classifier.js';
import { collectLines } from './uci.js';

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

// Normalize every move before sending anything to Stockfish. Replay with a
// single game object so repetitions and the 50-move clock survive the review.
function replay(startFen, moves) {
  const game = validGame(startFen);
  if (!game || !Array.isArray(moves)) throw new Error('Partida inválida.');
  const played = [];
  for (const uci of moves) {
    let move;
    // A recorded game may continue past a claimable draw. Only legal moves
    // are accepted, so a continuation past checkmate still fails.
    if (typeof uci === 'string' && UCI.test(uci)) {
      try {
        move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      } catch {
        // Report a consistent error including the problematic ply below.
      }
    }
    if (!move || move.lan !== uci) throw new Error('Lance inválido na posição ' + (played.length + 1) + '.');
    played.push(move);
  }
  return { played, game };
}

function search(worker, command, fen, signal) {
  signal?.throwIfAborted();
  const count = Math.min(2, new Chess(fen).moves().length);
  return new Promise((resolve, reject) => {
    let lines;
    const collect = collectLines(count, batch => { lines = batch; });
    const timer = setTimeout(() => finish(new Error('O Stockfish demorou para responder.')), 12000);
    const abort = () => finish(signal.reason);
    function finish(error) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      worker.onmessage = worker.onerror = null;
      if (error) reject(error);
      else if (!lines) reject(new Error('O Stockfish não retornou uma avaliação completa.'));
      else resolve(lines);
    }
    signal?.addEventListener('abort', abort, { once: true });
    worker.onerror = () => finish(new Error('Não foi possível executar o Stockfish local.'));
    worker.onmessage = ({ data }) => {
      if (typeof data !== 'string') return;
      if (data.startsWith('bestmove ')) finish();
      else collect(data);
    };
    try {
      worker.postMessage(command);
      // A fixed node budget gives the same position a repeatable search
      // even if the tab is in the background or the computer is busy.
      worker.postMessage('go depth 14 nodes 90000');
    } catch (error) {
      finish(error);
    }
  });
}

// Mate scores encode distance, not material. Use a finite equivalent only for
// loss and classification. Keep the actual mate distances in the score graph.
function material(score) {
  return Math.abs(score) >= MATE ? Math.sign(score) * 2000 : score;
}

/** Review a completed game progressively. Public scores are always White's.
 * One worker and one search per position, reusing the next root as the
 * previous move's resulting score. No remote service is involved. */
export async function analyzeGame({ startFen = DEFAULT_POSITION, moves, ratings }, onStep, signal) {
  signal?.throwIfAborted();
  const { played, game } = replay(startFen, moves);
  if (!played.length) return;
  const worker = new Worker('stockfish-18-lite-single.js');
  try {
    worker.postMessage('setoption name MultiPV value 2');
    const positions = new Set([startFen.split(' ', 4).join(' ')]);
    let opening = startFen === DEFAULT_POSITION;
    let command = 'position fen ' + played[0].before;
    let lines = await search(worker, command, played[0].before, signal);
    for (const [index, move] of played.entries()) {
      signal?.throwIfAborted();
      command += (index ? ' ' : ' moves ') + move.lan;
      const terminal = index === played.length - 1 && game.isGameOver();
      const next = terminal ? null : await search(worker, command, move.after, signal);
      signal?.throwIfAborted();
      const after = next ? -next[0].score : game.isCheckmate() ? 100000 : 0;
      const { score: before, move: best, pv } = lines[0];
      // A fresh search may revise the evaluation of its own recommendation.
      // Never penalize the player for following the top line.
      const loss = move.lan === best ? 0 : Math.max(0, material(before) - material(after));
      const sign = move.color === 'w' ? 1 : -1;
      const key = move.after.split(' ', 4).join(' ');
      opening &&= !positions.has(key);
      if (opening) positions.add(key);
      const classification = classify({
        move, lines, after, previousMove: played[index - 1]?.lan, variation: next?.[0].pv,
        rating: ratings?.[move.color], book: opening && lookupOpening(move), terminal,
      });
      await onStep({
        index, move: move.lan, san: move.san, before: move.before, after: move.after,
        best, bestSan: new Chess(move.before).move(best).san,
        scoreBefore: sign * before || 0, scoreAfter: sign * after || 0,
        loss, ...classification, pv,
      });
      lines = next;
    }
  } finally {
    worker.terminate();
  }
}
