// The background worker is the only writer. Session storage is restricted
// to trusted extension contexts by default. Never send this log to a tab.
export const REVIEW_LOG_KEY = 'reviewDiagnostics';
const limit = 32;
const stages = new Set(['read', 'open', 'analysis']);
const reasons = new Set([
  'ok', 'invalid-move', 'board-mismatch', 'missing-list', 'invalid-game', 'open-failed',
  'engine', 'timeout', 'analysis-failed', 'unreadable', 'too-long', 'invalid-setup',
]);
const sources = new Set(['standard', 'localized', 'mixed', 'tracked', 'unknown']);
const counters = ['ply', 'count', 'icons', 'promotions', 'localized', 'checks'];

// Build from scratch. Even an error object, arbitrary DOM text or an entire
// game accidentally passed by a caller must never make it into the log.
function sanitize(event, at) {
  if (!stages.has(event?.stage) || !reasons.has(event.reason)) return null;
  if (!Number.isSafeInteger(at) || at < 0 || at > 8640000000000000) return null;
  const entry = { at, stage: event.stage, reason: event.reason };
  if (sources.has(event.source)) entry.source = event.source;
  for (const key of counters) {
    const n = event[key];
    if (Number.isInteger(n) && n >= 0 && n <= 4096) entry[key] = n;
  }
  return entry;
}

export function logEntries(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, limit).map(event => sanitize(event, event?.at)).filter(Boolean);
}

export async function readReviewLog() {
  const stored = await chrome.storage.session.get(REVIEW_LOG_KEY);
  return logEntries(stored[REVIEW_LOG_KEY]);
}

// Serialize overlapping attempts and clears. A storage failure must never
// block a review or prevent later events from being recorded.
let pending = Promise.resolve();
function update(work) {
  pending = pending.then(work).then(() => true, () => false);
  return pending;
}

export function recordReviewEvent(event) {
  const entry = sanitize(event, Date.now());
  if (!entry) return Promise.resolve(false);
  return update(async () => {
    const entries = await readReviewLog();
    await chrome.storage.session.set({ [REVIEW_LOG_KEY]: [entry, ...entries.slice(0, limit - 1)] });
  });
}

export function clearReviewLog() {
  return update(() => chrome.storage.session.remove(REVIEW_LOG_KEY));
}
