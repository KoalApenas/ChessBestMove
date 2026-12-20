import { Chess, DEFAULT_POSITION } from 'chess.js';
import { normalizeFriend } from './settings.js';
import { parseRating } from './access.js';

const player = side => {
  const region = document.querySelector('#board-layout-player-' + side);
  const name = region?.querySelector('.cc-user-username-component, .user-username-component, [data-username]');
  if (!name) return '';
  return normalizeFriend(name.getAttribute('data-username') || name.textContent);
};

const visible = node => node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible';

const panelGames = new WeakMap();

export function ratingEvidence(route) {
  const rows = [];
  for (const panel of document.querySelectorAll('.game-info-tab-component')) {
    if (!visible(panel)) continue;
    // Navigation may update the URL before the old game's sidebar unmounts.
    if (panelGames.has(panel) && panelGames.get(panel) !== route.key) return true;
    panelGames.set(panel, route.key);
    for (const field of panel.querySelectorAll('div, li, p')) {
      if (!visible(field) || field.children.length && field.querySelector('div, li, p')) continue;
      const rated = parseRating(field.textContent);
      if (rated !== null) rows.push(rated);
    }
    // An open but incomplete Info panel invalidates a previous confirmation.
    if (!rows.length) return true;
  }
  return rows.length ? rows.some(Boolean) : null;
}

// Chess.com unmounts Info while Moves is open. A confirmation is valid only
// for this board, this game ID and the same two players. A new session starts
// with no rating evidence, regardless of the previous game.
export function opponentProof(route, board, last) {
  if (route.kind === 'bot') return { kind: 'bot', key: route.key };
  if (route.kind === 'computer') return null;
  const top = player('top'), bottom = player('bottom');
  if (!top || !bottom || top === bottom) return null;
  if (board.dataset.gameId && board.dataset.gameId !== route.id) return null;
  if (board.dataset.rated && board.dataset.rated !== 'false') return null;
  const same = last?.key === route.key && top === last.opponent && bottom === last.player;
  const rated = ratingEvidence(route);
  if (rated !== false && !(rated === null && same && last.rated === false)) return null;
  return { kind: 'friend', key: route.key, opponent: top, player: bottom, rated: false };
}

export function resultVisible() {
  const result = document.querySelectorAll(
    '.game-over-modal-header-component, .game-over-modal-title-component, .game-info-tab-result, ' +
    '.move-list .game-result, .move-list .result-row, .game-over-header-component'
  );
  return [...result].some(node => {
    if (!visible(node)) return false;
    const text = node.textContent.trim();
    if (node.matches('.game-over-modal-header-component, .game-over-modal-title-component, .game-over-header-component')) {
      return !!text;
    }
    return /(?:1\s*[-–]\s*0|0\s*[-–]\s*1|(?:½|1\/2)\s*[-–]\s*(?:½|1\/2))/.test(text);
  });
}

export function historyMoves() {
  const list = document.querySelector('wc-simple-move-list, wc-move-list, .play-controller-moveList');
  if (!list) return [];
  const plies = list.querySelectorAll('.main-line-ply');
  return [...(plies.length ? plies : list.querySelectorAll('[data-ply]'))].map(node => {
    const icon = node.querySelector('[data-figurine]')?.getAttribute('data-figurine');
    const text = (node.querySelector('.node-highlight-content') ?? node).textContent;
    const san = text.trim().replace(/[!?\s]/g, '').replace(/0/g, 'O');
    return (icon && !san.startsWith(icon) ? icon : '') + san;
  });
}

export function replayMoves(moves, pt = false) {
  if (!moves.length || moves.length > 4096) return null;
  const game = new Chess();
  const result = [];
  const pieces = { R: 'K', D: 'Q', T: 'R', C: 'N' };
  try {
    for (const san of moves) {
      const move = pt ? san.replace(/^([RDTC])|(?<==)([DTC])/g, piece => pieces[piece]) : san;
      result.push(game.move(move).lan);
    }
  } catch {
    return null;
  }
  return { startFen: DEFAULT_POSITION, moves: result, fen: game.fen(), terminal: finalBoard(game) };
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
    // Normal play appends a single ply. Verify that move and the board
    // before falling back to a full replay after a jump or takeback.
    if (previous && moves.length === previous.moves.length + 1 && placement) {
      const game = new Chess(previous.fen);
      try {
        const move = game.move(moves.at(-1));
        if (game.fen().split(' ')[0] === placement) {
          return this.record = {
            startFen: previous.startFen, moves: [...previous.moves, move.lan],
            fen: game.fen(), terminal: finalBoard(game),
          };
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
    return this.record = {
      startFen: previous.startFen, moves: [...previous.moves, move.lan],
      fen: move.after, terminal: finalBoard(new Chess(move.after)),
    };
  }
}
