import { normalizeFriend } from './settings.js';

// Positive list. A query parameter, text on the page or a user's setting
// can never grant access to /game/live, /game/daily or matchmaking.
// Human games need a matching opponent AND game-specific unrated evidence.
export function gameRoute(url) {
  try {
    const { origin, pathname } = new URL(url);
    if (origin !== 'https://www.chess.com') return null;
    const path = pathname.replace(/^\/[a-z]{2,3}(?:-[A-Za-z]{2,4})?(?=\/)/, '');
    if (/^\/play\/computer(?:\/[A-Za-z0-9_-]+)?\/?$/.test(path)) return { kind: 'bot', key: path };
    const match = /^\/game\/(live|daily|computer)\/([1-9]\d{0,19})\/?$/.exec(path);
    if (match) return { kind: match[1], id: match[2], key: match[1] + '/' + match[2] };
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
  return 'wc-chess-board#board-single, wc-chess-board#board-' + route.kind;
}

// Read only the variant row in the game's Info panel. Never search chat,
// user names, URL parameters, notices, or unrelated game cards for "unrated".
export function parseRating(text) {
  const row = text.normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
  const label = /^(?:(?:variant|variante|variacao|modalidade|tipo de jogo)\s*:\s*)?(?:standard|padrao|normal|xadrez(?: padrao)?|classico)\s*\(([^()]+)\)$/.exec(row)?.[1];
  if (!label) return null;
  if (/^(unrated|sem (?:rating|classificacao|pontuacao)|nao (?:ranquead[oa]|classificad[oa]|valendo rating|avaliad[oa])|casual|amistos[oa])$/.test(label.trim())) return false;
  return true; // Unknown status on a recognized variant row also blocks hints.
}

export function canCoach(route, proof, friend) {
  if (!route || !proof || proof.key !== route.key) return false;
  if (route.kind === 'bot') return proof.kind === 'bot';
  return ['live','daily'].includes(route.kind) && proof.kind === 'friend' &&
    proof.rated === false && !!normalizeFriend(friend) && proof.opponent === normalizeFriend(friend);
}

export function allowedSender(sender) {
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0) return false;
  if (sender.url === chrome.runtime.getURL('studio.html')) return true;
  // On pushState, Chromium can retain the original lobby in sender.url.
  // The current top-level tab URL, when present, must itself be a game.
  return sender.url?.startsWith('https://www.chess.com/') && !!gameRoute(sender.tab?.url ?? sender.url);
}

export function allowRequest(sender, proof, friend) {
  if (!allowedSender(sender)) return false;
  if (sender.url === chrome.runtime.getURL('studio.html')) return proof?.kind === 'studio';
  return canCoach(gameRoute(sender.tab?.url ?? sender.url), proof, friend);
}
