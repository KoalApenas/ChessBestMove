import { Chess, SQUARES } from 'chess.js';
import { connectCoach } from './coach.js';
import { drawArrows } from './arrows.js';

const byId = id => document.getElementById(id);
const board = byId('board');
const game = new Chess();
const played = [];
const pieceNames = { p: 'peão', b: 'bispo', n: 'cavalo', r: 'torre', q: 'dama', k: 'rei' };
const initials = { B: 'B', N: 'C', R: 'T', Q: 'D', K: 'R' };
const descriptions = {
  default: 'Busca o melhor lance da posição.',
  sacrifice: 'Arrisca material em busca de brilhantes.',
  noob: 'Busca o pior lance da posição.',
  tricky: 'Procura ameaças e armadilhas táticas.',
};
let flipped = false;
let finished = false;
let selected = null;
let targets = [];
let suggestions = [];

function pieceIcon({ type, color }) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'piece ' + color);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', '#piece-' + type);
  svg.append(use);
  return svg;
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
    const label = piece ? pieceNames[piece.type] + (piece.color === 'w' ? ' das brancas' : ' das pretas') : 'vazia';
    cell.setAttribute('aria-label', [square, label, ...(target ? ['destino possível'] : [])].join(', '));
    cell.draggable = !finished && piece?.color === game.turn();
    const key = piece ? piece.color + piece.type : '';
    if (cell.dataset.piece !== key) {
      cell.dataset.piece = key;
      cell.replaceChildren(...(piece ? [pieceIcon(piece)] : []));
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
}

function choose(square) {
  if (finished) return;
  const move = targets.find(item => item.to === square);
  if (move?.promotion) {
    const dialog = byId('promotion');
    byId('choices').replaceChildren(...['q', 'r', 'b', 'n'].map(type => {
      const button = document.createElement('button');
      button.title = pieceNames[type];
      button.setAttribute('aria-label', pieceNames[type]);
      button.append(pieceIcon({ color: move.color, type }));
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
  if (game.isCheckmate()) return [white ? 'Pretas vencem' : 'Brancas vencem', 'Xeque-mate'];
  if (game.isStalemate()) return ['Empate', 'Rei afogado'];
  if (game.isInsufficientMaterial()) return ['Empate', 'Material insuficiente'];
  if (game.isThreefoldRepetition()) return ['Empate', 'Tripla repetição'];
  if (game.isDrawByFiftyMoves()) return ['Empate', 'Regra dos 50 lances'];
  return [white ? 'Vez das brancas' : 'Vez das pretas', game.isCheck() ? 'Xeque' : ''];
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
    cell.textContent = move.san.replace(/[KQRBN]/g, letter => initials[letter]);
    cell.title = move.from + ' → ' + move.to;
    if (index === played.length - 1) cell.classList.add('latest');
  });
  byId('empty').hidden = played.length > 0;
  const scroll = history.closest('.scroll');
  scroll.scrollTop = scroll.scrollHeight;
}

function formatSuggestion(uci) {
  if (!uci) return '';
  const promotion = uci[4] ? '=' + initials[uci[4].toUpperCase()] : '';
  return uci.slice(0, 2) + ' → ' + uci.slice(2, 4) + promotion;
}

function renderSuggestions(moves) {
  suggestions = moves;
  drawArrows(byId('arrows'), moves, flipped);
  byId('suggestions').hidden = !moves.length;
  byId('best').textContent = formatSuggestion(moves[0]);
  byId('second').textContent = formatSuggestion(moves[1]);
}

const colors = document.querySelectorAll('input[name=color]');
const coach = connectCoach(({ settings, moves, status }) => {
  byId('enabled').checked = settings.enabled;
  for (const color of colors) color.checked = color.value === settings.color;
  byId('personality').value = settings.personality;
  byId('description').textContent = descriptions[settings.personality];
  byId('status').textContent = finished ? 'Partida encerrada.' : status;
  const show = settings.enabled && settings.color === game.turn() && !finished;
  renderSuggestions(show ? moves : []);
});

function updateGame() {
  finished = game.isGameOver();
  const [turn, outcome] = result();
  byId('turn').className = finished ? '' : game.turn() === 'w' ? 'white' : 'black';
  byId('turn').textContent = turn;
  byId('outcome').textContent = outcome;
  byId('undo').disabled = !played.length;
  renderSuggestions([]);
  coach.setPosition(finished ? null : game.fen());
  select(null);
  renderHistory();
}

byId('enabled').addEventListener('change', event => coach.setSettings({ enabled: event.target.checked }));
byId('personality').addEventListener('change', event => coach.setSettings({ personality: event.target.value }));
for (const color of colors) color.addEventListener('change', () => coach.setSettings({ color: color.value }));

byId('flip').addEventListener('click', () => {
  flipped = !flipped;
  renderBoard();
  renderSuggestions(suggestions);
});
byId('undo').addEventListener('click', () => {
  game.undo();
  played.pop();
  updateGame();
});
function reset() {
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
updateGame();
