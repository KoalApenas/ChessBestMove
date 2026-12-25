import { Chess } from 'chess.js';
import { VALUE, pieceSacrifice } from './sacrifice.js';

export { VALUE };
export { MATE } from './grading.js';

// A gambit can be bait for Tricky, but a pawn alone is never a piece
// sacrifice. Also track the actual destination of an en passant capture.
function pawnBait(move, after, replies) {
  if (move.piece !== 'p' || move.captured || move.promotion) return;
  const ep = after.fen().split(' ')[3];
  const captures = [];
  let exposed = false;
  for (const san of replies) {
    const target = /x([a-h][1-8])/.exec(san)?.[1];
    if (target !== move.to && target !== ep) continue;
    captures.push(after.move(san).lan);
    exposed ||= !after.moves().some(answer => answer.includes('x' + target));
    after.undo();
  }
  if (exposed) return captures;
}

// Use the same tactical evidence for live ordering and post-game labels.
export function inspectMove(move, board = fen => new Chess(fen), sacrifice = pieceSacrifice(move, board)) {
  const before = board(move.before);
  const after = board(move.after);
  const replies = after.moves();
  if (!replies.length || after.isInsufficientMaterial() || after.isDrawByFiftyMoves()) {
    return { offer: 0, fork: false, mate: false };
  }
  const pawnTakes = !sacrifice && pawnBait(move, after, replies);

  // Only use a null move when legal. On a quiet move, requiring an actual
  // legal capture excludes apparent forks by absolutely pinned attackers.
  const threatsAfterPass = !after.isCheck() && after.setTurn(move.color) ? after.moves() : null;
  let threats = 0;
  for (const target of after.board().flat()) {
    if (!target || target.color === move.color || target.type === 'p') continue;
    const attackers = after.attackers(target.square, move.color);
    if (!attackers.length) continue;
    if (threatsAfterPass && !threatsAfterPass.some(san => san.includes('x' + target.square))) continue;
    const prior = before.attackers(target.square, move.color);
    const fresh = attackers.filter(square => !prior.includes(square === move.to ? move.from : square));
    if (fresh.some(square => VALUE[after.get(square).type] < VALUE[target.type] ||
        !after.isAttacked(target.square, target.color))) threats++;
  }
  const mate = threatsAfterPass?.some(san => san.endsWith('#')) ?? false;
  // An ignored loose pawn alone is weak evidence of a trap. Require a new
  // attack on an enemy piece, as in the Evans Gambit.
  const offer = sacrifice?.net ?? (pawnTakes && threats ? VALUE.p : 0);
  return { offer, targetSquare: sacrifice?.square, pawnTakes, fork: threats >= 2, mate };
}

export function trickyMotif(move, previousMove, reply, idea, bestIdea) {
  const advance = (move.to[1] - move.from[1]) * (move.color === 'w' ? 1 : -1);
  if (!move.captured && advance < 0) return 0;
  if (move.captured && typeof previousMove === 'string' && move.to === previousMove.slice(2, 4)) return 0;

  // Approximate surprise by favoring a quiet threat or a tempting capture
  // the opponent should decline. A routine accepted pawn trade is not bait.
  const declined = typeof reply === 'string' && (idea.pawnTakes
    ? !idea.pawnTakes.includes(reply) : reply.slice(2, 4) !== (idea.targetSquare ?? move.to));
  const offer = idea.offer >= VALUE.p && bestIdea.offer < VALUE.p && (idea.offer > VALUE.p || declined);
  const fork = idea.fork && !bestIdea.fork;
  const mate = idea.mate && !bestIdea.mate;
  if (!offer && !fork && !mate) return 0;
  const quiet = !move.captured && !move.san.endsWith('+');
  return 4 * mate + 3 * fork + 2 * offer + Number(offer && declined) + Number(quiet);
}

// A preparatory move is speculative. Verify the first reply and next move
// in the engine line, but never label the preparation itself Brilliant.
export function preparesSacrifice(move, pv) {
  const game = new Chess(move.after);
  try {
    for (const uci of [pv[1], pv[2]]) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false;
      const next = game.move(uci);
      if (next.lan !== uci) return false;
      if (next.color === move.color) {
        return !!pieceSacrifice(next);
      }
    }
  } catch {
    // An incomplete or stale PV is not evidence of a sacrifice.
  }
  return false;
}
