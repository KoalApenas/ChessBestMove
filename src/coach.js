import { watchSettings, setSettings } from './settings.js';
import { isBotPage } from './access.js';

export function connectCoach(render) {
  let settings, position = null, active, generation = 0;
  const allowed = () => location.href === chrome.runtime.getURL('studio.html') || isBotPage(location.href);
  const show = (status, moves = []) => render({ settings, moves, status });

  async function update() {
    const request = ++generation;
    active?.disconnect();
    active = null;
    if (!settings) return;
    if (!settings.enabled) return show('Sugestões desativadas');
    if (!position || !allowed()) return show('Sem posição para analisar');
    if (position.split(' ')[1] !== settings.color) return show('Aguardando sua vez');

    show('Calculando…');
    const failed = () => {
      if (generation === request) show('Motor indisponível. Reative as sugestões.');
    };
    try {
      const ready = await chrome.runtime.sendMessage({ type: 'prepare' });
      if (generation !== request || !allowed()) return;
      if (!ready) return failed();
      const port = chrome.runtime.connect({ name: 'analyze' });
      active = port;
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (active === port) failed();
      });
      port.onMessage.addListener(({ status, moves, done }) => {
        if (request !== generation || !allowed()) return;
        show(status, moves);
        if (done) {
          active = null;
          port.disconnect();
        }
      });
      port.postMessage({ fen: position, personality: settings.personality, color: settings.color });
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
    setPosition(fen) {
      if (position === fen) return;
      position = fen;
      update();
    },
  };
}
