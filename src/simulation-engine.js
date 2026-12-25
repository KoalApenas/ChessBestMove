import { DEFAULT_POSITION } from 'chess.js';
import { reviewChess } from './review-chess.js';
import { configureReview, evaluateStep, replay, search } from './review-engine.js';

// Per review tab, never persisted. A FEN alone loses the repetition history.
// Keep only finished searches. A branch can reuse its parent's reply search
// even when the player tries a different continuation or changes the rating.
const roots = new Map();
function remember(command, lines) {
  roots.set(command, lines);
  if (roots.size > 64) roots.delete(roots.keys().next().value);
}

/** Evaluate the position after the complete UCI line (possibly empty).
 * Updates are synchronous. The resolved value is the last update. Scores are
 * White's, and the optional step describes the move leading to this position.
 * Abort the previous request on every board change, including leaving a branch.
 */
export async function analyzeVariation({ startFen = DEFAULT_POSITION, moves, ratings }, onUpdate, signal) {
  signal?.throwIfAborted();
  const history = replay(startFen, moves);
  const { played, game } = history;
  const last = played.at(-1);
  const root = 'position fen ' + history.startFen;
  const prefix = played.length > 1 ? root + ' moves ' + played.slice(0, -1).map(move => move.lan).join(' ') : root;
  const current = last ? prefix + (played.length > 1 ? ' ' : ' moves ') + last.lan : root;
  const terminal = game.isGameOver();
  const mate = terminal && game.isCheckmate();
  const sign = game.turn() === 'w' ? 1 : -1;
  let lines = last && roots.get(prefix);
  let next = terminal ? null : roots.get(current);
  let worker;

  function publish(before, after, final) {
    signal?.throwIfAborted();
    const top = after?.[0];
    const evaluated = before ? evaluateStep(history, played.length - 1, before, after, ratings) : null;
    // A shallow preview can still change its top move. Show the live
    // reply and evaluation, but wait for both roots before showing !!.
    const step = !final && evaluated?.category === 'brilliant' ? null : evaluated;
    const state = {
      final, terminal, mate, step, depth: top?.depth ?? 0,
      score: sign * (top?.score ?? (mate ? -100000 : 0)) || 0,
      reply: top?.move ?? null,
      replySan: step?.replySan ?? (top ? reviewChess(game.fen()).move(top.move).san : null),
      pv: top ? [...top.pv] : [],
    };
    onUpdate?.(state);
    signal?.throwIfAborted();
    return state;
  }

  async function calculate(command, fen, preview) {
    if (!worker) {
      worker = new Worker('stockfish-18-lite-single.js');
      configureReview(worker, history.startFen);
    }
    // Limit visual churn while Stockfish is deepening its search.
    let shown = false;
    const batch = await search(worker, command, fen, signal, partial => {
      if (shown || partial[0].depth < 7) return;
      shown = true;
      preview(partial);
    });
    signal?.throwIfAborted();
    remember(command, batch);
    return batch;
  }

  try {
    // Prioritize a playable reply and the live evaluation bar. On a new fork
    // the previous position may need one extra search to grade the move.
    if (!terminal && !next) {
      next = await calculate(current, game.fen(), partial => publish(lines, partial, false));
    }
    if (last && !lines) {
      publish(null, next, false);
      lines = await calculate(prefix, last.before, partial => publish(partial, next, false));
    }
    return publish(lines, next, true);
  } finally {
    worker?.terminate();
  }
}
