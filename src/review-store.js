import { normalizeStart, reviewChess } from './review-chess.js';
import { displayName, validRating } from './review-data.js';

function validatedTime(source) {
  const result = {};
  for (const field of ['elapsedMs', 'clockMs']) {
    const ms = source?.[field];
    if (Number.isSafeInteger(ms) && ms >= 0 && ms <= 365 * 86400000) result[field] = ms;
  }
  return Object.keys(result).length ? result : null;
}

export function validateReview(data) {
  if (!Array.isArray(data?.moves) || !data.moves.length || data.moves.length > 4096) return null;
  const startFen = normalizeStart(data.startFen);
  if (!startFen) return null;
  const game = reviewChess(startFen);
  for (const uci of data.moves) {
    if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
    try {
      const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (move.lan !== uci) return null;
    } catch {
      return null;
    }
  }
  const record = { startFen, moves: data.moves };
  if (data.viewer === 'w' || data.viewer === 'b') record.viewer = data.viewer;
  const w = displayName(data.players?.w), b = displayName(data.players?.b);
  if (w || b) record.players = { w, b };
  for (const color of ['w', 'b']) {
    const rating = data.ratings?.[color];
    if (validRating(rating)) (record.ratings ??= {})[color] = rating;
  }
  if (Array.isArray(data.times) && data.times.length === data.moves.length) {
    const times = data.times.map(validatedTime);
    if (times.some(Boolean)) record.times = times;
  }
  return record;
}

// Only the random reference appears in the address. No game or user data
// leaves the extension. Keep reviews separate when several tabs finish.
export async function openReview(data) {
  const game = validateReview(data);
  if (!game) return false;
  const id = crypto.randomUUID();
  const entries = Object.entries(await chrome.storage.session.get(null))
    .filter(([key]) => key.startsWith('review:')).sort((a,b) => b[1].time - a[1].time);
  await chrome.storage.session.remove(entries.slice(19).map(([key]) => key));
  await chrome.storage.session.set({ ['review:' + id]: { game, time: Date.now() } });
  await chrome.tabs.create({ url: chrome.runtime.getURL('review.html#' + id) });
  return true;
}

export async function readReview() {
  const id = location.hash.slice(1);
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  const key = 'review:' + id;
  return (await chrome.storage.session.get(key))[key]?.game ?? null;
}
