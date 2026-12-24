import { boardSelector, gameRoute, canCoach, matchesGame } from './access.js';
import { readPlacement, resolveBoardFen } from './position.js';
import { GameHistory, historyPlies, historyMoves, resultVisible, abortVisible, replayMoves, completedGame } from './game-data.js';
import { readSeat, reviewSeats, viewerColor, captureTimes } from './review-data.js';
import { connectCoach } from './coach.js';
import { drawArrows } from './arrows.js';
import { hideReview, showReview } from './review-prompt.js';
import { boardSetup, readSetupDialog } from './review-setup.js';
import { DEFAULT_POSITION } from 'chess.js';

start();

function mainBoard(route) {
  if (!route) return null;
  const boards = [];
  for (const node of document.querySelectorAll(boardSelector(route))) {
    if (!matchesGame(route, node) || !node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width < 160 || Math.abs(rect.width - rect.height) > 5 || rect.bottom <= 0 ||
        rect.right <= 0 || rect.top >= innerHeight || rect.left >= innerWidth) continue;
    boards.push({ node, width: rect.width, main: !!node.closest('#board-layout-chessboard') });
  }
  // Ignore previews. If two boards are equally plausible, wait for the transition.
  boards.sort((a,b) => Number(b.main) - Number(a.main) || b.width - a.width);
  const [first, second] = boards;
  if (second && first.main === second.main && first.width - second.width < 5) return null;
  return first?.node ?? null;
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
  let board, route, history, seen, flipped, frame, preferences, showing = [];
  let finished = false, review = null, seats, lastResult, exported;
  let turn = null, side = null, phase = 'off';
  let aborted = false, openingArrows = 0;
  const overlay = document.createElement('div');
  overlay.id = 'chessbestmove-overlay';
  overlay.style.cssText = 'all:initial;display:block;position:fixed;pointer-events:none;z-index:2147483646';
  const shadow = overlay.attachShadow({ mode: 'open' });
  const coach = connectCoach(({ settings, moves, phase: next }) => {
    preferences = settings;
    phase = next;
    showing = moves;
    paint();
    schedule();
  }, live);

  function selectedColor() {
    return preferences?.autoColor ? side ?? preferences.color : preferences?.color;
  }

  // Diagnostics are tab-local. No board, player names, game URL or move history.
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== 'cbm-status' || sender.id !== chrome.runtime.id ||
        sender.url !== chrome.runtime.getURL('popup.html')) return;
    let current = phase;
    if (!route) current = 'lobby';
    else if (!board) current = 'board';
    else if (finished) current = 'ended';
    else if (!preferences?.enabled) current = 'off';
    else if (!canCoach(route, preferences.humanConfirmed)) current = 'confirm';
    else if (!turn) current = 'position';
    reply({ phase: current, color: selectedColor(), side, turn, count: overlay.isConnected ? showing.length : 0,
      ...(aborted && current === 'ended' ? { aborted, openingArrows } : {}) });
  });

  function live(details) {
    const current = gameRoute(location.href);
    if (!current || !board?.isConnected || finished || route?.key !== current.key) return false;
    return matchesGame(current, board) && canCoach(current, preferences?.humanConfirmed, details) && !resultVisible(current.id);
  }

  function align() {
    if (!board || !showing.length || finished || route?.key !== gameRoute(location.href)?.key) return overlay.remove();
    const { x, y, width, height } = board.getBoundingClientRect();
    Object.assign(overlay.style, {
      left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px',
    });
    const parent = document.fullscreenElement ?? document.body;
    if (overlay.parentElement !== parent) parent.append(overlay);
  }

  function paint() {
    if (!showing.length || !preferences?.enabled || !board || !live(route)) return overlay.remove();
    drawArrows(shadow, showing, flipped, preferences.language);
    align();
    // Keep just the verified opening arrow count in this tab. Give the SVG
    // a paint opportunity and reject detached, replaced and hidden layers.
    if (route.kind !== 'live' || turn !== 'w' || history.record?.fen !== DEFAULT_POSITION ||
        openingArrows >= showing.length || document.hidden) return;
    const svg = shadow.querySelector('svg[data-cbm]');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!svg?.isConnected || document.hidden || finished || !showing.length ||
          history.record?.fen !== DEFAULT_POSITION || !live(route)) return;
      const paths = [...svg.querySelectorAll('[data-move] path')];
      const visible = paths.filter(path => {
        if (!path.checkVisibility({checkOpacity:true, checkVisibilityCSS:true})) return false;
        const box = path.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && box.left >= 0 && box.top >= 0 &&
          box.right <= innerWidth && box.bottom <= innerHeight;
      });
      openingArrows = Math.max(openingArrows, visible.length);
    }));
  }

  const mutations = new MutationObserver(changes => {
    if (changes.some(({ target }) => !target.parentElement?.closest('.clock-component'))) schedule();
  });
  const resize = new ResizeObserver(align);
  function schedule() {
    frame ??= requestAnimationFrame(sync);
  }

  function reset() {
    turn = side = seen = review = null;
    aborted = false;
    openingArrows = 0;
    seats = undefined;
    exported = undefined;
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
        const options = { subtree: true, childList: true, attributes: true,
          attributeFilter: ['id', 'class', 'hidden', 'fen', 'data-fen', 'orientation', 'flipped', 'data-game-id'] };
        mutations.observe(board, options);
        if (board.shadowRoot) mutations.observe(board.shadowRoot, options);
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

    const ended = resultVisible(route.id);
    const placement = readPlacement(board);
    const plies = historyPlies(route.id);
    const moves = historyMoves(plies);
    // The route can change before either the old board or its sidebar is
    // unmounted. Don't bind the previous result to the new game or players.
    const listKey = moves.join(' ');
    if (lastResult && route.key !== lastResult.key && lastResult.first.deref() === plies[0] &&
        lastResult.moves === listKey) {
      coach.setPosition(null);
      overlay.remove();
      hideReview();
      return;
    }
    const newLine = moves.length && lastResult?.key === route.key &&
      listKey !== lastResult.moves && !lastResult.moves.startsWith(listKey + ' ');
    if (finished && !aborted && !ended &&
        (newLine || (!moves.length && placement === DEFAULT_POSITION.split(' ')[0]))) reset();
    const top = readSeat('top'), bottom = readSeat('bottom');
    seats = reviewSeats(top, bottom, flipped, seats);
    side = viewerColor(seats);
    const color = selectedColor();
    const eligible = preferences.enabled && canCoach(route, preferences.humanConfirmed);
    const raw = eligible && !ended ? siteFen(board) : null;
    if (!aborted && route.kind === 'live' && ended && !moves.length && !review &&
        !history.record?.moves.length && abortVisible(route.id)) aborted = true;
    const setup = (ended || finished) && !aborted ? boardSetup(board) : null;
    const signature = JSON.stringify([raw, placement, moves, eligible, ended, color, aborted, setup, exported?.fen]);
    if (seen === signature) return align();
    const record = (ended || finished) && moves.length ? history.record
      : placement ? history.capture(placement, moves)
      : moves.length && (ended || raw) ? replayMoves(moves) ?? replayMoves(moves, true) : null;

    if (ended || record?.terminal || finished) {
      finished = true;
      turn = null;
      coach.setPosition(null);
      overlay.remove();
      if (aborted) {
        hideReview();
        seen = signature;
        return;
      }
      const diagnostic = { icons: plies.filter(node => node.querySelector('[data-figurine]')).length };
      const start = exported?.list === listKey ? exported.fen : setup?.fen;
      review = completedGame(moves, placement, record, review, diagnostic, start);
      if (!review && setup?.explicit && !start && moves.length) diagnostic.reason = 'invalid-setup';
      if (review && plies.length) lastResult = { key: route.key, first: new WeakRef(plies[0]), moves: listKey };
      if (review) captureTimes(review, plies);
      // Either the user click or the PGN dialog can race a page transition.
      const source = board, session = route;
      const unchanged = current => source === board && source.isConnected &&
        session.key === gameRoute(location.href)?.key && matchesGame(session, source) &&
        historyMoves(current).join(' ') === listKey;
      showReview(review, session.key, () => {
        const current = historyPlies(session.id);
        if (!unchanged(current)) return null;
        return { players: seats.players, ratings: seats.ratings, viewer: viewerColor(seats),
          times: captureTimes(review, current) };
      }, plies.length > 0, diagnostic, async signal => {
        // Opening Moves can remove the result from Info. The verified end
        // belongs to this board and game until reset() clears it.
        if (!finished || setup?.unsupported || !unchanged(historyPlies(session.id))) return;
        const fen = await readSetupDialog(session, setup?.chess960, signal);
        if (!fen || signal.aborted || !unchanged(historyPlies(session.id))) return;
        exported = { list:listKey, fen };
        seen = null;
        schedule();
      });
      seen = signature;
      return;
    }

    const fen = eligible ? resolveBoardFen(placement, raw, record?.fen) : null;
    turn = fen?.split(' ')[1] ?? null;
    // While pieces are animating or the move list lags, suspend and retry.
    seen = signature;
    coach.setPosition(fen, fen ? route : null, fen ? record?.moves.at(-1) : undefined, fen ? color : undefined);
    if (record && plies.length) captureTimes(record, plies);
  }

  window.addEventListener('scroll', align, true);
  window.addEventListener('resize', schedule);
  document.addEventListener('fullscreenchange', schedule);
  document.addEventListener('visibilitychange', schedule);
  window.addEventListener('popstate', sync);
  window.navigation?.addEventListener('currententrychange', sync);
  window.addEventListener('pagehide', reset);
  window.addEventListener('pageshow', schedule);
  // Also catch board replacements and SPA navigation without observing the
  // entire document. Normal move updates arrive via MutationObserver.
  setInterval(() => { if (board || gameRoute(location.href)) schedule(); }, 450);
}
