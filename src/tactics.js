import { Chess } from 'chess.js';

export const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
export const MATE = 90000;

// How much could the opponent take, net of the initial capture and one
// recapture? Generate legal captures on both sides so a pin cannot fake an
// offer or its defense. A move can also uncover or stop defending a teammate.
function materialOffer(before, move, after, replies) {
  const gain = (VALUE[move.captured] ?? 0) + (move.promotion ? VALUE[move.promotion] - VALUE.p : 0);
  let offer = 0;
  for (const san of replies) {
    const target = /x([a-h][1-8])/.exec(san)?.[1];
    if (!target) continue;
    const victim = after.get(target);
    // A capture on an empty square is en passant.
    const investment = (victim ? VALUE[victim.type] : VALUE.p) - gain;
    if (investment <= offer) continue;
    if (victim && target !== move.to) {
      if (victim.type === 'p') continue;
      const exposed = !before.isAttacked(target, after.turn());
      const abandoned = before.isAttacked(target, move.color) && !after.isAttacked(target, move.color);
      if (!exposed && !abandoned) continue;
    }
    const reply = after.move(san);
    const recapture = after.moves().some(answer => answer.includes('x' + target));
    after.undo();
    offer = Math.max(offer, investment - (recapture ? VALUE[reply.piece] : 0));
  }
  return offer;
}

// Use the same tactical evidence for live ordering and post-game labels.
export function inspectMove(move, board = fen => new Chess(fen)) {
  const before = board(move.before);
  const after = board(move.after);
  const replies = after.moves();
  if (!replies.length || after.isInsufficientMaterial() || after.isDrawByFiftyMoves()) {
    return { offer: 0, fork: false, mate: false };
  }
  const offer = materialOffer(before, move, after, replies);
  let threats = 0;
  for (const target of after.board().flat()) {
    if (!target || target.color === move.color || target.type === 'p') continue;
    const attackers = after.attackers(target.square, move.color);
    if (!attackers.length) continue;
    const direct = attackers.includes(move.to);
    const discovered = !before.isAttacked(target.square, move.color);
    const valuable = VALUE[target.type] > VALUE[move.promotion ?? move.piece];
    if ((direct || discovered) && (valuable || !after.isAttacked(target.square, target.color))) {
      threats++;
    }
  }
  // A check is not a mate threat. On a scratch board only, let the opponent
  // pass and require a legal mating continuation, including any promotion.
  let mate = false;
  if (!after.isCheck()) {
    after.setTurn(move.color);
    mate = after.moves().some(san => san.endsWith('#'));
  }
  return { offer, fork: threats >= 2, mate };
}

// Live ordering uses centipawn bands. Ratings are used only in post-game review.
export function brilliant(offer, loss, after, alternative) {
  return offer >= 150 && loss < 20 && after >= -40 && alternative < 250;
}

export function trickyWeight(move, loss, bestScore, previousMove, reply, idea, bestIdea) {
  // Only a Good move or Inaccuracy can be Tricky, never Best or a missed win.
  if (loss < 20 || loss >= 110 || Math.abs(bestScore) >= MATE ||
      (bestScore >= 160 && bestScore - loss <= 40)) return 0;
  return trickyMotif(move, previousMove, reply, idea, bestIdea);
}

export function trickyMotif(move, previousMove, reply, idea, bestIdea) {
  const advance = (move.to[1] - move.from[1]) * (move.color === 'w' ? 1 : -1);
  if (!move.captured && advance < 0) return 0;
  if (move.captured && typeof previousMove === 'string' && move.to === previousMove.slice(2, 4)) return 0;

  // Approximate surprise by favoring a quiet threat or a tempting capture
  // the opponent should decline. A routine accepted pawn trade is not bait.
  const declined = typeof reply === 'string' && reply.slice(2, 4) !== move.to;
  const offer = idea.offer >= 100 && bestIdea.offer < 100 && (idea.offer >= 150 || declined);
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
        return materialOffer(new Chess(next.before), next, game, game.moves()) >= 150;
      }
    }
  } catch {
    // An incomplete or stale PV is not evidence of a sacrifice.
  }
  return false;
}
