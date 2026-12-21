import { allowRequest, allowedSender } from './access.js';
import { openReview } from './review-store.js';
import { defaults } from './settings.js';

function updateTitle(language) {
  return chrome.action.setTitle({ title: language === 'en' ? 'ChessBestMove • Training' : 'ChessBestMove • Treino' });
}
chrome.storage.local.onChanged.addListener(changes => {
  if (changes.language) updateTitle(changes.language.newValue);
});
chrome.runtime.onStartup.addListener(async () => updateTitle((await chrome.storage.local.get(defaults)).language));
// A saved opponent in v1.1 never grants blanket access after an update.
chrome.runtime.onInstalled.addListener(() => chrome.storage.local.remove('friend'));

let creating;
async function prepareEngine() {
  const documentUrl = chrome.runtime.getURL('engine.html');
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [documentUrl],
  });
  if (!contexts.length) {
    creating ??= chrome.offscreen.createDocument({
      url: 'engine.html',
      reasons: ['WORKERS'],
      justification: 'Calcular variantes do Stockfish localmente, fora da página do jogo.',
    }).finally(() => { creating = undefined; });
  }
  await creating;
}

async function prepare(sender, proof) {
  const settings = await chrome.storage.local.get(defaults);
  if (!settings.enabled || !allowRequest(sender, proof, settings.unrated)) return false;
  await prepareEngine();
  return chrome.runtime.sendMessage({
    type: 'authorize', documentId: sender.documentId, proof,
    color: settings.color, personality: settings.personality, unrated: settings.unrated,
  });
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!allowedSender(sender)) return;
  if (message?.type === 'prepare') prepare(sender, message.proof).then(respond, () => respond(false));
  else if (message?.type === 'review') openReview(message.game).then(respond, () => respond(false));
  else return;
  return true;
});
