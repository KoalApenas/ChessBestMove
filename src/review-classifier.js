import { reviewChess } from './review-chess.js';
import { MATE, VALUE, inspectMove, trickyMotif } from './tactics.js';
import { validRating } from './review-data.js';

// Local estimate. The neutral slope comes from lichess.org/page/accuracy.
// Higher rated players convert smaller advantages more often. The rating
// multiplier and special-label rules are our own, not Chess.com's model.
export function expectedPoints(score, rating) {
  if (Math.abs(score) >= MATE) return score > 0 ? 1 : 0;
  const scale = validRating(rating) ? Math.max(0.65, Math.min(1.4, rating / 1500)) : 1;
  return 1 / (1 + Math.exp(-0.00368208 * scale * score));
}

// Chess.com Classification V2, help article 8572705. Internal keys predate
// the English translation: 'great' means Ótimo and 'excellent' means !.
export function ordinaryCategory(loss) {
  if (loss === 0) return 'best';
  if (loss <= 0.02) return 'great';
  if (loss <= 0.05) return 'good';
  if (loss <= 0.10) return 'inaccuracy';
  if (loss <= 0.20) return 'mistake';
  return 'blunder';
}

const gain = move => (VALUE[move.captured] ?? 0) + (move.promotion ? VALUE[move.promotion] - VALUE.p : 0);

// Recalculate legal recaptures at every ply. Moving a defender can expose
// another attacker or pin. Either side may decline an unfavorable exchange.
function exchange(board, square, depth = 4) {
  let best = 0;
  if (!depth || !board.isAttacked(square, board.turn())) return best;
  for (const san of board.moves()) {
    if (!san.includes('x' + square)) continue;
    const taken = board.move(san);
    best = Math.max(best, gain(taken) - exchange(board, square, depth - 1));
    board.undo();
  }
  return best;
}

export function pieceSacrifice(move) {
  const board = reviewChess(move.after);
  if (board.isInsufficientMaterial() || board.isDrawByFiftyMoves()) return null;
  const before = reviewChess(move.before);
  // Comparing a prior hanging piece requires a hypothetical pass. That
  // pass is illegal in check, but the actual evasion may still be a sacrifice.
  const comparePrior = !before.isCheck() && before.setTurn(board.turn());
  let offer = null;
  for (const capture of board.moves()) {
    const square = /x([a-h][1-8])/.exec(capture)?.[1];
    if (!square || (VALUE[board.get(square)?.type] ?? 0) - gain(move) < 150) continue;
    const reply = board.move(capture);
    const net = gain(reply) - gain(move) - exchange(board, square);
    // A piece that was already hanging isn't a fresh sacrifice. A pawn,
    // promotion or an equal trade doesn't qualify either.
    if (net >= 150 && net > (offer?.net ?? 0) &&
        (!comparePrior || net - exchange(before, square === move.to ? move.from : square) >= 150)) {
      const answers = board.moves();
      const counter = answers.find(san => san.endsWith('#')) ?? answers.find(san => {
        const target = /x([a-h][1-8])/.exec(san)?.[1];
        if (!target || !(VALUE[board.get(target)?.type] > gain(reply))) return false;
        const response = board.move(san);
        const profit = gain(response) - exchange(board, target);
        board.undo();
        return profit > gain(reply);
      });
      offer = { square, capture, net, counter };
    }
    board.undo();
  }
  return offer;
}

function isEndgame(move) {
  const army = reviewChess(move.before).board().flat().filter(p => p && !['k', 'p'].includes(p.type));
  return army.reduce((total, piece) => total + VALUE[piece.type], 0) <= 2000;
}

// A large positional drop alone isn't a blunder. Follow the opponent's
// actual engine line, counting both sides of a trade, including promotions.
function losesMaterial(move, variation) {
  const board = reviewChess(move.after);
  let balance = gain(move);
  for (const uci of variation.slice(0, 8)) {
    const next = board.move(uci);
    balance += (next.color === move.color ? 1 : -1) * gain(next);
    if (next.color !== move.color && (next.captured || next.promotion) && balance <= -100 &&
        balance + exchange(board, next.to) <= -100) return true;
  }
  return false;
}

export function classify({ move, lines, after, previousMove, variation = [], rating, book, terminal }) {
  const [top, second] = lines;
  const best = move.lan === top.move;
  const points = score => expectedPoints(score, rating);
  const before = points(top.score);
  const result = points(after);
  const pointLoss = best ? 0 : Math.max(0, before - result);
  const label = (category, details) => ({ category, pointLoss, ...details });
  if (!second || move.san.endsWith('#')) return label('best');
  if (pointLoss > 0.2 && after <= -MATE) return label('blunder');
  if (!best && top.score >= MATE && after < MATE && result < 0.75) return label('miss');
  if (before >= 0.64 && result <= 0.54 && result >= 0.4 && pointLoss > 0.1) return label('miss');

  const ordinary = ordinaryCategory(pointLoss);
  if (ordinary === 'blunder' && !losesMaterial(move, variation)) return label('mistake');
  const alternative = points(best ? second.score : top.score);
  const beginner = validRating(rating) && rating < 1200;
  // The alternative should be at least a mistake, not just a slightly
  // inaccurate continuation. Use a larger margin for experienced players.
  const critical = best && before - alternative > (beginner ? 0.10 : 0.12);
  // A sound offer can be declined. Inspect the legal captures even when
  // neither the game nor Stockfish's principal variation accepts the piece.
  if (!terminal && pointLoss <= (beginner ? 0.05 : 0.02) && result >= 0.45 &&
      alternative < 0.72 && (critical || !isEndgame(move))) {
    const sacrifice = pieceSacrifice(move);
    if (sacrifice) return label('brilliant', { sacrifice });
  }
  // The corpus includes traps and their refutations. Don't hide a serious
  // error, forced mate, or sound sacrifice behind an opening name.
  if (book && pointLoss <= 0.10 && Math.abs(after) < MATE) return label('book', { book });
  if (critical && result >= 0.45 && alternative < 0.72) return label('excellent');
  // Two successive searches can disagree. Only call an alternative Best
  // if the engine actually tied it with the top move in the same search.
  if (!best && ordinary === 'best' && !(second.move === move.lan && second.score === top.score)) {
    return label('great');
  }
  if ((ordinary === 'good' || ordinary === 'inaccuracy') && Math.abs(top.score) < MATE && Math.abs(after) < MATE) {
    const choice = reviewChess(move.before).move(top.move);
    if (trickyMotif(move, previousMove, variation[0], inspectMove(move, reviewChess), inspectMove(choice, reviewChess))) {
      return label('tricky');
    }
  }
  return label(ordinary);
}
