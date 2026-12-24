import { arrowGeometry, center } from './arrows.js';
import { pieceIcon, stopEffects } from './board-effects.js';

function annotation(from, to, color, flipped) {
  const start = center(from, flipped);
  const ns = 'http://www.w3.org/2000/svg';
  const shape = document.createElementNS(ns, from === to ? 'circle' : 'path');
  shape.dataset.annotation = from + to;
  shape.setAttribute('opacity', '.72');
  if (from === to) {
    const [x, y] = start;
    shape.setAttribute('cx', x);
    shape.setAttribute('cy', y);
    shape.setAttribute('r', 42);
    shape.setAttribute('stroke', color);
    shape.setAttribute('stroke-width', 11);
    shape.setAttribute('fill', 'none');
  } else {
    const { d, transform } = arrowGeometry(start, center(to, flipped), { manual:true });
    shape.setAttribute('transform', transform);
    shape.setAttribute('d', d);
    shape.setAttribute('stroke', '#432709');
    shape.setAttribute('stroke-width', 1.6);
    shape.setAttribute('fill', color);
  }
  return shape;
}

const pieceNames = {
  q: ['Dama', 'Queen'], r: ['Torre', 'Rook'], b: ['Bispo', 'Bishop'], n: ['Cavalo', 'Knight'],
  p: ['Peão', 'Pawn'], k: ['Rei', 'King'],
};

// All gestures belong to the extension's review board. No events are sent
// to the site. Selection and annotations use algebraic squares even on flip.
export function reviewInput({ board, cells, onMove, pause, settings, text }) {
  const marks = document.getElementById('annotations');
  const dialog = document.getElementById('promotion');
  const choices = document.getElementById('choices');
  const drawings = new Map();
  let game, flipped, selected, targets = [], gesture;
  const at = name => board.querySelector('[data-square="' + name + '"]');
  const squareAt = event => document.elementFromPoint(event.clientX, event.clientY)?.closest('#board [data-square]')?.dataset.square;
  const canMove = name => name && game.get(name)?.color === game.turn() && !game.isGameOver();
  // A Chess960 king may step to g1 or castle to g1 from the same
  // position. Selecting the friendly rook identifies the castle.
  const targetAt = square => targets.find(move => (move.rookFrom ?? move.to) === square);
  function draw() {
    marks.replaceChildren();
    for (const { from, to, color } of drawings.values()) marks.append(annotation(from, to, color, flipped));
    if (gesture?.right && gesture.to) marks.append(annotation(gesture.from, gesture.to, gesture.color, flipped));
  }
  function select(name) {
    selected = name;
    targets = name ? game.moves({ square:name, verbose:true }) : [];
    board.toggleAttribute('data-selecting', !!name);
    for (const cell of cells) {
      const square = cell.dataset.square;
      const move = targetAt(square);
      cell.classList.toggle('legal', !!move && !move.captured);
      cell.classList.toggle('capture', !!move?.captured);
      cell.classList.toggle('castle-target', !!move?.rookFrom);
      cell.setAttribute('aria-pressed', name === square);
      const piece = game.get(square);
      const label = piece ? text(...pieceNames[piece.type]) + ' · ' +
        (piece.color === 'w' ? text('Brancas','White') : text('Pretas','Black')) : '';
      const action = move?.rookFrom ? text('Roque','Castle') : move && text('Destino possível','Legal destination');
      cell.ariaLabel = [square, label, action].filter(Boolean).join(', ');
    }
  }
  function resetDrag() {
    if (gesture?.piece) {
      gesture.piece.classList.remove('dragging');
      gesture.piece.style.removeProperty('transform');
    }
    gesture = null;
    board.querySelector('.hover-target')?.classList.remove('hover-target');
  }
  function clear() {
    resetDrag();
    select(null);
    drawings.clear();
    draw();
  }
  function choose(square, dropped = false) {
    const move = targetAt(square);
    if (!move) return select(square !== selected && canMove(square) ? square : null);
    select(null);
    if (!move.promotion) return onMove(move.lan, dropped);
    choices.replaceChildren(...['q','r','b','n'].map(type => {
      const button = document.createElement('button');
      button.dataset.type = type;
      button.title = button.ariaLabel = text(...pieceNames[type]);
      button.append(pieceIcon({ color:move.color, type }, settings().pieceSet));
      button.addEventListener('click', () => {
        dialog.close();
        onMove(move.from + move.to + type, dropped);
      });
      return button;
    }));
    dialog.showModal();
  }

  board.addEventListener('contextmenu', event => event.preventDefault());
  board.addEventListener('pointerdown', event => {
    const from = event.target.closest('[data-square]')?.dataset.square;
    if (!game || !from || gesture || ![0,2].includes(event.button)) return;
    event.preventDefault();
    pause();
    stopEffects(board);
    const right = event.button === 2;
    board.setPointerCapture(event.pointerId);
    const color = event.shiftKey ? '#ee5755' : event.ctrlKey ? '#36a6ff' : event.altKey ? '#65bb45' : '#ffac27';
    gesture = { id:event.pointerId, right, from, to:from, color, x:event.clientX, y:event.clientY };
    if (right) {
      select(null);
      return draw();
    }
    drawings.clear();
    draw();
    if (canMove(from) && !targetAt(from)?.rookFrom) {
      gesture.piece = at(from).querySelector('.piece');
      gesture.deselect = selected === from;
      select(from);
    }
  });
  board.addEventListener('pointermove', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const to = squareAt(event);
    if (gesture.right) {
      if (to !== gesture.to) {
        gesture.to = to;
        draw();
      }
      return;
    }
    if (!gesture.piece) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (!gesture.dragging && Math.hypot(dx, dy) < 5) return;
    gesture.dragging = true;
    gesture.piece.classList.add('dragging');
    gesture.piece.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(1.09)';
    if (to !== gesture.to) {
      board.querySelector('.hover-target')?.classList.remove('hover-target');
      if (targetAt(to)) at(to).classList.add('hover-target');
      gesture.to = to;
    }
  });
  board.addEventListener('pointerup', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const { from, right, color, piece, dragging, deselect } = gesture;
    const to = squareAt(event);
    resetDrag();
    if (right) {
      if (to) {
        const key = from + to;
        if (drawings.get(key)?.color === color) drawings.delete(key);
        else drawings.set(key, { from, to, color });
      }
      draw();
    } else if (!to) select(null);
    else if (piece && to === from) {
      if (deselect) select(null);
    } else if (!piece || targetAt(to)) choose(to, !!dragging);
    else select(null);
  });
  board.addEventListener('lostpointercapture', () => { if (gesture) clear(); });
  board.addEventListener('click', event => {
    if (event.detail !== 0) return;
    const square = event.target.closest('[data-square]')?.dataset.square;
    if (!square) return;
    pause();
    drawings.clear();
    draw();
    choose(square);
  });
  cells.forEach((cell, index) => {
    cell.tabIndex = index === 52 ? 0 : -1;
    cell.addEventListener('focus', () => {
      board.querySelector('[tabindex="0"]').tabIndex = -1;
      cell.tabIndex = 0;
    });
    cell.addEventListener('keydown', event => {
      const delta = { ArrowUp:-8, ArrowDown:8, ArrowLeft:-1, ArrowRight:1 }[event.key];
      if (!delta) return;
      event.stopPropagation();
      event.preventDefault();
      const next = index + delta;
      if (Math.abs(delta) === 8 || Math.floor(index / 8) === Math.floor(next / 8)) cells[next]?.focus();
    });
  });
  return {
    update(position, orientation) {
      const moved = !game || game.fen() !== position.fen();
      game = position;
      if (moved || flipped !== orientation) {
        resetDrag();
        selected = null;
        if (moved) drawings.clear();
        if (dialog.open) dialog.close();
      }
      flipped = orientation;
      select(selected);
      draw();
    },
    clear() {
      const hadInput = !!(selected || drawings.size || gesture);
      clear();
      return hadInput;
    },
  };
}
