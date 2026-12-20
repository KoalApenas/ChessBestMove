import { allowedSender } from './access.js';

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

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'prepare' || !allowedSender(sender)) return;
  prepareEngine().then(() => respond(true), () => respond(false));
  return true;
});
