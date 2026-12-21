import { boardSelector, gameRoute, canCoach } from './access.js';
import { placementFromClasses, validGame } from './position.js';
import { GameHistory, historyPlies, historyMoves, opponentProof, resultVisible, replayMoves } from './game-data.js';
import { readSeat, reviewSeats, viewerColor, captureTimes } from './review-data.js';
import { connectCoach } from './coach.js';
import { drawArrows } from './arrows.js';
import { hideReview, showReview } from './review-prompt.js';
import { DEFAULT_POSITION } from 'chess.js';

start();

function mainBoard(route) {
  if (!route) return null;
  const boards = [...document.querySelectorAll(boardSelector(route))].filter(node => {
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

function start() {
  let board, route, history, proof, seen, flipped, frame, preferences, showing = [];
  let finished = false, review = null, seats;
  const overlay = document.createElement('div');
  overlay.id = 'chessbestmove-overlay';
  overlay.style.cssText = 'all:initial;display:block;position:fixed;pointer-events:none;z-index:9';
  const shadow = overlay.attachShadow({ mode: 'open' });
  const coach = connectCoach(({ settings, moves }) => {
    preferences = settings;
    showing = moves;
    paint();
    schedule();
  }, live);

  function live(details) {
    const current = gameRoute(location.href);
    if (!current || !board?.isConnected || finished || route?.key !== current.key) return false;
    const fresh = opponentProof(current, board, proof);
    return !!fresh && fresh.key === details?.key && fresh.opponent === details?.opponent &&
      fresh.player === details?.player && !resultVisible();
  }

  function align() {
    if (!board || !showing.length || finished || route?.key !== gameRoute(location.href)?.key) return overlay.remove();
    const { x, y, width, height } = board.getBoundingClientRect();
    Object.assign(overlay.style, {
      left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px',
    });
    if (!overlay.isConnected) document.body.append(overlay);
  }

  function paint() {
    if (!showing.length || !preferences?.enabled || !board || !live(proof)) return overlay.remove();
    drawArrows(shadow, showing, flipped, preferences.language);
    align();
  }

  const mutations = new MutationObserver(changes => {
    if (changes.some(({ target }) => !target.parentElement?.closest('.clock-component'))) schedule();
  });
  const resize = new ResizeObserver(align);
  function schedule() {
    frame ??= requestAnimationFrame(sync);
  }

  function reset() {
    proof = seen = review = null;
    seats = undefined;
    finished = false;
    history = new GameHistory();
    coach.setPosition(null);
    overlay.remove();
    hideReview();
  }

  function sync() {
    frame = null;
    const nextRoute = gameRoute(location.href);
    const current = mainBoard(nextRoute);
    if (current !== board || route?.key !== nextRoute?.key) {
      mutations.disconnect();
      resize.disconnect();
      board = current;
      route = nextRoute;
      reset();
      if (board) {
        mutations.observe(board, { subtree: true, childList: true, attributes: true,
          attributeFilter: ['id', 'class', 'fen', 'data-fen', 'orientation', 'flipped', 'data-game-id', 'data-rated'] });
        for (const region of document.querySelectorAll('#board-layout-sidebar, #board-layout-player-top, #board-layout-player-bottom, #board-layout-chessboard')) {
          mutations.observe(region, { subtree: true, childList: true, characterData: true });
        }
        resize.observe(board);
      }
    }
    if (!board || !preferences) return;
    const isFlipped = board.classList.contains('flipped') || board.getAttribute('flipped') === 'true' ||
      board.getAttribute('orientation') === 'black';
    if (flipped !== isFlipped) {
      flipped = isFlipped;
      paint();
    }

    const ended = resultVisible();
    const nodes = [...board.querySelectorAll('.piece:not(.ghost)')];
    const placement = placementFromClasses(nodes.map(piece => piece.getAttribute('class') || ''));
    const plies = historyPlies();
    const moves = historyMoves(plies);
    if (finished && route.kind === 'bot' && !ended && !moves.length && placement === DEFAULT_POSITION.split(' ')[0]) reset();
    const top = readSeat('top'), bottom = readSeat('bottom');
    seats = reviewSeats(top, bottom, flipped, seats);
    proof = opponentProof(route, board, proof, top, bottom);
    const eligible = preferences.enabled && canCoach(route, proof, preferences.unrated);
    const raw = eligible && !ended ? siteFen(board) : null;
    const signature = JSON.stringify([raw, placement, nodes.length, moves, eligible, ended, proof?.opponent, proof?.player]);
    if (seen === signature) return align();
    const record = history.capture(placement, moves);

    if (ended || record?.terminal || finished) {
      finished = true;
      coach.setPosition(null);
      overlay.remove();
      const complete = ended && moves.length > (record?.moves.length ?? 0)
        ? replayMoves(moves) ?? replayMoves(moves, true) : record;
      if (complete?.moves.length && (!review || complete.moves.length > review.moves.length)) review = complete;
      if (review) captureTimes(review, plies);
      showReview(review, route.key, () => ({
        players: seats.players, viewer: viewerColor(seats), times: captureTimes(review, historyPlies()),
      }));
      seen = signature;
      return;
    }

    let fen = null;
    if (eligible && raw && placement) {
      const game = validGame(raw);
      if (game && raw.split(' ')[0] === placement) fen = game.fen();
    } else if (eligible && placement) {
      fen = record?.fen ?? null;
    }
    // While pieces are animating or the move list lags, suspend and retry.
    seen = signature;
    coach.setPosition(fen, fen ? proof : null, fen ? record?.moves.at(-1) : undefined);
    if (record && plies.length) captureTimes(record, plies);
  }

  window.addEventListener('scroll', align, true);
  window.addEventListener('resize', schedule);
  window.addEventListener('popstate', sync);
  window.navigation?.addEventListener('currententrychange', sync);
  window.addEventListener('pagehide', reset);
  window.addEventListener('pageshow', schedule);
  // Also catch board replacements and SPA navigation without observing the
  // entire document. Normal move updates arrive via MutationObserver.
  setInterval(() => { if (board || gameRoute(location.href)) schedule(); }, 450);
}
