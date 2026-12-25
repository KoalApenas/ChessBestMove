import { DEFAULT_POSITION } from 'chess.js';
import { is960, normalizeStart, reviewChess } from './review-chess.js';
import { MATE } from './grading.js';
import { lookupOpening } from './opening-book.js';
import { classify } from './review-classifier.js';
import { collectLines } from './uci.js';

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export class ReviewEngineError extends Error {
  constructor(message, code = 'engine') {
    super(message);
    this.code = code;
  }
}

// Normalize every move before sending anything to Stockfish. Replay with a
// single game object so repetitions and the 50-move clock survive the review.
export function replay(startFen, moves) {
  startFen = normalizeStart(startFen);
  if (!startFen || !Array.isArray(moves)) throw new Error('Partida inválida.');
  const game = reviewChess(startFen);
  const played = [];
  const positions = new Set([startFen.split(' ', 4).join(' ')]);
  let openingLength = 0;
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
    // Transpositions can be book moves. Repeating a position ends the opening.
    if (startFen === DEFAULT_POSITION && openingLength === played.length) {
      const key = move.after.split(' ', 4).join(' ');
      if (!positions.has(key)) {
        positions.add(key);
        openingLength++;
      }
    }
    played.push(move);
  }
  return { startFen, played, game, openingLength };
}

// Every search replays the full line from its original root. Even after
// castling rights expire, an earlier castle still uses king-to-rook UCI.
export function configureReview(worker, startFen) {
  if (is960(startFen)) worker.postMessage('setoption name UCI_Chess960 value true');
  worker.postMessage('setoption name MultiPV value 2');
}

export function search(worker, command, fen, signal, onLines) {
  signal?.throwIfAborted();
  const count = Math.min(2, reviewChess(fen).moves().length);
  return new Promise((resolve, reject) => {
    let lines, collect, retried = false;
    function run() {
      collect = collectLines(count, batch => {
        lines = batch;
        onLines?.(batch);
      });
      worker.postMessage(command);
      // The same node budget applies in the foreground and background.
      worker.postMessage('go depth 14 nodes 90000');
    }
    const timer = setTimeout(() => finish(new ReviewEngineError('O Stockfish demorou para responder.', 'timeout')), 12000);
    const abort = () => finish(signal.reason);
    function finish(error) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      worker.onmessage = worker.onerror = null;
      if (error) reject(error);
      else if (!lines) reject(new ReviewEngineError('O Stockfish não retornou uma avaliação completa.'));
      else resolve(lines);
    }
    signal?.addEventListener('abort', abort, { once: true });
    worker.onerror = () => finish(new ReviewEngineError('Não foi possível executar o Stockfish local.'));
    worker.onmessage = ({ data }) => {
      if (typeof data !== 'string') return;
      try {
        if (data.startsWith('bestmove ')) {
          // The final, interrupted iteration can report a different winner
          // with only an upper bound. Retry once with a warm hash table.
          // Never attach !! to a root Stockfish did not confirm.
          if (lines && data.split(' ')[1] !== lines[0].move) {
            if (!retried) {
              retried = true;
              lines = undefined;
              return run();
            }
            lines[0] = { ...lines[0], confirmed:false };
          }
          finish();
        } else {
          collect(data);
        }
      } catch (error) {
        finish(error);
      }
    };
    try {
      run();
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

// The recorded line and a hypothetical branch must classify the same pair of
// roots identically. "best" starts before the move, "reply" starts after it.
export function evaluateStep({ played, game, openingLength }, index, lines, next, ratings) {
  const move = played[index];
  const after = next ? -next[0].score : game.isCheckmate() ? 100000 : 0;
  const { score: before, move: best, pv } = lines[0];
  // A fresh search may revise the evaluation of its own recommendation.
  // Never penalize the player for following the top line.
  const loss = move.lan === best ? 0 : Math.max(0, material(before) - material(after));
  const sign = move.color === 'w' ? 1 : -1;
  const classification = classify({
    move, lines, after, previousMove: played[index - 1]?.lan, variation: next?.[0].pv,
    rating: ratings?.[move.color], book: index < openingLength && lookupOpening(move), terminal: !next,
  });
  const reply = next?.[0].move ?? null;
  return {
    index, move: move.lan, san: move.san, before: move.before, after: move.after,
    best, bestSan: reviewChess(move.before).move(best).san,
    reply, replySan: reply ? reviewChess(move.after).move(reply).san : null,
    replyPv: next?.[0].pv.slice(0, 5) ?? [],
    scoreBefore: sign * before || 0, scoreAfter: sign * after || 0,
    loss, ...classification, pv: [...pv],
  };
}

/** Review a completed game progressively. Public scores are always White's.
 * Reuse the next root as the previous move's resulting score. No remote
 * service is involved. */
export async function analyzeGame({ startFen = DEFAULT_POSITION, moves, ratings }, onStep, signal) {
  signal?.throwIfAborted();
  const history = replay(startFen, moves);
  const { played, game } = history;
  if (!played.length) return;
  const worker = new Worker('stockfish-18-lite-single.js');
  try {
    configureReview(worker, history.startFen);
    let command = 'position fen ' + history.startFen;
    let lines = await search(worker, command, played[0].before, signal);
    for (const [index, move] of played.entries()) {
      signal?.throwIfAborted();
      command += (index ? ' ' : ' moves ') + move.lan;
      const terminal = index === played.length - 1 && game.isGameOver();
      const next = terminal ? null : await search(worker, command, move.after, signal);
      signal?.throwIfAborted();
      await onStep(evaluateStep(history, index, lines, next, ratings));
      lines = next;
    }
  } finally {
    worker.terminate();
  }
}
