import { allowedSender, allowRequest } from './access.js';
import { profiles } from './settings.js';
import { validGame } from './position.js';
import { collectLines, onlineBest } from './uci.js';
import { ONLINE_DEPTH, rankMoves } from './rank.js';

const cache = new Map();
const enginePath = 'stockfish-18-lite-single.js';
let spare, expire;

function release(worker) {
  worker.onmessage = null;
  worker.onerror = null;
  clearTimeout(expire);
  spare?.terminate();
  spare = worker;
  expire = setTimeout(() => {
    spare.terminate();
    spare = null;
  }, 60000);
}

async function fetchMove(fen, legal, signal) {
  const url = new URL('https://stockfish.online/api/s/v2.php');
  url.searchParams.set('fen', fen);
  url.searchParams.set('depth', String(ONLINE_DEPTH));
  const response = await fetch(url, {
    signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
  });
  return response.ok ? onlineBest(await response.json(), legal) : null;
}

function analyze(port, { fen, personality, color, previousMove }) {
  const game = validGame(fen);
  if (!game || game.turn() !== color || !profiles.includes(personality) || game.isGameOver()) {
    port.postMessage({ moves: [], status: 'Sem posição para analisar', statusEn: 'No position to analyze', done: true });
    return;
  }
  const key = fen + ':' + personality + ':' + (previousMove ?? '');
  if (cache.has(key)) return port.postMessage(cache.get(key));

  const legal = new Set(game.moves({ verbose: true }).map(move => move.lan));
  const standard = personality === 'default';
  const count = standard ? Math.min(2, legal.size) : legal.size;
  const controller = new AbortController();
  let stopped = false, localDone = false, remoteDone = !standard;
  let lines = [], online = null, worker, timer, timeout;
  function cancel() {
    stopped = true;
    controller.abort();
    clearTimeout(timeout);
    clearTimeout(timer);
    worker?.terminate();
  }
  port.onDisconnect.addListener(cancel);

  function report() {
    if (stopped) return;
    const done = localDone && remoteDone;
    const moves = rankMoves(fen, lines, personality, online, previousMove);
    if (!done && !moves.length) return;
    const depth = lines[0]?.depth;
    let status = 'Calculando…', statusEn = 'Calculating…';
    if (done) {
      if (!moves.length) {
        status = 'Falha na análise. Reative as sugestões.';
        statusEn = 'Analysis failed. Toggle hints to retry.';
      } else if (moves[0] === online) {
        status = 'Stockfish.online · profundidade ' + ONLINE_DEPTH;
        statusEn = 'Stockfish.online · depth ' + ONLINE_DEPTH;
      } else {
        const compared = online ? ' + Stockfish.online ' + ONLINE_DEPTH : '';
        status = 'Stockfish local · profundidade ' + depth + compared;
        statusEn = 'Local Stockfish · depth ' + depth + compared;
      }
    }
    const result = { moves, status, statusEn, done };
    port.postMessage(result);
    if (done) {
      if (moves.length && lines.length && (!standard || online)) {
        if (cache.size >= 64) cache.delete(cache.keys().next().value);
        cache.set(key, result);
      }
      cancel();
    }
  }

  // The REST service provides one root move. Use it for Default, and
  // compare all legal moves locally for styles that require a ranking.
  if (standard) {
    timeout = setTimeout(() => controller.abort(), 3000);
    fetchMove(fen, legal, controller.signal).then(move => { online = move; })
      .catch(() => { /* Local analysis stays available offline. */ })
      .finally(() => {
        clearTimeout(timeout);
        remoteDone = true;
        report();
      });
  }

  function finish(reusable) {
    if (localDone || stopped) return;
    localDone = true;
    clearTimeout(timer);
    if (reusable) release(worker);
    else worker?.terminate();
    worker = null;
    report();
  }

  try {
    clearTimeout(expire);
    worker = spare || new Worker(enginePath);
    spare = null;
    const consume = collectLines(count, batch => {
      lines = batch;
      if (lines[0].depth >= (standard ? 5 : 3)) report();
    });
    timer = setTimeout(() => finish(false), 5000);
    worker.onerror = () => finish(false);
    worker.onmessage = ({ data }) => {
      if (typeof data !== 'string') return;
      if (data.startsWith('bestmove ')) finish(true);
      else consume(data);
    };
    worker.postMessage('setoption name MultiPV value ' + count);
    worker.postMessage('position fen ' + game.fen());
    worker.postMessage(standard ? 'go depth 14 movetime 850' : 'go depth 11 movetime 1200');
  } catch {
    finish(false);
  }
}

// A one-use approval from the service worker binds the game and
// settings to one tab's document. A content port alone cannot start a search.
const approvals = new Map();
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'authorize' || sender.id !== chrome.runtime.id || sender.tab ||
      sender.url !== chrome.runtime.getURL('background.js')) return;
  const id = crypto.randomUUID();
  approvals.set(id, message);
  setTimeout(() => approvals.delete(id), 5000);
  respond(id);
});

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'analyze' || !allowedSender(port.sender)) return port.disconnect();
  function start(message) {
    port.onMessage.removeListener(start);
    const approval = approvals.get(message.ticket);
    approvals.delete(message.ticket);
    if (!approval || approval.documentId !== port.sender.documentId ||
        approval.color !== message.color || approval.personality !== message.personality ||
        !allowRequest(port.sender, approval.target, approval.humanConfirmed)) return port.disconnect();
    analyze(port, message);
  }
  port.onMessage.addListener(start);
});
