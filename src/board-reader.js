import { isBotPage } from './access.js';

// Only this read-only adapter runs in the site's JavaScript world. The
// extension independently checks the route, FEN and visible piece layout.
if (isBotPage(location.href)) {
  document.addEventListener('cbm-read-board', ({ target }) => {
    if (!isBotPage(location.href) || !target.matches?.('wc-chess-board#board-play-computer')) return;
    try {
      const game = target.game;
      const fen = game?.getFEN?.() ?? game?.getFen?.() ?? target.fen;
      if (typeof fen === 'string') {
        target.dispatchEvent(new CustomEvent('cbm-board', { detail: fen }));
      }
    } catch {
      // The board component may still be mounting.
    }
  }, true);
}
