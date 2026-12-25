import { reviewChess } from './review-chess.js';
import { inspectMove, trickyMotif } from './tactics.js';
import { MATE, brilliantExclusion, criticalMove, expectedPoints, ordinaryCategory } from './grading.js';
import { gain, exchange, pieceSacrifice as detectOffer } from './sacrifice.js';

export { expectedPoints, ordinaryCategory };

export function pieceSacrifice(move) {
  return detectOffer(move, reviewChess);
}

// Look at the exchange as a whole. A temporary deficit can be recovered
// on a different square or after an in-between check. Stop at a quiet
// position so a later, unrelated tactic cannot turn this into a blunder.
function losesMaterial(move, variation) {
  const board = reviewChess(move.after);
  let balance = gain(move);
  let last;
  for (const uci of variation.slice(0, 8)) {
    const evasion = board.isCheck();
    const next = board.move(uci);
    // A king stepping out of a checking fork is part of the combination.
    if (!next.captured && !next.promotion && !evasion && !board.isCheck()) break;
    balance += (next.color === move.color ? 1 : -1) * gain(next);
    last = next;
  }
  if (balance > -100 || !last) return false;
  // A truncated PV may stop immediately before an obvious recapture.
  if (last.color !== move.color && board.turn() === move.color) balance += exchange(board, last.to);
  return balance <= -100;
}

export function classify({ move, lines, after, previousMove, variation = [], rating, book, terminal }) {
  const [top, second] = lines;
  const best = move.lan === top.move;
  const before = expectedPoints(top.score, rating);
  const result = expectedPoints(after, rating);
  const pointLoss = best ? 0 : Math.max(0, before - result);
  const label = (category, details) => ({ category, pointLoss, ...details });
  if (!second || move.san.endsWith('#')) return label('best');

  // A lost win without a material loss or forced mate is a missed
  // opportunity. Losing material in a line that also misses mate is a
  // blunder. A draw by stalemate must still count as a missed mate.
  const ordinary = ordinaryCategory(pointLoss);
  if (ordinary === 'blunder' && (after <= -MATE || losesMaterial(move, variation))) return label('blunder');
  if (!best && top.score >= MATE && after < MATE && result < 0.75) return label('miss');
  if (before >= 0.64 && result <= 0.54 && pointLoss > 0.10) return label('miss');
  if (ordinary === 'blunder') return label('mistake');

  const position = { move, top, second, after, rating, terminal };
  const exclusion = brilliantExclusion(position, reviewChess);
  // A sound offer can be declined. A near miss gets a specific explanation
  // but never the badge, even if the next search revised its evaluation.
  const offer = !terminal && pointLoss <= 0.10 && (!book || !exclusion) ? pieceSacrifice(move) : null;
  if (offer && !exclusion) return label('brilliant', { sacrifice:offer });
  if (book && pointLoss <= 0.10 && Math.abs(after) < MATE) return label('book', { book });
  const details = offer ? { offer, exclusion } : undefined;
  if (criticalMove(position)) return label('excellent', details);

  // Only a tie in the same search warrants another Best. A grade of
  // Best on a tied line still cannot upgrade to Brilliant.
  if (!best && ordinary === 'best' && !(second.move === move.lan && second.score === top.score)) {
    return label('great', details);
  }
  if ((ordinary === 'good' || ordinary === 'inaccuracy') && Math.abs(top.score) < MATE && Math.abs(after) < MATE) {
    const choice = reviewChess(move.before).move(top.move);
    if (trickyMotif(move, previousMove, variation[0], inspectMove(move, reviewChess, offer), inspectMove(choice, reviewChess))) {
      return label('tricky', details);
    }
  }
  return label(ordinary, details);
}
