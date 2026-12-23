import { allowRequest, allowedSender } from './access.js';
import { openReview } from './review-store.js';
import { clearReviewLog, recordReviewEvent } from './review-log.js';
import { defaults } from './settings.js';

function updateTitle(language) {
  return chrome.action.setTitle({ title: language === 'en' ? 'ChessBestMove • Training' : 'ChessBestMove • Treino' });
}
chrome.storage.local.onChanged.addListener(changes => {
  if (changes.language) updateTitle(changes.language.newValue);
});
chrome.runtime.onStartup.addListener(async () => updateTitle((await chrome.storage.local.get(defaults)).language));
// Neither the old opponent setting nor an earlier unrated opt-in constitutes consent.
chrome.runtime.onInstalled.addListener(() => chrome.storage.local.remove(['friend', 'unrated']));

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

async function prepare(sender, target, color) {
  const settings = await chrome.storage.local.get(defaults);
  if (settings.enabled !== true || !allowRequest(sender, target, settings.humanConfirmed)) return false;
  if (color !== 'b' && color !== 'w') return false;
  if ((!settings.autoColor || target.kind === 'studio') && color !== settings.color) return false;
  await prepareEngine();
  return chrome.runtime.sendMessage({
    type: 'authorize', documentId: sender.documentId, target,
    color, personality: settings.personality, humanConfirmed: settings.humanConfirmed,
  });
}

async function launchReview({ game, diagnostic }) {
  const count = game?.moves?.length;
  const read = recordReviewEvent({ ...diagnostic, stage: 'read', reason: 'ok', count });
  let reason;
  try {
    reason = await openReview(game) ? 'ok' : 'invalid-game';
  } catch {
    reason = 'open-failed';
  }
  await read;
  await recordReviewEvent({ stage: 'open', reason, count });
  return reason === 'ok';
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === 'clear-review-log' || message?.type === 'review-log') {
    if (sender.id !== chrome.runtime.id || sender.frameId !== 0) return;
    if (message.type === 'clear-review-log') {
      if (sender.url !== chrome.runtime.getURL('diagnostics.html')) return;
      clearReviewLog().then(respond);
    } else {
      const analysis = sender.url?.split('#')[0] === chrome.runtime.getURL('review.html');
      if (!analysis && !allowedSender(sender)) return;
      recordReviewEvent({ ...message.event, stage: analysis ? 'analysis' : 'read' }).then(respond);
    }
    return true;
  }
  if (!allowedSender(sender)) return;
  if (message?.type === 'prepare') prepare(sender, message.target, message.color).then(respond, () => respond(false));
  else if (message?.type === 'review') launchReview(message).then(respond, () => respond(false));
  else return;
  return true;
});
