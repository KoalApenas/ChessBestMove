import { Chess } from 'chess.js';
import { MATE, brilliant, inspectMove, preparesSacrifice, trickyWeight } from './tactics.js';

// Reuse static evidence across iterative deepening. Scores, the opponent's
// previous move and the current PV are reconsidered for every engine batch.
let last;
function position(fen) {
  if (last?.fen === fen) return last;
  const chess = new Chess(fen);
  const moves = chess.isGameOver() ? [] : chess.moves({ verbose: true });
  const legal = new Map(moves.map(move => [move.lan, move]));
  const ideas = new Map();
  const setups = new Map();
  last = {
    fen, legal,
    idea(uci) {
      if (!ideas.has(uci)) ideas.set(uci, inspectMove(legal.get(uci)));
      return ideas.get(uci);
    },
    setup(line) {
      if (!Array.isArray(line.pv) || line.pv.length < 3 || line.pv[0] !== line.move) return false;
      const key = line.pv.slice(0, 3).join(' ');
      if (!setups.has(key)) setups.set(key, preparesSacrifice(legal.get(line.move), line.pv));
      return setups.get(key);
    },
  };
  return last;
}

function priority(board, line, top, second, personality, previousMove) {
  const loss = top.score - line.score;
  if (line.score <= -MATE || loss >= 110) return 0;
  if (personality === 'tricky') {
    if (loss < 20) return 0;
    return trickyWeight(board.legal.get(line.move), loss, top.score, previousMove, line.pv?.[1],
      board.idea(line.move), board.idea(top.move));
  }

  const alternative = (top === line ? second : top).score;
  if (alternative >= 250 || line.score < -60) return 0;
  const { offer } = board.idea(line.move);
  // A sound immediate piece sacrifice outranks any speculative setup. A
  // plausible but less precise offer is the last resort before normal play.
  if (brilliant(offer, loss, line.score, alternative)) return 3;
  if (line.score >= -40 && board.setup(line)) return 2;
  return offer >= 150 ? 1 : 0;
}

/** Rank root moves only. Scores are centipawns from the side to move. */
export function rankMoves(fen, lines, personality, onlineMove = null, previousMove = null) {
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

  const styled = personality === 'sacrifice' || personality === 'tricky';
  const [top, second] = candidates;
  if (styled && second && Math.abs(top.score) < MATE) {
    const weights = new Map(candidates.map(line =>
      [line, priority(board, line, top, second, personality, previousMove)]));
    // Stable sort keeps the best engine score within each priority group.
    candidates.sort((a, b) => weights.get(b) - weights.get(a));
  }
  const result = new Set();
  if ((!styled || !candidates.length) && board.legal.has(onlineMove)) result.add(onlineMove);
  for (const line of candidates) result.add(line.move);
  return [...result].slice(0, 2);
}
