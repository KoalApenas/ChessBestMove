import { watchSettings } from './settings.js';

let panel, openButton, dismiss, record, details, key, hiddenKey, waiting, failed, opening, fallback, language = 'pt';

export function hideReview() {
  clearTimeout(fallback);
  panel?.remove();
  record = details = null;
  waiting = false;
  key = hiddenKey = null;
}

function translate() {
  const en = language === 'en';
  openButton.textContent = failed ? (en ? 'Retry review' : 'Tentar novamente')
    : waiting ? (en ? 'Open the Moves tab' : 'Abra a aba de lances')
    : en ? 'Free review' : 'Revisar grátis';
  openButton.title = en ? 'Analyze locally with Stockfish' : 'Analisar localmente com Stockfish';
  dismiss.setAttribute('aria-label', en ? 'Dismiss' : 'Fechar');
  panel.lang = en ? 'en' : 'pt-BR';
}

function createPrompt() {
  panel = document.createElement('div');
  panel.id = 'chessbestmove-review';
  panel.style.cssText = 'all:initial;position:fixed;right:18px;bottom:18px;z-index:2147483647;display:block';
  const root = panel.attachShadow({mode:'open'});
  const style = document.createElement('style');
  style.textContent = `
    div { display:flex; align-items:center; padding:6px; background:#0b1522; border:1px solid #345069;
      border-radius:14px; box-shadow:0 4px 22px #00132555; }
    button { font:600 14px/1.3 'Segoe UI',system-ui,sans-serif; color:#09251f; cursor:pointer;
      padding:10px 15px; border:0; border-radius:9px; background:#53edbf; }
    button:hover { background:#8fffdc; }
    button:focus-visible { outline:2px solid #fff; outline-offset:1px; }
    button:last-child { background:transparent; margin-left:4px; color:#aabdcf; font:22px/1 system-ui;
      width:32px; height:32px; padding:0; }
    button:last-child:hover { color:white; background:#24364a; }`;
  const strip = document.createElement('div');
  openButton = document.createElement('button');
  dismiss = document.createElement('button');
  dismiss.textContent = '×';
  dismiss.addEventListener('click', () => {
    clearTimeout(fallback);
    waiting = false;
    hiddenKey = key;
    panel.remove();
  });
  openButton.addEventListener('click', event => {
    if (!event.isTrusted) return;
    // The Info tab can hide all timestamps, even if we tracked the moves.
    // Only change tabs after the player asks for a post-game review.
    const tabs = document.querySelectorAll('#board-layout-sidebar [role="tab"]');
    const moves = [...tabs].find(tab => /^(moves|lances|jogadas)$/i.test(tab.textContent.trim()));
    const hiddenTimes = moves && document.querySelector('.clock-component') &&
      !document.querySelector('.main-line-ply') && !record?.times?.every(time => time?.elapsedMs != null);
    if (record && (!hiddenTimes || waiting)) return launch();
    waiting = true;
    translate();
    // If the tab is unavailable, still let a verified game open without times.
    if (record) fallback = setTimeout(() => { if (waiting && record) launch(); }, 800);
    moves?.click();
  });
  strip.append(openButton, dismiss);
  root.append(style, strip);
  watchSettings(settings => {
    language = settings.language;
    translate();
  });
}

async function launch() {
  if (opening) return;
  clearTimeout(fallback);
  waiting = false;
  const current = key;
  opening = openButton.disabled = true;
  try {
    const { startFen, moves } = record;
    const metadata = details?.();
    if (metadata === null) {
      failed = true;
      return;
    }
    const game = { startFen, moves, ...metadata };
    const success = await chrome.runtime.sendMessage({ type: 'review', game });
    if (current === key) failed = !success;
  } catch {
    if (current === key) failed = true;
  } finally {
    opening = openButton.disabled = false;
    translate();
  }
}

export function showReview(game, session = 'local', readDetails) {
  if (!panel) createPrompt();
  if (session !== key || (!record && game)) failed = false;
  key = session;
  record = game;
  details = readDetails;
  if (waiting && game && hiddenKey !== key) launch();
  translate();
  if (!panel.isConnected && hiddenKey !== key) document.body.append(panel);
}
