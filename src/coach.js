import { watchSettings, setSettings } from './settings.js';
import { canCoach, gameRoute } from './access.js';

const retryDelays = [250, 900];
const responseTimeout = 6500; // Longer than the engine's five-second deadline.

export function connectCoach(render, stillEligible = () => true) {
  let settings, position = null, target, previousMove, playerColor, active, timer, generation = 0;
  const studio = location.href === chrome.runtime.getURL('studio.html');
  const allowed = () => studio || (canCoach(gameRoute(location.href), settings.humanConfirmed, target) && stillEligible(target));
  const show = (phase, pt, en, moves = []) => render({
    settings, phase, moves, status: settings.language === 'en' ? en : pt,
  });

  // Invalidate callbacks before disconnecting. A late ticket or a message from
  // an earlier position must never replace the current arrows or retry timer.
  function stop() {
    ++generation;
    clearTimeout(timer);
    const port = active;
    active = null;
    try { port?.disconnect(); } catch { /* The browser already closed the port. */ }
  }

  async function update(attempt = 0, suggestions = []) {
    stop();
    const request = generation;
    if (!settings) return;
    const color = playerColor ?? settings.color;
    if (!settings.enabled) return show('off', 'Sugestões desativadas', 'Hints off');
    if (!position || !allowed()) return show('position', 'Sem posição para analisar', 'No position to analyze');
    if (position.split(' ')[1] !== color) return show('turn', 'Aguardando sua vez', 'Waiting for your turn');

    const failed = () => {
      if (request !== generation) return;
      stop();
      if (!allowed()) return show('position', 'Sem posição para analisar', 'No position to analyze');
      if (attempt < retryDelays.length) {
        timer = setTimeout(() => update(attempt + 1, suggestions), retryDelays[attempt]);
        return;
      }
      if (suggestions.length) return show('ready', 'Análise parcial', 'Partial analysis', suggestions);
      show('error', 'Motor indisponível. Reative as sugestões.', 'Engine unavailable. Toggle hints to retry.');
    };
    if (!suggestions.length) show('loading', 'Calculando…', 'Calculating…');
    if (request !== generation) return;
    timer = setTimeout(failed, responseTimeout);
    try {
      const ticket = await chrome.runtime.sendMessage({ type: 'prepare', target, color });
      if (generation !== request) return;
      if (!ticket || !allowed()) return failed();
      clearTimeout(timer);
      timer = setTimeout(failed, responseTimeout);
      const port = chrome.runtime.connect({ name: 'analyze' });
      active = port;
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (request === generation) {
          active = null;
          failed();
        }
      });
      port.onMessage.addListener(({ status, statusEn, moves, done } = {}) => {
        if (request !== generation) return;
        if (!allowed()) return failed();
        if (!Array.isArray(moves) || !moves.length) {
          if (done) failed();
          return;
        }
        suggestions = moves;
        if (done) stop();
        show('ready', status, statusEn, suggestions);
      });
      port.postMessage({ fen: position, personality: settings.personality, color, previousMove, ticket });
    } catch {
      failed();
    }
  }

  watchSettings(next => {
    // Board palette, sounds and animation speed never require a new search.
    if (settings && ['enabled','color','autoColor','personality','language','humanConfirmed']
      .every(key => settings[key] === next[key])) return;
    settings = next;
    update();
  });
  return {
    setSettings,
    setPosition(fen, details = studio ? { kind: 'studio' } : null, lastMove, color) {
      const override = !studio && (color === 'w' || color === 'b') ? color : undefined;
      if (position === fen && previousMove === lastMove && playerColor === override && target?.key === details?.key &&
          target?.kind === details?.kind) return;
      position = fen;
      previousMove = lastMove;
      playerColor = override;
      target = details;
      update();
    },
  };
}
