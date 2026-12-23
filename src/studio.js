import { Chess, SQUARES } from 'chess.js';
import { connectCoach } from './coach.js';
import { drawArrows } from './arrows.js';
import { description, localize, text } from './panel-language.js';
import { showReview, hideReview } from './review-prompt.js';
import { defaults, watchSettings } from './settings.js';
import { setupPreferences } from './preferences.js';
import { pieceIcon, playEffects, stopEffects } from './board-effects.js';

const byId = id => document.getElementById(id);
const board = byId('board');
const game = new Chess();
const initialFen = game.fen();
const played = [];
const pieceNames = {
  p: ['peão', 'pawn'], b: ['bispo', 'bishop'], n: ['cavalo', 'knight'],
  r: ['torre', 'rook'], q: ['dama', 'queen'], k: ['rei', 'king'],
};
const initials = { B: 'B', N: 'C', R: 'T', Q: 'D', K: 'R' };
let flipped = false;
let finished = false;
let selected = null;
let targets = [];
let suggestions = [];

let preferences = defaults;
setupPreferences();

function squareLabel(piece) {
  if (!piece) return text('vazia', 'empty');
  const [pt, en] = pieceNames[piece.type];
  const white = piece.color === 'w';
  return text(pt + (white ? ' das brancas' : ' das pretas'), (white ? 'white ' : 'black ') + en);
}

// Keep the same 64 focusable cells when a move changes the position.
const cells = SQUARES.map((_, index) => {
  const cell = document.createElement('button');
  cell.tabIndex = index === 52 ? 0 : -1;
  cell.addEventListener('click', () => choose(cell.dataset.square));
  cell.addEventListener('focus', () => {
    board.querySelector('[tabindex="0"]').tabIndex = -1;
    cell.tabIndex = 0;
  });
  cell.addEventListener('keydown', event => {
    const offsets = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 };
    if (event.key === 'Escape') select(null);
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    const delta = offsets[event.key];
    const next = index + delta;
    if (Math.abs(delta) === 8 || Math.floor(index / 8) === Math.floor(next / 8)) {
      cells[next]?.focus();
    }
  });
  board.append(cell);
  return cell;
});

function renderBoard() {
  const lastMove = played.at(-1);
  const check = game.isCheck();
  cells.forEach((cell, index) => {
    const square = SQUARES[flipped ? 63 - index : index];
    const piece = game.get(square);
    const target = targets.find(move => move.to === square);
    const isLight = (index + Math.floor(index / 8)) % 2 === 0;
    cell.dataset.square = square;
    cell.dataset.rank = index % 8 === 0 ? square[1] : '';
    cell.dataset.file = index >= 56 ? square[0] : '';
    cell.className = isLight ? 'light' : 'dark';
    if (square === lastMove?.from || square === lastMove?.to) cell.classList.add('last');
    if (target) cell.classList.add(target.captured ? 'capture' : 'legal');
    if (check && piece?.type === 'k' && piece.color === game.turn()) cell.classList.add('check');
    cell.setAttribute('aria-pressed', square === selected);
    const label = [square, squareLabel(piece)];
    if (target) label.push(text('destino possível', 'legal destination'));
    cell.setAttribute('aria-label', label.join(', '));
    cell.draggable = !finished && piece?.color === game.turn();
    const key = piece ? piece.color + piece.type : '';
    if (cell.dataset.piece !== key || cell.dataset.set !== preferences.pieceSet) {
      cell.dataset.piece = key;
      cell.dataset.set = preferences.pieceSet;
      cell.replaceChildren(...(piece ? [pieceIcon(piece, preferences.pieceSet)] : []));
    }
  });
}

function select(square) {
  selected = square;
  targets = square ? game.moves({ square, verbose: true }) : [];
  renderBoard();
}

function play(move) {
  played.push(game.move(move));
  updateGame();
  playEffects(board, played.at(-1), preferences, dragging);
}

function choose(square) {
  if (finished) return;
  const move = targets.find(item => item.to === square);
  if (move?.promotion) {
    const dialog = byId('promotion');
    byId('choices').replaceChildren(...['q', 'r', 'b', 'n'].map(type => {
      const button = document.createElement('button');
      button.dataset.type = type;
      button.title = button.ariaLabel = text(...pieceNames[type]);
      button.append(pieceIcon({ color: move.color, type }, preferences.pieceSet));
      button.addEventListener('click', () => {
        dialog.close();
        play({ from: move.from, to: square, promotion: type });
      });
      return button;
    }));
    dialog.showModal();
  } else if (move) {
    play(move);
  } else {
    select(square !== selected && game.get(square)?.color === game.turn() ? square : null);
  }
}

let dragging = false;
board.addEventListener('dragstart', event => {
  dragging = true;
  select(event.target.dataset.square);
  event.dataTransfer.effectAllowed = 'move';
});
board.addEventListener('dragover', event => {
  if (dragging) event.preventDefault();
});
board.addEventListener('drop', event => {
  if (!dragging) return;
  event.preventDefault();
  const square = event.target.dataset.square;
  if (targets.some(move => move.to === square)) choose(square);
});
board.addEventListener('dragend', () => { dragging = false; });

function result() {
  const white = game.turn() === 'w';
  if (game.isCheckmate()) {
    return [white ? text('Pretas vencem', 'Black wins') : text('Brancas vencem', 'White wins'),
      text('Xeque-mate', 'Checkmate')];
  }
  const draw = text('Empate', 'Draw');
  if (game.isStalemate()) return [draw, text('Rei afogado', 'Stalemate')];
  if (game.isInsufficientMaterial()) return [draw, text('Material insuficiente', 'Insufficient material')];
  if (game.isThreefoldRepetition()) return [draw, text('Tripla repetição', 'Threefold repetition')];
  if (game.isDrawByFiftyMoves()) return [draw, text('Regra dos 50 lances', 'Fifty-move rule')];
  return [white ? text('Vez das brancas', 'White to move') : text('Vez das pretas', 'Black to move'),
    game.isCheck() ? text('Xeque', 'Check') : ''];
}

function renderResult() {
  const [turn, outcome] = result();
  byId('turn').className = finished ? '' : game.turn() === 'w' ? 'white' : 'black';
  byId('turn').textContent = turn;
  byId('outcome').textContent = outcome;
}

function renderHistory() {
  const history = byId('history');
  history.replaceChildren();
  played.forEach((move, index) => {
    if (index % 2 === 0) {
      const row = history.insertRow();
      row.insertCell().textContent = index / 2 + 1;
      row.insertCell();
      row.insertCell();
    }
    const cell = history.lastElementChild.cells[1 + index % 2];
    cell.textContent = text(move.san.replace(/[KQRBN]/g, letter => initials[letter]), move.san);
    cell.title = move.from + ' → ' + move.to;
    if (index === played.length - 1) cell.classList.add('latest');
  });
  byId('empty').hidden = played.length > 0;
  const scroll = history.closest('.scroll');
  scroll.scrollTop = scroll.scrollHeight;
}

function formatSuggestion(uci) {
  if (!uci) return '';
  const letter = uci[4]?.toUpperCase();
  const promotion = letter ? '=' + text(initials[letter], letter) : '';
  return uci.slice(0, 2) + ' → ' + uci.slice(2, 4) + promotion;
}

function renderSuggestions(moves) {
  suggestions = moves;
  drawArrows(byId('arrows'), moves, flipped, text('pt','en'));
  byId('suggestions').hidden = !moves.length;
  byId('best').textContent = formatSuggestion(moves[0]);
  byId('second').textContent = formatSuggestion(moves[1]);
}

const colors = document.querySelectorAll('input[name=color]');
const coach = connectCoach(({ settings, moves, status }) => {
  if (localize(settings.language)) {
    renderBoard();
    renderResult();
    renderHistory();
    for (const button of byId('choices').children) {
      button.title = button.ariaLabel = text(...pieceNames[button.dataset.type]);
    }
  }
  byId('enabled').checked = settings.enabled;
  for (const color of colors) color.checked = color.value === settings.color;
  byId('personality').value = settings.personality;
  byId('description').textContent = description(settings.personality);
  byId('status').textContent = finished ? text('Partida encerrada.', 'Game over.') : status;
  const show = settings.enabled && settings.color === game.turn() && !finished;
  renderSuggestions(show ? moves : []);
});

function updateGame() {
  const wasFinished = finished;
  finished = game.isGameOver();
  renderResult();
  byId('undo').disabled = !played.length;
  renderSuggestions([]);
  coach.setPosition(finished ? null : game.fen(), undefined, played.at(-1)?.lan);
  select(null);
  renderHistory();
  if (finished && !wasFinished) {
    const record = { startFen: initialFen, moves: played.map(move => move.lan) };
    showReview(record, 'local', () => ({ viewer: document.querySelector('input[name=color]:checked')?.value }));
  }
  if (!finished && wasFinished) hideReview();
}

byId('enabled').addEventListener('change', event => coach.setSettings({ enabled: event.target.checked }));
byId('personality').addEventListener('change', event => coach.setSettings({ personality: event.target.value }));
for (const color of colors) color.addEventListener('change', () => coach.setSettings({ color: color.value }));

byId('flip').addEventListener('click', () => {
  stopEffects(board);
  flipped = !flipped;
  renderBoard();
  renderSuggestions(suggestions);
});
byId('undo').addEventListener('click', () => {
  stopEffects(board);
  game.undo();
  played.pop();
  updateGame();
});
function reset() {
  stopEffects(board);
  if (!played.length) return select(null);
  game.reset();
  played.length = 0;
  updateGame();
}
byId('new').addEventListener('click', () => {
  if (!finished && played.length) {
    byId('confirm').returnValue = '';
    byId('confirm').showModal();
  } else {
    reset();
  }
});
byId('confirm').addEventListener('close', event => {
  if (event.target.returnValue === 'start') reset();
});
watchSettings(next => {
  if (preferences.pieceSet !== next.pieceSet || !next.animations) stopEffects(board);
  preferences = next;
  renderBoard();
});
updateGame();
