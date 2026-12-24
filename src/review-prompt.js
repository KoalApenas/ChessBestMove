import { watchSettings } from './settings.js';

let panel, openButton, dismiss, record, details, key, hiddenKey, waiting, failure, opening, fallback, language = 'pt';
let hasList = false, diagnostic, recover, pending;

function stopWaiting() {
  clearTimeout(fallback);
  pending?.abort();
  pending = null;
  waiting = false;
}

function requestSetup() {
  if (!waiting || record || !hasList || !recover || pending) return;
  pending = new AbortController();
  // A missing or unavailable export uses the regular bounded retry UI.
  recover(pending.signal).catch(() => {});
}

export function hideReview() {
  stopWaiting();
  panel?.remove();
  record = details = diagnostic = recover = null;
  key = hiddenKey = null;
}

function translate() {
  const en = language === 'en';
  openButton.textContent = waiting ? (en ? 'Reading moves…' : 'Lendo lances…')
    : failure === 'setup' ? (en ? 'Starting position unavailable · Retry' : 'Posição inicial indisponível · Tentar de novo')
    : failure === 'history' ? (en ? 'Could not read moves · Retry' : 'Falha ao ler lances · Tentar de novo')
    : failure === 'missing' ? (en ? 'Open the Moves tab' : 'Abra a aba de lances')
    : failure === 'open' ? (en ? 'Retry review' : 'Tentar novamente')
    : en ? 'Free review' : 'Revisar grátis';
  openButton.title = failure === 'setup'
    ? (en ? 'Close any open dialogs, open Moves and retry.' : 'Feche as janelas de diálogo, abra Lances e tente novamente.')
    : failure === 'history'
    ? (en ? 'Could not verify the move list. Open Diagnostics in ChessBestMove for details.'
      : 'Não foi possível conferir os lances. Abra Diagnóstico na extensão ChessBestMove para ver os detalhes.')
    : en ? 'Analyze locally with Stockfish' : 'Analisar localmente com Stockfish';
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
    stopWaiting();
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
    if (waiting) return;
    failure = null;
    waiting = true;
    translate();
    // Never wait indefinitely for an invalid or incomplete score sheet.
    // A verified game can still open without timestamps.
    fallback = setTimeout(() => {
      if (!waiting) return;
      if (record) return launch();
      stopWaiting();
      failure = !hasList ? 'missing' : diagnostic?.reason === 'invalid-setup' ? 'setup' : 'history';
      reportFailure(diagnostic?.reason ?? (hasList ? 'unreadable' : 'missing-list'));
      translate();
    }, record ? 800 : 2500);
    if (!hasList && moves?.getAttribute('aria-selected') !== 'true') moves?.click();
    requestSetup();
  });
  strip.append(openButton, dismiss);
  root.append(style, strip);
  watchSettings(settings => {
    language = settings.language;
    translate();
  });
}

function reportFailure(reason) {
  // Record only a requested review, never the continuous board updates.
  chrome.runtime.sendMessage({ type: 'review-log', event: { ...diagnostic, reason } }).catch(() => {});
}

async function launch() {
  if (opening) return;
  stopWaiting();
  const current = key;
  opening = openButton.disabled = true;
  try {
    const { startFen, moves } = record;
    const metadata = details?.();
    if (metadata === null) {
      failure = 'open';
      reportFailure('board-mismatch');
      return;
    }
    const game = { startFen, moves, ...metadata };
    const success = await chrome.runtime.sendMessage({ type: 'review', game, diagnostic });
    if (current === key) failure = success ? null : 'open';
  } catch {
    if (current === key) failure = 'open';
  } finally {
    opening = openButton.disabled = false;
    translate();
  }
}

export function showReview(game, session = 'local', readDetails, listVisible = false, report, recoverSetup) {
  if (!panel) createPrompt();
  if (session !== key) {
    stopWaiting();
    failure = null;
  } else if ((!record && game) || hasList !== listVisible) failure = null;
  hasList = listVisible;
  key = session;
  record = game;
  details = readDetails;
  diagnostic = report;
  recover = recoverSetup;
  if (waiting && game && hiddenKey !== key) launch();
  else requestSetup();
  translate();
  if (!panel.isConnected && hiddenKey !== key) document.body.append(panel);
}
