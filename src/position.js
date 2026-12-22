import { Chess, DEFAULT_POSITION, validateFen } from 'chess.js';

// Accept only orthodox, complete positions. Never pass page-provided text
// straight through to the engine's line-based UCI protocol.
export function validGame(fen) {
  if (typeof fen !== 'string' || fen.length > 110 ||
      !/^[prnbqkPRNBQK1-8/]+ [wb] (?:-|K?Q?k?q?) (?:-|[a-h][36]) \d{1,4} [1-9]\d{0,4}$/.test(fen) ||
      !validateFen(fen).ok) return null;
  const game = new Chess(fen);
  const pieces = game.board().flat().filter(Boolean);
  for (const side of ['w', 'b']) {
    const army = pieces.filter(piece => piece.color === side);
    if (army.length > 16 || army.filter(piece => piece.type === 'p').length > 8) return null;
    const king = army.find(piece => piece.type === 'k');
    if (!king || (side !== game.turn() && game.isAttacked(king.square, game.turn()))) return null;
    const row = side === 'w' ? '1' : '8';
    const rights = game.getCastlingRights(side);
    for (const flank of ['k', 'q']) {
      if (!rights[flank]) continue;
      const rook = game.get((flank === 'k' ? 'h' : 'a') + row);
      if (king.square !== 'e' + row || rook?.type !== 'r' || rook.color !== side) return null;
    }
  }
  const ep = fen.split(' ')[3];
  if (ep !== '-') {
    const pawn = game.get(ep[0] + (ep[1] === '3' ? '4' : '5'));
    if (game.get(ep) || pawn?.type !== 'p' || pawn.color === game.turn()) return null;
  }
  return game;
}

// Complete abbreviated board data only from a legal replay. Keep line
// breaks and other control characters out of the engine's UCI protocol.
export function resolveBoardFen(placement, raw, replay) {
  if (raw != null && (typeof raw !== 'string' || raw.length > 160 || /[\r\n\u2028\u2029]/.test(raw))) return null;
  const fen = (raw ?? '').trim().replace(/[ \t\u00a0]+/g, ' ');
  const fields = fen.split(' ');
  if (fields.length === 6) {
    if (placement && fields[0] !== placement) return null;
    const normalized = validGame(fen)?.fen();
    // When individual pieces cannot be read, require two independent
    // sources to agree on the entire position, including whose turn it is.
    return normalized && (placement || normalized === replay) ? normalized : null;
  }
  if (!placement || typeof replay !== 'string' || fields.length > 5 || !replay.startsWith(placement + ' ')) return null;
  const complete = fen ? fields.concat(replay.split(' ').slice(fields.length)).join(' ') : replay;
  return validGame(complete)?.fen() === replay ? replay : null;
}

// The component can leave unused piece sprites in an element pool. Read
// only live pieces and never merge two representations of the same board.
const visibilityOptions = { checkOpacity: true, checkVisibilityCSS: true };
export function readPlacement(board) {
  for (const root of [board, board.shadowRoot]) {
    if (!root) continue;
    const pieces = [];
    for (const node of root.querySelectorAll('.piece[class*="square-"]:not(.ghost)')) {
      if (node.closest('.element-pool, [hidden]') || !node.checkVisibility(visibilityOptions)) continue;
      pieces.push(node.getAttribute('class'));
    }
    const placement = placementFromClasses(pieces, true);
    if (placement) return placement;
  }
  return null;
}

export function placementFromClasses(pieceClasses, skipHelpers = false) {
  const squares = Array(64).fill('');
  for (const classes of pieceClasses) {
    const type = classes.match(/(?:^|\s)([wb])([prnbqk])(?=\s|$)/);
    const square = classes.match(/(?:^|\s)square-([1-8])([1-8])(?=\s|$)/);
    if (!type || !square) {
      if (skipHelpers) continue;
      return null;
    }
    const index = (8 - Number(square[2])) * 8 + Number(square[1]) - 1;
    if (squares[index]) return null;
    squares[index] = type[1] === 'w' ? type[2].toUpperCase() : type[2];
  }
  if (!squares.includes('K') || !squares.includes('k')) return null;
  const rows = [];
  for (let start = 0; start < 64; start += 8) {
    rows.push(squares.slice(start, start + 8).map(piece => piece || '.')
      .join('').replace(/\.+/g, run => String(run.length)));
  }
  return rows.join('/');
}

// If the site's FEN is unavailable, reconstruct only verifiable positions.
// Don't guess turn, en passant or castling rights from the user's color.
export function recoverFen(placement, previous, moves = []) {
  if (!placement) return null;
  if (moves.length && moves.length <= 1000) {
    const replay = new Chess();
    try {
      for (const san of moves) replay.move(san);
      if (replay.fen().split(' ')[0] === placement) {
        return replay.isGameOver() ? null : replay.fen();
      }
    } catch {
      // The visible history can be incomplete during animations.
    }
  }
  if (previous?.split(' ')[0] === placement) return previous;
  if (DEFAULT_POSITION.split(' ')[0] === placement) return DEFAULT_POSITION;
  const past = validGame(previous);
  if (past) {
    const next = past.moves({ verbose: true }).find(move => move.after.split(' ')[0] === placement);
    if (next) return next.after;
  }
  return null;
}
