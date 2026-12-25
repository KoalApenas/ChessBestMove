import { Chess } from 'chess.js';

export const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const MIN_OFFER = VALUE.n - 2 * VALUE.p;
const targetOf = san => /x([a-h][1-8])/.exec(san)?.[1];

export function gain(move) {
  return (VALUE[move.captured] ?? 0) + (move.promotion ? VALUE[move.promotion] - VALUE.p : 0);
}

// Optional captures on a single square. Rebuild the legal moves after
// each capture so pins, checks and x-rays change the available replies.
// Stop a branch once the other side can refute its improvement over best.
export function exchange(board, square, depth = 10, cutoff = Infinity) {
  const victim = board.get(square);
  if (!depth || !victim || victim.type === 'k' || victim.color === board.turn() ||
      !board.isAttacked(square, board.turn())) return 0;
  let best = 0;
  const max = VALUE[victim.type] + (/[18]$/.test(square) ? VALUE.q - VALUE.p : 0);
  for (const san of board.moves()) {
    if (targetOf(san) !== square) continue;
    const taken = board.move(san);
    const value = gain(taken);
    if (value > best) best = Math.max(best, value - exchange(board, square, depth - 1, value - best));
    board.undo();
    if (best >= Math.min(cutoff, max)) break;
  }
  return best;
}

function answer(board, answers, cost) {
  return answers.find(san => san.endsWith('#')) ?? answers.find(san => {
    const square = targetOf(san);
    if (!square || (!san.includes('=') && !(VALUE[board.get(square)?.type] > cost))) return false;
    const response = board.move(san);
    const profit = gain(response) - exchange(board, square);
    board.undo();
    return profit > cost;
  });
}

function origin(move, square) {
  if (square === move.to) return move.from;
  const rank = move.from[1];
  if (move.isKingsideCastle?.() && square === 'f' + rank) return move.rookFrom ?? 'h' + rank;
  if (move.isQueensideCastle?.() && square === 'd' + rank) return move.rookFrom ?? 'a' + rank;
  return square;
}

// An offer can be declined. Inspect each legal way to take a piece,
// including a teammate left behind when its defender moves away.
export function pieceSacrifice(move, boardFactory = fen => new Chess(fen)) {
  const board = boardFactory(move.after);
  if (board.isInsufficientMaterial() || board.isDrawByFiftyMoves()) return null;
  const replies = board.moves();
  if (replies.some(san => san.endsWith('#'))) return null;
  const proceeds = gain(move);
  let before, comparePrior, offer = null;
  for (const capture of replies) {
    const square = targetOf(capture);
    if (!square) continue;
    const victim = board.get(square);
    if (!victim || victim.type === 'p' || VALUE[victim.type] - proceeds < MIN_OFFER) continue;
    const reply = board.move(capture);
    // Promotion by the taker cannot inflate the value of the piece offered.
    const net = Math.min(VALUE[victim.type], gain(reply) - exchange(board, square)) - proceeds;
    if (net >= MIN_OFFER && (!offer || net > offer.net || (net === offer.net && reply.promotion === 'q'))) {
      if (!before) {
        before = boardFactory(move.before);
        comparePrior = !before.isCheck() && before.setTurn(reply.color);
      }
      const from = origin(move, square);
      const prior = comparePrior ? exchange(before, from)
        : before.isAttacked(from, reply.color) ? VALUE[victim.type] : 0;
      // A hanging piece elsewhere is not a new sacrifice. A threatened
      // piece can still move to a fresh square to force mate or stalemate.
      const fresh = net - prior >= MIN_OFFER;
      if (fresh || from !== square) {
        const answers = board.moves();
        const stalemate = !answers.length && !board.isCheck();
        const counter = answer(board, answers, gain(reply));
        if (fresh || counter || stalemate) {
          offer = { square, capture, net, counter };
          if (stalemate) offer.stalemate = true;
        }
      }
    }
    board.undo();
  }
  return offer;
}
