// Positive list. A query parameter, text on the page or a user's setting
// can never grant access to /game/live, /game/daily or matchmaking.
export function isBotPage(url) {
  try {
    const { origin, pathname } = new URL(url);
    return origin === 'https://www.chess.com' &&
      /^\/(?:[a-z]{2,3}(?:-[A-Za-z]{2,4})?\/)?play\/computer(?:\/[A-Za-z0-9_-]+)?\/?$/.test(pathname);
  } catch {
    return false;
  }
}

export function allowedSender(sender) {
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0) return false;
  if (sender.url === chrome.runtime.getURL('studio.html')) return true;
  return isBotPage(sender.url) && (!sender.tab?.url || isBotPage(sender.tab.url));
}
