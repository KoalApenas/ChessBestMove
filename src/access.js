export function gameRoute(url) {
  try {
    const { origin, pathname } = new URL(url);
    if (origin !== 'https://www.chess.com') return null;
    const path = pathname.replace(/^\/[a-z]{2,3}(?:-[A-Za-z]{2,4})?(?=\/)/, '');
    if (/^\/play\/computer(?:\/[A-Za-z0-9_-]+)?\/?$/.test(path)) return { kind: 'bot', key: path };
    // Chess.com can replace /game/live/<id> with /game/<id> while the
    // same game is running. All extension contexts must keep the same key.
    const match = /^\/game\/(?:(live|daily|computer)\/)?([1-9]\d{0,19})\/?$/.exec(path);
    if (match) {
      const [, kind = 'live', id] = match;
      return { kind, id, key: kind + '/' + id };
    }
  } catch {
    // An unrecognized document cannot start an analysis.
  }
  return null;
}

export function isBotPage(url) {
  return gameRoute(url)?.kind === 'bot';
}

export function boardSelector(route) {
  if (!route) return '';
  if (route.kind === 'bot') return 'wc-chess-board#board-play-computer';
  if (route.kind === 'computer') return 'wc-chess-board#board-single, wc-chess-board#board-play-computer';
  return 'wc-chess-board#board-single, wc-chess-board#board-' + route.kind +
    ', #board-layout-chessboard wc-chess-board';
}

// Match the document and the game across SPA navigation. A board may mount
// before its game ID is available, but a conflicting ID belongs to another game.
export function matchesGame(route, board) {
  return !!route && !!board && (route.kind === 'bot' ||
    !board.dataset.gameId || board.dataset.gameId === route.id);
}

export function canCoach(route, humanConfirmed, target = route) {
  if (!route || !target || target.key !== route.key || target.kind !== route.kind) return false;
  if (route.kind === 'bot') return true;
  return (route.kind === 'live' || route.kind === 'daily') && humanConfirmed === true;
}

export function allowedSender(sender) {
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0) return false;
  if (sender.url === chrome.runtime.getURL('studio.html')) return true;
  // On pushState, Chromium can retain the original lobby in sender.url.
  // The current top-level tab URL, when present, must itself be a game.
  return sender.url?.startsWith('https://www.chess.com/') && !!gameRoute(sender.tab?.url ?? sender.url);
}

export function allowRequest(sender, target, humanConfirmed) {
  if (!target || !allowedSender(sender)) return false;
  if (sender.url === chrome.runtime.getURL('studio.html')) return target?.kind === 'studio';
  return canCoach(gameRoute(sender.tab?.url ?? sender.url), humanConfirmed, target);
}
