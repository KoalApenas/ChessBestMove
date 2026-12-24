import { DEFAULT_POSITION } from 'chess.js';
import { gameRoute } from './access.js';
import { normalizeStart } from './review-chess.js';

const random = /(?:chess|xadrez)\s*960|fischer\s*random|\b(?:960|frc)\b/i;
const custom = /custom position|posi[çc][aã]o personalizada|odds\s*chess|chess\s*odds|\bhandicap\b/i;
const unsupported = /crazyhouse|bughouse|atomic|antichess|king of the hill|three[ -]?check|3[ -]?check|horde|racing kings/i;
const present = value => typeof value === 'string' && value.trim();

// The single FEN field in Share represents the currently selected ply.
// Only a header in the exported *game* identifies its starting position.
export function pgnStart(pgn, route, chess960 = false) {
  if (typeof pgn !== 'string' || pgn.length > 512000) return null;
  const fields = new Map();
  for (const line of pgn.trimStart().split(/\r?\n/, 64)) {
    if (!line.startsWith('[')) break;
    const match = /^\[(FEN|SetUp|Link|Variant|Event)\s+"([^"]*)"\]\s*$/i.exec(line);
    if (!match) {
      if (/^\[(FEN|SetUp|Link|Variant|Event)\b/i.test(line)) return null;
      continue;
    }
    const key = match[1].toLowerCase();
    if (fields.has(key)) return null;
    fields.set(key, match[2]);
  }
  if (fields.has('link') && route.id && gameRoute(fields.get('link'))?.key !== route.key) return null;
  if (fields.has('setup') && fields.get('setup') !== '1') return null;
  const variant = [fields.get('variant'), fields.get('event')].join(' ');
  if (unsupported.test(variant)) return null;
  return normalizeStart(fields.get('fen'), chess960 || random.test(variant));
}

export function boardSetup(board) {
  let info;
  function read({ detail }) {
    if (typeof detail !== 'string' || detail.length > 512) return;
    try { info = JSON.parse(detail); } catch { /* Ignore malformed page data. */ }
  }
  board.addEventListener('cbm-start', read, { once: true });
  board.dispatchEvent(new Event('cbm-read-start', { bubbles: true }));
  board.removeEventListener('cbm-start', read);
  const label = document.querySelector('#board-layout-sidebar .eco-opening-name')?.textContent ?? '';
  const variant = [board.dataset.variant, typeof info?.variant === 'string' ? info.variant : '', label].join(' ');
  const chess960 = random.test(variant);
  const fen = [board.dataset.initialFen, board.dataset.startFen, board.dataset.startingFen, info?.fen].find(present);
  if (unsupported.test(variant)) return { chess960:false, explicit:true, fen:null, unsupported:true };
  const explicit = fen != null || chess960 || custom.test(variant);
  return { chess960, explicit, fen: explicit ? normalizeStart(fen, chess960) : DEFAULT_POSITION };
}

// Only called from a trusted click on Free review after the game ends.
// Read the site's local PGN preview. Never click Copy, Download or send.
export async function readSetupDialog(route, chess960, signal) {
  const active = () => !signal.aborted && gameRoute(location.href)?.key === route.key;
  const find = () => document.querySelector('dialog[open] :is(#tab-pgn, #share-fen, .share-menu-tab-pgn-textarea)')?.closest('dialog');
  const read = dialog => dialog.querySelector('textarea[name="pgn"], textarea.share-menu-tab-pgn-textarea')?.value;
  if (!active()) return null;
  const existing = find();
  if (existing) return pgnStart(read(existing), route, chess960);
  if (document.querySelector('dialog[open]')) return null;
  const actions = document.querySelectorAll('#board-layout-sidebar .game-icons-container-component button');
  const share = [...actions].find(button => button.querySelector('svg[data-glyph="graph-nodes-share"]') ||
    /^(share|compartilhar|partilhar)$/i.test(button.getAttribute('aria-label')));
  if (!share || share.disabled || !share.checkVisibility()) return null;
  const until = performance.now() + 2100;
  async function waitFor(get) {
    while (active() && performance.now() < until) {
      const value = get();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 40));
    }
  }
  share.click();
  let dialog;
  try {
    dialog = await waitFor(find);
    if (!dialog) return null;
    const tab = await waitFor(() => dialog.querySelector('#tab-pgn') || !dialog.open);
    if (!tab || !dialog.open || !active()) return null;
    if (tab.getAttribute('aria-selected') !== 'true') tab.click();
    const pgn = await waitFor(() => read(dialog) || !dialog.open);
    return active() ? pgnStart(pgn, route, chess960) : null;
  } finally {
    if (dialog?.open) dialog.querySelector('button.cc-modal-header-close')?.click();
  }
}
