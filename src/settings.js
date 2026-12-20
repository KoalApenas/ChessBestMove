export const defaults = { enabled: false, color: 'w', personality: 'default', language: 'pt', friend: '' };
export const profiles = ['default', 'sacrifice', 'noob', 'tricky'];

export function normalizeFriend(value) {
  const name = typeof value === 'string' ? value.trim().replace(/^@/, '').toLowerCase() : '';
  return /^[a-z0-9_-]{2,32}$/.test(name) ? name : '';
}

function normalize(raw) {
  return {
    enabled: raw.enabled === true,
    color: raw.color === 'b' ? 'b' : 'w',
    personality: profiles.includes(raw.personality) ? raw.personality : 'default',
    language: raw.language === 'en' ? 'en' : 'pt',
    friend: normalizeFriend(raw.friend),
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
  const values = normalize(changes);
  return chrome.storage.local.set(Object.fromEntries(
    Object.entries(values).filter(([key]) => Object.hasOwn(changes, key))
  ));
}
