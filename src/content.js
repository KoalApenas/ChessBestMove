import { isBotPage } from './access.js';
import { placementFromClasses, recoverFen, validGame } from './position.js';
import { connectCoach } from './coach.js';
import { drawArrows } from './arrows.js';

if (isBotPage(location.href)) start();

function mainBoard() {
  const boards = [...document.querySelectorAll('wc-chess-board#board-play-computer')].filter(node => {
    const rect = node.getBoundingClientRect();
    return rect.width >= 160 && Math.abs(rect.width - rect.height) < 5 &&
      getComputedStyle(node).visibility === 'visible';
  });
  return boards.length === 1 ? boards[0] : null;
}

function siteFen(board) {
  let value;
  const receive = event => { value = event.detail; };
  board.addEventListener('cbm-board', receive, { once: true });
  board.dispatchEvent(new Event('cbm-read-board', { bubbles: true }));
  board.removeEventListener('cbm-board', receive);
  return typeof value === 'string' ? value : board.getAttribute('fen') || board.getAttribute('data-fen');
}

function historyMoves() {
  const list = document.querySelector('wc-simple-move-list, wc-move-list, .play-controller-moveList');
  if (!list) return [];
  return [...list.querySelectorAll('.main-line-ply, [data-ply]')].map(node => {
    const icon = node.querySelector('[data-figurine]')?.getAttribute('data-figurine');
    const text = (node.querySelector('.node-highlight-content') ?? node).textContent;
    return (icon || '') + text.trim().replace(/[!?\s]/g, '');
  });
}

function start() {
  let board, previous, seen, flipped, frame, enabled = false, showing = [];
  const overlay = document.createElement('div');
  overlay.id = 'chessbestmove-overlay';
  overlay.style.cssText = 'all:initial;display:block;position:fixed;pointer-events:none;z-index:9';
  const shadow = overlay.attachShadow({ mode: 'open' });
  const coach = connectCoach(({ settings, moves }) => {
    enabled = settings.enabled;
    showing = moves;
    paint();
    schedule();
  });

  function align() {
    if (!board || !showing.length || !isBotPage(location.href)) return overlay.remove();
    const { x, y, width, height } = board.getBoundingClientRect();
    Object.assign(overlay.style, {
      left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px',
    });
    if (!overlay.isConnected) document.body.append(overlay);
  }

  function paint() {
    if (!showing.length || !enabled || !board || !isBotPage(location.href)) return overlay.remove();
    drawArrows(shadow, showing, flipped);
    align();
  }

  const mutations = new MutationObserver(schedule);
  const resize = new ResizeObserver(align);
  function schedule() {
    frame ??= requestAnimationFrame(sync);
  }

  function sync() {
    frame = null;
    const current = enabled && isBotPage(location.href) ? mainBoard() : null;
    if (current !== board) {
      mutations.disconnect();
      resize.disconnect();
      board = current;
      previous = seen = null;
      coach.setPosition(null);
      overlay.remove();
      if (board) {
        mutations.observe(board, { subtree: true, childList: true, attributes: true,
          attributeFilter: ['id', 'class', 'fen', 'data-fen', 'orientation', 'flipped'] });
        resize.observe(board);
      }
    }
    if (!board) return;
    const isFlipped = board.classList.contains('flipped') || board.getAttribute('flipped') === 'true' ||
      board.getAttribute('orientation') === 'black';
    if (flipped !== isFlipped) {
      flipped = isFlipped;
      paint();
    }
    const raw = siteFen(board);
    const nodes = [...board.querySelectorAll('.piece:not(.ghost)')];
    const placement = placementFromClasses(nodes.map(piece => piece.getAttribute('class') || ''));
    const moves = raw ? [] : historyMoves();
    const signature = JSON.stringify([raw, placement, nodes.length, moves]);
    if (seen === signature) return align();
    let fen = null;
    if (raw && placement) {
      const game = validGame(raw);
      if (game && raw.split(' ')[0] === placement) fen = game.fen();
    } else if (placement) {
      fen = recoverFen(placement, previous, moves);
    }
    // While pieces are animating or the move list lags, suspend and retry.
    seen = fen ? signature : null;
    if (fen) previous = fen;
    coach.setPosition(fen);
  }

  window.addEventListener('scroll', align, true);
  window.addEventListener('resize', schedule);
  window.addEventListener('popstate', sync);
  window.navigation?.addEventListener('currententrychange', sync);
  window.addEventListener('pagehide', () => {
    seen = null;
    coach.setPosition(null);
    overlay.remove();
  });
  window.addEventListener('pageshow', schedule);
  // Also catch board replacements and SPA navigation without observing the
  // entire document. Normal move updates arrive via MutationObserver.
  setInterval(() => { if (enabled || board) schedule(); }, 450);
}
