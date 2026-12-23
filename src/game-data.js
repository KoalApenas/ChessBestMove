import { Chess, DEFAULT_POSITION } from 'chess.js';

const LIST = 'wc-simple-move-list, wc-move-list, .play-controller-moveList, .move-list';
const MODAL = '.game-over-modal-header-component, .game-over-modal-title-component, .game-over-header-component';
const SCORE = /(?<![\p{L}\p{N}/])(?:1\s*[-–—]\s*0|0\s*[-–—]\s*1|(?:½|1\/2)\s*[-–—]\s*(?:½|1\/2))(?![\p{L}\p{N}/])/u;
const visible = node => node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
const owner = node => node.closest('[data-game-id]')?.dataset.gameId;

// A draw score is also used when an unplayed game is aborted. Only an
// explicit result label can distinguish that case from an ordinary draw.
export function abortVisible(gameId) {
  const labels = document.querySelectorAll(MODAL + ', .game-info-tab-result, .game-info-tab-reason');
  for (const node of labels) {
    const id = owner(node);
    if ((id && id !== gameId) || !visible(node)) continue;
    if (/\b(?:partida abortada|jogo abortado|game aborted|aborted game)\b/i.test(node.textContent.replace(/\s+/g, ' '))) return true;
  }
  return false;
}

// Both the old game and the incoming one may be mounted during navigation.
// Prefer the matching game, then a populated list over an empty placeholder.
function activeList(gameId) {
  const scope = document.getElementById('board-layout-sidebar') ?? document;
  let best = null, priority = -1;
  const candidates = scope.querySelectorAll(LIST);
  for (const list of candidates) {
    const id = owner(list);
    if (gameId && id && id !== gameId) continue;
    if (candidates.length > 1 && list.querySelector(LIST)) continue;
    const ply = list.querySelector('.main-line-ply, [data-ply]');
    // A display:contents wrapper can have visible children but no box.
    if (!visible(list) && !(ply && visible(ply))) continue;
    const rank = (gameId && id === gameId ? 2 : 0) + Number(!!ply);
    if (rank > priority) {
      priority = rank;
      best = list;
    }
  }
  return best;
}

export function resultVisible(gameId) {
  const result = document.querySelectorAll(MODAL + ', .game-info-tab-result, .game-result, .result-row');
  let list;
  for (const node of result) {
    const id = owner(node);
    if ((gameId && id && id !== gameId) || !visible(node)) continue;
    const text = node.textContent.trim();
    if (!text) continue;
    // The game's final dialog can be rendered outside the sidebar.
    if (node.matches(MODAL)) return true;
    if (!SCORE.test(text)) continue;
    if (node.matches('.game-info-tab-result')) {
      const sidebar = document.getElementById('board-layout-sidebar');
      if (!sidebar || sidebar.contains(node)) return true;
    } else {
      if (list === undefined) list = activeList(gameId);
      if (list?.contains(node)) return true;
    }
  }
  return false;
}

export function historyPlies(gameId) {
  const list = activeList(gameId);
  if (!list) return [];
  const plies = list.querySelectorAll('.main-line-ply');
  return [...(plies.length ? plies : list.querySelectorAll('[data-ply]'))];
}

export function historyMoves(plies) {
  return plies.map(node => {
    const icon = node.querySelector('[data-figurine]')?.getAttribute('data-figurine');
    const text = (node.querySelector('.node-highlight-content') ?? node).textContent;
    const san = text.trim().replace(/[!?\s]/g, '').replace(/0/g, 'O');
    return (icon && !san.startsWith(icon) ? icon : '') + san;
  });
}

export function replayMoves(moves, pt = false, placement = null) {
  if (!moves.length || moves.length > 4096) return null;
  const game = new Chess();
  // An archive can be open at any ply, including the starting position.
  let matchesBoard = !placement || DEFAULT_POSITION.startsWith(placement + ' ');
  const result = [];
  const pieces = { R: 'K', D: 'Q', T: 'R', C: 'N' };
  try {
    for (const san of moves) {
      const move = pt ? san.replace(/^([RDTC])|(?<==)([DTC])/g, piece => pieces[piece]) : san;
      const played = game.move(move);
      result.push(played.lan);
      matchesBoard ||= played.after.startsWith(placement + ' ');
    }
  } catch {
    return null;
  }
  return matchesBoard ? { startFen: DEFAULT_POSITION, moves: result, fen: game.fen(), terminal: finalBoard(game) } : null;
}

// During SPA navigation the old, longer score sheet may still be mounted
// when the new URL arrives. The current legal line takes priority regardless
// of length. Reuse timestamps only if every ply agrees.
export function completedGame(moves, placement, tracked, previous) {
  if (!moves.length) return previous ?? (tracked?.moves.length ? tracked : null);
  const replay = replayMoves(moves, false, placement) ?? replayMoves(moves, true, placement);
  if (!replay) return null;
  return [tracked, previous].find(game => game?.moves.length === replay.moves.length &&
    game.moves.every((uci, index) => uci === replay.moves[index])) ?? replay;
}

// Claimable draws need a result from the site. Players can keep playing.
const finalBoard = game => game.isCheckmate() || game.isStalemate() || game.isInsufficientMaterial();

// Retain a verified sequence while the move list is unmounted. Never infer
// unseen moves by guessing a side to play or by matching only the last piece.
export class GameHistory {
  record = null;

  capture(placement, moves) {
    const previous = this.record;
    const matches = data => data && data.fen.split(' ')[0] === placement;
    const append = (lan, fen, terminal) => {
      const next = { startFen: previous.startFen, moves: [...previous.moves, lan], fen, terminal };
      if (previous.times) next.times = [...previous.times, null];
      return this.record = next;
    };
    // Normal play appends a single ply. Verify that move and the board
    // before falling back to a full replay after a jump or takeback.
    if (previous && moves.length === previous.moves.length + 1 && placement) {
      const game = new Chess(previous.fen);
      try {
        const move = game.move(moves.at(-1));
        if (game.fen().split(' ')[0] === placement) {
          return append(move.lan, game.fen(), finalBoard(game));
        }
      } catch {
        // The complete history can include localized piece initials.
      }
    }
    if (moves.length && (!matches(previous) || moves.length !== previous.moves.length)) {
      const replay = replayMoves(moves);
      if (matches(replay)) return this.record = replay;
      const localized = replayMoves(moves, true);
      if (matches(localized)) return this.record = localized;
    }
    if (matches(previous)) return previous;
    if (placement === DEFAULT_POSITION.split(' ')[0]) {
      return this.record = { startFen: DEFAULT_POSITION, moves: [], fen: DEFAULT_POSITION, terminal: false };
    }
    if (!previous || !placement) return null;
    const move = new Chess(previous.fen).moves({ verbose: true }).find(m => m.after.split(' ')[0] === placement);
    if (!move) return null;
    return append(move.lan, move.after, finalBoard(new Chess(move.after)));
  }
}
