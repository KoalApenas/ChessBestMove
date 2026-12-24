import { Chess, SQUARES } from 'chess.js';
import { Chess as Position, castlingSide, equalsIgnoreMoves } from 'chessops/chess';
import { makeBoardFen, parseFen } from 'chessops/fen';
import { makeSan, makeSanAndPlay, parseSan } from 'chessops/san';
import { kingCastlesTo, makeSquare, makeUci, parseSquare, parseUci, roleToChar, rookCastlesTo } from 'chessops/util';
import { validGame } from './position.js';

// Shredder-FEN names the actual rooks. Keep these letters even when a
// subsequent move leaves only an orthodox rook eligible to castle.
export function is960(fen) {
  return typeof fen === 'string' && /[a-h]/i.test(fen.split(' ', 3)[2] ?? '');
}

function serialize(pos) {
  let rights = '';
  for (const color of ['white', 'black']) {
    for (const side of ['h', 'a']) {
      const rook = pos.castles.rook[color][side];
      if (rook === undefined) continue;
      const file = makeSquare(rook)[0];
      rights += color === 'white' ? file.toUpperCase() : file;
    }
  }
  // As in chess.js, only record an en passant square for a legal capture.
  const ep = pos.toSetup().epSquare;
  return [makeBoardFen(pos.board), pos.turn[0], rights || '-', ep === undefined ? '-' : makeSquare(ep),
    pos.halfmoves, pos.fullmoves].join(' ');
}

// Called at the page and storage boundaries. Never send raw input to UCI.
// The initial board may have nonstandard material, e.g. seven knights.
export function normalizeStart(fen, chess960 = false) {
  if (typeof fen !== 'string' || fen.length > 110 ||
      !/^[prnbqkPRNBQK1-8/]+ [wb] (?:-|[KQA-Hkqa-h]{1,4}) (?:-|[a-h][36]) \d{1,4} [1-9]\d{0,4}$/.test(fen)) return null;
  const fields = fen.split(' ');
  const rights = fields[2];
  if (!chess960 || rights === '-') {
    const standard = validGame(fen);
    if (standard) return standard.fen();
    if (rights === '-') return null;
  }
  // Reuse the material, king and pawn checks without assuming e/a/h files.
  fields[2] = '-';
  if (!validGame(fields.join(' '))) return null;
  const parsed = parseFen(fen);
  if (parsed.isErr) return null;
  const position = Position.fromSetup(parsed.value);
  if (position.isErr) return null;
  const pos = position.value;
  // chessops normally discards implausible rights. Reject such a record
  // instead of silently changing a missing rook, duplicate or invalid EP.
  if (pos.castles.castlingRights.size() !== rights.length || pos.epSquare !== parsed.value.epSquare) return null;
  return serialize(pos);
}

export function reviewChess(fen) {
  if (!is960(fen)) return new Chess(fen);
  return new Chess960(Position.fromSetup(parseFen(fen).unwrap()).unwrap());
}

const colors = { w:'white', b:'black' };

// Keep the same move shape as chess.js. UCI_Chess960 uses the rook square
// to distinguish castling from a normal king move to the same destination.
function describe(pos, raw, next) {
  const side = castlingSide(pos, raw);
  const piece = roleToChar(pos.board.getRole(raw.from));
  const ep = piece === 'p' && raw.to === pos.epSquare;
  const captured = !side && pos.board.getRole(raw.to);
  const move = {
    color:pos.turn[0], piece, from:makeSquare(raw.from), to:makeSquare(raw.to),
    lan:makeUci(raw), san:makeSanAndPlay(next, raw),
    before:serialize(pos), after:serialize(next),
    isEnPassant:() => ep, isKingsideCastle:() => side === 'h', isQueensideCastle:() => side === 'a',
  };
  if (side) {
    move.rookFrom = move.to;
    move.rookTo = makeSquare(rookCastlesTo(pos.turn, side));
    move.to = makeSquare(kingCastlesTo(pos.turn, side));
  }
  if (ep || captured) move.captured = ep ? 'p' : roleToChar(captured);
  if (raw.promotion) move.promotion = roleToChar(raw.promotion);
  return move;
}

// Adapter for the board, replay and tactical queries used by the reviewer.
class Chess960 {
  stack = [];
  constructor(pos) { this.pos = pos; }
  fen() { return serialize(this.pos); }
  turn() { return this.pos.turn[0]; }
  get(square) {
    const piece = this.pos.board.get(parseSquare(square));
    return piece && { color:piece.color[0], type:roleToChar(piece.role) };
  }
  board() {
    return Array.from({ length:8 }, (_, i) => SQUARES.slice(i * 8, i * 8 + 8).map(square => {
      const piece = this.get(square);
      return piece ? { square, ...piece } : null;
    }));
  }
  attackers(square, by = this.turn()) {
    return Array.from(this.pos.kingAttackers(parseSquare(square), colors[by], this.pos.board.occupied), makeSquare);
  }
  isAttacked(square, by) { return this.attackers(square, by).length > 0; }
  isCheck() { return this.pos.isCheck(); }
  isStalemate() { return this.pos.isStalemate(); }
  isCheckmate() { return this.pos.isCheckmate(); }
  isInsufficientMaterial() { return this.pos.isInsufficientMaterial(); }
  isDrawByFiftyMoves() { return this.pos.halfmoves >= 100; }
  isThreefoldRepetition() {
    let count = 1;
    for (const { pos } of this.stack) if (equalsIgnoreMoves(pos, this.pos) && ++count === 3) return true;
    return false;
  }
  isGameOver() { return this.pos.isEnd() || this.isDrawByFiftyMoves() || this.isThreefoldRepetition(); }
  setTurn(color) {
    // A hypothetical pass on a scratch board for the tactical classifier.
    if (color === this.turn() || this.isCheck()) return false;
    this.pos.epSquare = undefined;
    this.pos.turn = colors[color];
    return true;
  }
  moves({ square, verbose } = {}) {
    const pos = this.pos;
    const result = [];
    const ctx = pos.ctx();
    for (const from of pos.board[pos.turn]) {
      if (square && makeSquare(from) !== square) continue;
      for (const to of pos.dests(from, ctx)) {
        const promotes = pos.board.pawn.has(from) && (to < 8 || to >= 56);
        for (const promotion of promotes ? ['queen','rook','bishop','knight'] : [undefined]) {
          const raw = { from, to, promotion };
          result.push(verbose ? describe(pos, raw, pos.clone()) : makeSan(pos, raw));
        }
      }
    }
    return result;
  }
  move(input) {
    const pos = this.pos;
    const text = typeof input === 'string' ? input : input.from + input.to + (input.promotion ?? '');
    const uci = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(text);
    const raw = uci ? parseUci(text) : parseSan(pos, text.replaceAll('0','O'));
    if (!raw || !pos.dests(raw.from).has(raw.to) || !pos.isLegal(raw) ||
        (!uci && castlingSide(pos, raw) && !/^[O0]-/.test(text))) throw new Error('Illegal Chess960 move');
    const next = pos.clone();
    const move = describe(pos, raw, next);
    this.stack.push({ pos, move });
    this.pos = next;
    return move;
  }
  undo() {
    const entry = this.stack.pop();
    if (!entry) return null;
    this.pos = entry.pos;
    return entry.move;
  }
}
