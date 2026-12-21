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

// A board can expose just its placement, or the first four FEN fields.
// Fill missing fields only from a legal replay of this exact position.
export function resolveBoardFen(placement, raw, replay) {
  if (!placement) return null;
  const recorded = replay?.split(' ')[0] === placement ? replay : null;
  if (!raw) return recorded;
  if (typeof raw !== 'string' || raw.length > 110) return null;
  const fields = raw.split(' ');
  if (fields[0] !== placement) return null;
  if (fields.length === 6) return validGame(raw)?.fen() ?? null;
  if (!recorded || ![1, 4].includes(fields.length)) return null;
  if (fields.length === 1) return recorded;
  const complete = raw + ' ' + recorded.split(' ').slice(4).join(' ');
  return validGame(complete)?.fen() === recorded ? recorded : null;
}

export function placementFromClasses(pieceClasses) {
  const squares = Array(64).fill('');
  for (const classes of pieceClasses) {
    const type = classes.match(/\b([wb])([prnbqk])\b/);
    const square = classes.match(/\bsquare-([1-8])([1-8])\b/);
    if (!type || !square) return null;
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
