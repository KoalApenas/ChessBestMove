import { Chess } from 'chess.js';
import { brilliantCandidate, expectedPoints, MATE, ordinaryCategory } from './grading.js';
import { pieceSacrifice } from './sacrifice.js';
import { inspectMove, preparesSacrifice, trickyMotif } from './tactics.js';

export const ONLINE_DEPTH = 13;

// Reuse static evidence across iterative deepening. Scores, the opponent's
// previous move and the current PV are reconsidered for every engine batch.
let last;
function position(fen) {
  if (last?.fen === fen) return last;
  const chess = new Chess(fen);
  const moves = chess.isGameOver() ? [] : chess.moves({ verbose: true });
  const legal = new Map(moves.map(move => [move.lan, move]));
  const ideas = new Map();
  const offers = new Map();
  const setups = new Map();
  last = {
    fen, legal,
    idea(uci) {
      if (!ideas.has(uci)) ideas.set(uci, inspectMove(legal.get(uci)));
      return ideas.get(uci);
    },
    offer(uci) {
      if (!offers.has(uci)) offers.set(uci, pieceSacrifice(legal.get(uci)));
      return offers.get(uci);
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
  const before = expectedPoints(top.score);
  const result = expectedPoints(line.score);
  const loss = before - result;
  // The training board has no player rating. Use the neutral review scale.
  // Avoid large material drops even when scores saturate in a decided game.
  if (line.score <= -MATE || top.score - line.score > 150 || loss > 0.10) return 0;
  const move = board.legal.get(line.move);
  if (personality === 'tricky') {
    const grade = ordinaryCategory(loss);
    if (grade !== 'good' && grade !== 'inaccuracy') return 0;
    if ((before >= 0.64 && result < 0.60) || (before >= 0.40 && result < 0.36)) return 0;
    return trickyMotif(move, previousMove, line.pv?.[1], board.idea(line.move), board.idea(top.move));
  }

  // Only the first choice can qualify for Brilliant. A different move may
  // still be useful preparation or a stylistic offer at a modest cost.
  if (line === top && brilliantCandidate({ move, top, second, after: line.score }) &&
      board.offer(line.move)) return 3;
  if (before >= 0.72 || result < 0.45 || (before >= 0.64 && result < 0.60)) return 0;
  if (loss <= 0.05 && board.setup(line)) return 2;
  return board.offer(line.move) ? 1 : 0;
}

// Never report "worst" from a subset. A newer partial batch cannot replace
// an older, complete comparison of all legal moves at the same depth.
function worst(board, lines) {
  const depths = new Map();
  for (const line of lines) {
    const depth = line.depth ?? 0;
    if (!depths.has(depth)) depths.set(depth, new Map());
    depths.get(depth).set(line.move, line);
  }
  for (const depth of [...depths.keys()].sort((a, b) => b - a)) {
    const batch = depths.get(depth);
    if (batch.size === board.legal.size) {
      return [...batch.values()].sort((a, b) => a.score - b.score || (b.index ?? 0) - (a.index ?? 0))
        .slice(0, 2).map(line => line.move);
    }
  }
  return [];
}

function preferOnline(board, candidates, onlineMove) {
  if (!board.legal.has(onlineMove)) return false;
  const top = candidates[0];
  if (!top || top.move === onlineMove) return true;
  if (board.legal.get(top.move).san.endsWith('#')) return false;
  if (board.legal.get(onlineMove).san.endsWith('#')) return true;
  // A late one-line API response must not erase a local forced mate or
  // override an equally deep comparison of the root choices.
  if (Math.abs(top.score) >= MATE || top.depth >= ONLINE_DEPTH) return false;
  const remote = candidates.find(line => line.move === onlineMove);
  return !remote || (remote.score > -MATE && expectedPoints(top.score) - expectedPoints(remote.score) <= 0.10);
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
  const valid = (lines ?? []).filter(line => board.legal.has(line?.move) && Number.isFinite(line.score));
  if (personality === 'noob') return worst(board, valid);
  const byMove = new Map();
  for (const line of valid) {
    const old = byMove.get(line.move);
    if (!old || (line.depth ?? 0) >= (old.depth ?? 0)) byMove.set(line.move, line);
  }
  const candidates = [...byMove.values()].sort((a, b) => b.score - a.score || (a.index ?? 0) - (b.index ?? 0));

  const styled = personality === 'sacrifice' || personality === 'tricky';
  const [top, second] = candidates;
  if (styled && second && Math.abs(top.score) < MATE) {
    const weights = new Map(candidates.map(line =>
      [line, priority(board, line, top, second, personality, previousMove)]));
    // Stable sort keeps the best engine score within each priority group.
    candidates.sort((a, b) => weights.get(b) - weights.get(a));
  }
  const result = new Set();
  if ((!styled || !candidates.length) && preferOnline(board, candidates, onlineMove)) result.add(onlineMove);
  for (const line of candidates) result.add(line.move);
  return [...result].slice(0, 2);
}
