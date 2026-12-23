import { PIECE_SETS } from './piece-sets.js';

export const BOARD_THEMES = [
  { id:'default', name:['Padrão', 'Default'], light:'#e4efdf', dark:'#659790' },
  { id:'wood', name:['Madeira', 'Wood'], light:'#efd8b4', dark:'#b58863' },
  { id:'blue', name:['Oceano', 'Ocean'], light:'#dcebf2', dark:'#6492b3' },
  { id:'slate', name:['Grafite', 'Slate'], light:'#e1e4e9', dark:'#747e8f' },
  { id:'lilac', name:['Lilás', 'Lilac'], light:'#efe4fc', dark:'#9781b9' },
  { id:'olive', name:['Oliva', 'Olive'], light:'#eff0cf', dark:'#829858' },
];

export const defaults = {
  enabled: false, color: 'w', autoColor: true, personality: 'default', language: 'pt', humanConfirmed: false,
  theme: 'dark', boardTheme: 'default', pieceSet: 'default', background: '',
  audio: true, volume: 0.5, animations: true, animationSpeed: 1,
};
export const profiles = ['default', 'sacrifice', 'noob', 'tricky'];

const bounded = (value, min, max, fallback) =>
  Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

function normalize(raw) {
  return {
    enabled: raw.enabled === true,
    color: raw.color === 'b' ? 'b' : 'w',
    autoColor: raw.autoColor === true,
    personality: profiles.includes(raw.personality) ? raw.personality : 'default',
    language: raw.language === 'en' ? 'en' : 'pt',
    humanConfirmed: raw.humanConfirmed === true,
    theme: raw.theme === 'light' ? 'light' : defaults.theme,
    boardTheme: BOARD_THEMES.some(board => board.id === raw.boardTheme) ? raw.boardTheme : defaults.boardTheme,
    pieceSet: PIECE_SETS.some(set => set.id === raw.pieceSet) ? raw.pieceSet : defaults.pieceSet,
    background: typeof raw.background === 'string' && /^#[0-9a-f]{6}$/i.test(raw.background)
      ? raw.background.toLowerCase() : defaults.background,
    audio: raw.audio !== false,
    volume: bounded(raw.volume, 0, 1, defaults.volume),
    animations: raw.animations !== false,
    animationSpeed: bounded(raw.animationSpeed, 0.5, 2, defaults.animationSpeed),
  };
}

export function watchSettings(callback) {
  let revision = 0;
  async function refresh() {
    const current = ++revision;
    const raw = await chrome.storage.local.get(defaults);
    if (current === revision) callback(normalize(raw));
  }
  chrome.storage.local.onChanged.addListener(refresh);
  refresh();
}

export function setSettings(changes) {
  // Switching the master control off revokes consent in the same write.
  // Only the explicit confirmation action can enable both settings together.
  if (changes.enabled === false) changes = { ...changes, humanConfirmed: false };
  const values = normalize(changes);
  return chrome.storage.local.set(Object.fromEntries(
    Object.entries(values).filter(([key]) => Object.hasOwn(changes, key))
  ));
}
