import { watchSettings, setSettings } from './settings.js';
import { canCoach, gameRoute } from './access.js';

export function connectCoach(render, stillEligible = () => true) {
  let settings, position = null, proof, previousMove, active, generation = 0;
  const studio = location.href === chrome.runtime.getURL('studio.html');
  const allowed = () => studio || (canCoach(gameRoute(location.href), proof, settings.unrated) && stillEligible(proof));
  const show = (pt, en, moves = []) => render({ settings, moves, status: settings.language === 'en' ? en : pt });

  async function update() {
    const request = ++generation;
    active?.disconnect();
    active = null;
    if (!settings) return;
    if (!settings.enabled) return show('Sugestões desativadas', 'Hints off');
    if (!position || !allowed()) return show('Sem posição para analisar', 'No position to analyze');
    if (position.split(' ')[1] !== settings.color) return show('Aguardando sua vez', 'Waiting for your turn');

    show('Calculando…', 'Calculating…');
    const failed = () => {
      if (generation === request) show('Motor indisponível. Reative as sugestões.', 'Engine unavailable. Toggle hints to retry.');
    };
    try {
      const ready = await chrome.runtime.sendMessage({ type: 'prepare', proof });
      if (generation !== request || !allowed()) return;
      if (!ready) return failed();
      const port = chrome.runtime.connect({ name: 'analyze' });
      active = port;
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (active === port) failed();
      });
      port.onMessage.addListener(({ status, statusEn, moves, done }) => {
        if (request !== generation || !allowed()) return;
        show(status, statusEn, moves);
        if (done) {
          active = null;
          port.disconnect();
        }
      });
      port.postMessage({ fen: position, personality: settings.personality, color: settings.color, previousMove, ticket: ready });
    } catch {
      failed();
    }
  }

  watchSettings(next => {
    settings = next;
    update();
  });
  return {
    setSettings,
    setPosition(fen, details = studio ? { kind: 'studio' } : null, lastMove) {
      if (position === fen && previousMove === lastMove && proof?.key === details?.key &&
          proof?.opponent === details?.opponent && proof?.player === details?.player) return;
      position = fen;
      previousMove = lastMove;
      proof = details;
      update();
    },
  };
}
