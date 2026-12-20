import { Chess } from 'chess.js';

const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const MATE = 90000;
const MAX_LOSS = { sacrifice: 150, tricky: 100 };

// Estimate the material offered on the destination square after one recapture.
// Check that the opponent can actually take it (pins and checks matter).
export function offeredMaterial(after, move) {
  const investment = VALUE[move.piece] - (VALUE[move.captured] ?? 0);
  if (move.piece === 'k' || investment < 100) return 0;

  const defended = after.isAttacked(move.to, move.color);
  let offer = 0;
  for (const square of after.attackers(move.to, after.turn())) {
    const cost = defended ? VALUE[after.get(square).type] : 0;
    if (investment - cost <= offer) continue;
    if (after.moves({ square }).some(san => san.includes('x' + move.to))) {
      offer = investment - cost;
    }
  }
  return offer;
}

export function tactics(after, move) {
  let threats = 0;
  let bonus = (move.captured ? 8 : 0) + (move.promotion ? 20 : 0);
  for (const target of after.board().flat()) {
    if (!target || target.color === move.color || target.type === 'p') continue;
    const attackers = after.attackers(target.square, move.color);
    const direct = attackers.includes(move.to);
    if (target.type === 'k' && attackers.length) {
      bonus += 25;
      if (!direct || attackers.length > 1) bonus += 30; // discovered or double check
    }
    if (direct && (VALUE[target.type] > VALUE[move.promotion ?? move.piece] ||
        !after.isAttacked(target.square, target.color))) threats++;
  }
  if (threats > 1) bonus += 65; // fork
  else if (threats === 1) bonus += 12;
  return bonus;
}

// Iterative deepening sends many rankings for the same board. Retain only
// that board's legal moves and static features, never a previous score or PV.
let last;
function position(fen) {
  if (last?.fen === fen) return last;
  const chess = new Chess(fen);
  const moves = chess.isGameOver() ? [] : chess.moves({ verbose: true });
  last = { fen, legal: new Map(moves.map(move => [move.lan, move])), features: new Map() };
  return last;
}

function styleBonus(board, line, personality) {
  const move = board.legal.get(line.move);
  if (!board.features.has(line.move)) {
    const after = new Chess(move.after);
    board.features.set(line.move, {
      offer: offeredMaterial(after, move),
      tactics: tactics(after, move),
    });
  }
  const { offer, tactics: tactical } = board.features.get(line.move);
  if (personality === 'sacrifice') {
    if (offer < 100) return 0;
    if (move.piece === 'p') return 35;
    return Math.min(150, 80 + offer / 4);
  }
  // A tempting capture declined by the engine is a potential trap.
  const reply = line.pv?.[1];
  const bait = offer >= 100 && typeof reply === 'string' && reply.slice(2, 4) !== move.to;
  return tactical + (bait ? 60 : 0);
}

/** Rank root moves only. Scores are centipawns from the side to move. */
export function rankMoves(fen, lines, personality, onlineMove = null) {
  if (typeof fen !== 'string' || !fen) return [];
  let board;
  try {
    board = position(fen);
  } catch {
    return [];
  }
  const byMove = new Map();
  for (const line of lines ?? []) {
    if (!board.legal.has(line?.move) || !Number.isFinite(line.score)) continue;
    const old = byMove.get(line.move);
    if (!old || (line.depth ?? 0) >= (old.depth ?? 0)) byMove.set(line.move, line);
  }
  const candidates = [...byMove.values()].sort((a, b) => b.score - a.score);
  if (personality === 'noob') return candidates.reverse().slice(0, 2).map(line => line.move);

  const limit = MAX_LOSS[personality];
  const best = candidates[0]?.score;
  if (limit && Math.abs(best) < MATE) {
    const adjusted = new Map();
    for (const line of candidates) {
      const eligible = best - line.score <= limit && line.score > -MATE;
      adjusted.set(line, line.score + (eligible ? styleBonus(board, line, personality) : 0));
    }
    candidates.sort((a, b) => adjusted.get(b) - adjusted.get(a));
  }
  const result = new Set();
  if ((!limit || !candidates.length) && board.legal.has(onlineMove)) result.add(onlineMove);
  for (const line of candidates) result.add(line.move);
  return [...result].slice(0, 2);
}
