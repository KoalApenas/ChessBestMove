const opposite = color => color === 'w' ? 'b' : 'w';
const samePlayer = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const visible = node => !node.closest('[hidden]') &&
  node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });

export function displayName(value) {
  if (typeof value !== 'string') return '';
  const text = value.trim().replace(/^@/, '').replace(/\s+/g, ' ');
  return text.length <= 64 && !/[<>\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(text) ? text : '';
}

export function readSeat(side) {
  const region = document.querySelector('#board-layout-player-' + side);
  if (!region) return {};
  const firstVisible = selector => [...region.querySelectorAll(selector)].find(visible);
  const user = firstVisible('.cc-user-username-component, .user-username-component, [data-username]') ??
    firstVisible('.bot-name, .player-name');
  // An inactive clock can stay mounted when Chess.com swaps the seats.
  const clocks = [...region.querySelectorAll('.clock-black, .clock-white')].filter(visible);
  const clock = clocks.find(node => node.classList.contains('clock-' + side)) ??
    clocks.find(node => !node.matches('.clock-top, .clock-bottom'));
  const player = clock ?? firstVisible('.player-black, .player-white');
  const color = !player ? null : player.matches('.clock-black, .player-black') ? 'b' : 'w';
  const self = '[data-is-self="true"], .player-self, .player-you';
  return {
    name: displayName(user?.getAttribute('data-username') || user?.textContent),
    color, self: region.matches(self) || !!firstVisible(self),
  };
}

// An explicit identity wins over orientation. Once observed, keep following
// that player if the board and player strips swap places during the game.
export function reviewSeats(top, bottom, flipped, previous = {}) {
  const knownColor = ['w', 'b'].find(color => samePlayer(previous.players?.[color], bottom.name));
  const lower = bottom.color || (top.color && opposite(top.color)) || knownColor || (flipped ? 'b' : 'w');
  const upper = opposite(lower);
  const players = { ...previous.players };
  if (bottom.name) players[lower] = bottom.name;
  if (top.name) players[upper] = top.name;
  const self = top.self ? upper : bottom.self ? lower : null;
  // A name can appear before the first clock. When the clock corrects
  // that tentative assignment, discard the stale copy on the other side.
  if (samePlayer(players.w, players.b)) {
    const current = self || (bottom.name ? lower : upper);
    delete players[opposite(current)];
  }
  const identity = self ? players[self] : previous.identity || bottom.name;
  const viewer = self || (samePlayer(players[upper], identity) ? upper
    : samePlayer(players[lower], identity) ? lower : identity && previous.viewer || lower);
  return { players, viewer, identity };
}

// An archived game can be opened with the logged-in player at the top.
// Match only the account's own profile link, never a chat or opponent link.
export function viewerColor(seats) {
  const profile = document.querySelector(
    '#sidebar-main-menu a.nav-link-user[href*="/member/"], #sidebar-main-menu .nav-user a[href*="/member/"], ' +
    '#sidebar-main-menu a[data-cy="nav-link-profile"][href*="/member/"]'
  );
  const name = profile?.pathname?.match(/\/member\/([\w-]+)\/?$/i)?.[1]?.toLowerCase();
  return name && ['w', 'b'].find(side => seats.players[side]?.toLowerCase() === name) || seats.viewer;
}

export function durationMs(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim().toLowerCase().replace(',', '.').replace(/\s+/g, '');
  if (!text || text.length > 32) return null;
  if (/^(?:\d+:)?\d+:[0-5]\d(?:\.\d+)?$/.test(text)) {
    const parts = text.split(':').map(Number);
    if (parts.length === 3 && parts[1] >= 60) return null;
    return Math.round(parts.reduce((sum, part) => sum * 60 + part, 0) * 1000);
  }
  const match = /^(?:(\d+(?:\.\d+)?)d)?(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)(?:min|m))?(?:(\d+(?:\.\d+)?)s)?$/.exec(text);
  if (!match) return null;
  const [, days = 0, hours = 0, minutes = 0, seconds = 0] = match;
  return Math.round((days * 86400 + hours * 3600 + minutes * 60 + Number(seconds)) * 1000);
}

// The two Chess.com timestamps are siblings of the moves. Match by color
// inside each row so a missing time never shifts subsequent moves.
export function plyTime(node) {
  const row = node.closest('.main-line-row, .move-list-row');
  const side = node.classList.contains('white-move') ? 'white'
    : node.classList.contains('black-move') ? 'black' : null;
  const stamp = side && row ? row.querySelector('.time-' + side) : null;
  const elapsedMs = durationMs(stamp?.textContent ?? node.dataset.elapsed ??
    node.querySelector('.time-stamp, .timestamp')?.textContent);
  const clockMs = durationMs(node.dataset.clock ?? stamp?.dataset.clock);
  if (elapsedMs == null && clockMs == null) return null;
  return { elapsedMs, clockMs };
}

export function captureTimes(record, plies) {
  // Preserve reported times if the Info panel replaces an observed list.
  if (plies.length === record.moves.length) {
    const times = plies.map((node, i) => plyTime(node) ?? record.times?.[i] ?? null);
    if (times.some(Boolean)) record.times = times;
  }
  return record.times;
}
