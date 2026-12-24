import { boardSelector, gameRoute } from './access.js';

// Only this read-only adapter runs in the site's JavaScript world. The
// extension independently checks the route, FEN and visible piece layout.
document.addEventListener('cbm-read-board', ({ target }) => {
  const route = gameRoute(location.href);
  if (!route || !target.matches?.(boardSelector(route))) return;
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

// Current FEN and initial FEN are different on a finished board. Only
// expose explicit setup fields, never the page's game object or a PGN.
document.addEventListener('cbm-read-start', ({ target }) => {
  const route = gameRoute(location.href);
  if (!route || !target.matches?.(boardSelector(route))) return;
  try {
    const game = target.game;
    const present = value => typeof value === 'string' && value.trim();
    let fen = [game?.initialFen, game?.startFen, game?.startingFen, target.initialFen].find(present);
    if (!fen) {
      for (const method of ['getInitialFEN', 'getInitialFen', 'getStartingFEN', 'getStartingFen']) {
        if (typeof game?.[method] !== 'function') continue;
        const value = game[method]();
        if (present(value)) { fen = value; break; }
      }
    }
    const variant = game?.variant ?? game?.gameType;
    target.dispatchEvent(new CustomEvent('cbm-start', { detail: JSON.stringify({
      fen: typeof fen === 'string' ? fen.slice(0, 111) : undefined,
      variant: typeof variant === 'string' ? variant.slice(0, 64) : undefined,
    }) }));
  } catch {
    // Older boards may expose the setup only in the exported PGN.
  }
}, true);
