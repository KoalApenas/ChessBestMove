import { watchSettings, setSettings } from './settings.js';
import { description, localize, text } from './panel-language.js';
import { setupPreferences } from './preferences.js';

const enabled = document.querySelector('#enabled');
const state = document.querySelector('#state');
const choices = document.querySelectorAll('main input[type="radio"]');
const human = document.querySelector('#human');
const dialog = document.querySelector('#human-dialog');
const status = document.querySelector('#game-status');
let game;
setupPreferences();
document.querySelector('#studio').href = chrome.runtime.getURL('studio.html');

function statusText({ phase, color, turn, count, aborted, openingArrows }, mismatch) {
  const pieceColor = side => side === 'b' ? text('pretas', 'Black') : text('brancas', 'White');
  const selected = pieceColor(color);
  switch (phase) {
    case 'off': return text('Sugestões desativadas.', 'Hints are off.');
    case 'confirm': return text('Dicas contra pessoas aguardam confirmação.', 'Hints against people need confirmation.');
    case 'lobby': return text('Abra uma partida para ver as dicas.', 'Open a game to see hints.');
    case 'board': return text('Tabuleiro não detectado. Recarregue a partida.', 'Board not found. Reload the game.');
    case 'position': return text('Posição indisponível. Confira a aba Lances.', 'Position unavailable. Check the Moves tab.');
    case 'ended': {
      if (!aborted) return text('Partida encerrada. Revisão disponível.', 'Game over. Review available.');
      if (!openingArrows) return text('Partida abortada. Sem setas registradas.', 'Game aborted. No arrows recorded.');
      return text('Partida abortada. ' + openingArrows + (openingArrows === 1 ? ' seta' : ' setas') + ' para as brancas.',
        'Game aborted. ' + openingArrows + (openingArrows === 1 ? ' arrow' : ' arrows') + ' for White.');
    }
    case 'turn': {
      if (mismatch && turn) {
        return text('Vez das ' + pieceColor(turn) + '. Dicas para ' + selected + '. Use Auto.',
          pieceColor(turn) + ' to move. Hints for ' + selected + '. Try Auto.');
      }
      return text('Aguardando a vez das ' + selected + '.', 'Waiting for ' + selected + ' to move.');
    }
    case 'loading': return text('Calculando para as ' + selected + '…', 'Calculating for ' + selected + '…');
    case 'ready': return text(count + (count === 1 ? ' seta' : ' setas') + ' para as ' + selected + '.',
      count + (count === 1 ? ' arrow' : ' arrows') + ' for ' + selected + '.');
    case 'error': return text('Falha no motor. Recarregue a partida.', 'Engine unavailable. Reload the game.');
    default: return text('Recarregue a aba do Chess.com.', 'Reload the Chess.com tab.');
  }
}

function renderStatus() {
  status.hidden = !game;
  if (!game) return;
  const mismatch = game.phase === 'turn' && game.side && game.side !== game.color;
  const message = statusText(game, mismatch);
  status.dataset.phase = game.phase;
  status.toggleAttribute('data-mismatch', !!mismatch);
  if (status.textContent !== message) status.textContent = message;
}

async function readStatus() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // Chromium may omit the URL without host access. In that case only a
  // reply from this extension's own content script can show the status.
  if (!tab?.id || (tab.url && !tab.url.startsWith('https://www.chess.com/'))) return;
  const reply = await chrome.tabs.sendMessage(tab.id, { type: 'cbm-status' }).catch(() => null);
  return reply ?? (tab.url ? { phase: 'reload' } : null);
}

async function poll() {
  game = await readStatus().catch(() => null);
  renderStatus();
  setTimeout(poll, 650);
}
poll();

watchSettings(settings => {
  if (localize(settings.language)) {
    document.querySelector('.colors label:has([value="auto"])').title = document.querySelector('#auto-help').textContent;
    renderStatus();
    for (const profile of document.querySelectorAll('.profiles label')) {
      profile.querySelector('small').textContent = description(profile.querySelector('input').value);
    }
  }
  enabled.checked = settings.enabled;
  state.textContent = settings.enabled ? text('Ativado', 'On') : text('Desativado', 'Off');
  for (const choice of choices) {
    const auto = choice.name === 'color' && settings.autoColor;
    choice.checked = (auto ? 'auto' : settings[choice.name]) === choice.value;
  }
  human.checked = settings.humanConfirmed;
});

enabled.addEventListener('change', () => setSettings({ enabled: enabled.checked }));
human.addEventListener('change', () => {
  if (!human.checked) return setSettings({ humanConfirmed: false });
  human.checked = false;
  dialog.showModal();
});
document.querySelector('#cancel-human').addEventListener('click', () => dialog.close());
document.querySelector('#confirm-human').addEventListener('click', () => {
  if (!dialog.open) return;
  dialog.close();
  setSettings({ enabled: true, humanConfirmed: true });
});
for (const choice of choices) {
  choice.addEventListener('change', () => {
    if (choice.name !== 'color') return setSettings({ [choice.name]: choice.value });
    setSettings(choice.value === 'auto' ? { autoColor: true } : { autoColor: false, color: choice.value });
  });
}
