import { Chess, DEFAULT_POSITION } from 'chess.js';
import { normalizeStart, reviewChess } from './review-chess.js';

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
    const content = node.querySelector('.node-highlight-content') ?? node;
    const san = content.textContent.replace(/[!?\s]/g, '').replace(/0/g, 'O');
    const figure = node.querySelector('[data-figurine]');
    const piece = figure?.getAttribute('data-figurine');
    if (!piece || san.startsWith(piece)) return san;

    // The icon comes after the square on promotion. Some renderings omit
    // the equals sign, so distinguish c1=Q+ from Qc1+ by the icon's position.
    const end = /^((?:[a-h]x)?[a-h][18])(=?)([QRBNDTC]?)([+#]?)$/.exec(san);
    if (end && /^[QRBNDTC]$/.test(piece)) {
      const [, square, equals, written, check] = end;
      if (equals || written === piece || followsSquare(node, figure)) {
        return square + '=' + (written || piece) + check;
      }
    }
    return piece + san;
  });
}

function followsSquare(node, figure) {
  for (let part = figure; part && part !== node; part = part.parentNode) {
    for (let prev = part.previousSibling; prev; prev = prev.previousSibling) {
      const text = prev.textContent?.trim();
      if (text) return /[a-h][18]$/.test(text);
    }
  }
  return false;
}

const pieces = { R: 'K', D: 'Q', T: 'R', C: 'N' };
function normalizeMove(san, pt = false) {
  // Chess.com mixes English figurines (R = rook) with localized promotion
  // text (c1=D+). Translate the suffix independently of the piece prefix.
  const move = san.replace(/=([DTC])(?=[+#]?$)/, (_, piece) => '=' + pieces[piece]);
  return pt ? move.replace(/^[RDTC]/, piece => pieces[piece]) : move;
}

export function replayMoves(moves, pt = false, placement = null, diagnostic, startFen = DEFAULT_POSITION) {
  if (!moves.length || moves.length > 4096) return null;
  if (startFen !== DEFAULT_POSITION) startFen = normalizeStart(startFen);
  if (!startFen) {
    if (diagnostic) diagnostic.reason = 'invalid-setup';
    return null;
  }
  const game = reviewChess(startFen);
  // An archive can be open at any ply, including the starting position.
  let matchesBoard = !placement || startFen.startsWith(placement + ' ');
  const result = [];
  try {
    for (const san of moves) {
      const played = game.move(normalizeMove(san, pt));
      result.push(played.lan);
      matchesBoard ||= played.after.startsWith(placement + ' ');
    }
  } catch {
    // Keep the most informative failure across both notation attempts.
    if (diagnostic && diagnostic.reason !== 'board-mismatch' && result.length >= (diagnostic.ply ?? 0)) {
      diagnostic.reason = 'invalid-move';
      diagnostic.ply = result.length + 1;
    }
    return null;
  }
  if (!matchesBoard) {
    if (diagnostic) {
      diagnostic.reason = 'board-mismatch';
      delete diagnostic.ply;
    }
    return null;
  }
  if (diagnostic) {
    diagnostic.reason = 'ok';
    diagnostic.source = pt ? 'localized' : moves.some(san => /=[DTC]/.test(san)) ? 'mixed' : 'standard';
    delete diagnostic.ply;
  }
  return { startFen, moves: result, fen: game.fen(), terminal: finalBoard(game) };
}

// During SPA navigation the old, longer score sheet may still be mounted
// when the new URL arrives. The current legal line takes priority regardless
// of length. Reuse timestamps only if every ply agrees.
export function completedGame(moves, placement, tracked, previous, diagnostic, startFen = DEFAULT_POSITION) {
  if (!moves.length) {
    const game = [previous, tracked].find(entry => entry?.moves.length && entry.startFen === startFen) ?? null;
    if (diagnostic) Object.assign(diagnostic, { source: game ? 'tracked' : 'unknown',
      reason: game ? 'ok' : 'missing-list', count: game?.moves.length ?? 0 });
    return game;
  }
  if (diagnostic) {
    diagnostic.count = moves.length;
    if (moves.length > 4096) diagnostic.reason = 'too-long';
    diagnostic.promotions = moves.filter(san => san.includes('=')).length;
    diagnostic.localized = moves.filter(san => /^[DTC]|=[DTC]/.test(san)).length;
    diagnostic.checks = moves.filter(san => /[+#]$/.test(san)).length;
  }
  const replay = replayMoves(moves, false, placement, diagnostic, startFen) ??
    replayMoves(moves, true, placement, diagnostic, startFen);
  if (!replay) return null;
  return [tracked, previous].find(game => game?.startFen === replay.startFen && game.moves.length === replay.moves.length &&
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
        const move = game.move(normalizeMove(moves.at(-1)));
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
