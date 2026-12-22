export const defaults = {
  enabled: false, color: 'w', autoColor: true, personality: 'default', language: 'pt', humanConfirmed: false,
};
export const profiles = ['default', 'sacrifice', 'noob', 'tricky'];

function normalize(raw) {
  return {
    enabled: raw.enabled === true,
    color: raw.color === 'b' ? 'b' : 'w',
    autoColor: raw.autoColor === true,
    personality: profiles.includes(raw.personality) ? raw.personality : 'default',
    language: raw.language === 'en' ? 'en' : 'pt',
    humanConfirmed: raw.humanConfirmed === true,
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
