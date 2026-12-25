import { SQUARES } from 'chess.js';
import { is960, reviewChess } from './review-chess.js';
import { drawArrows } from './arrows.js';
import { defaults, watchSettings, setSettings } from './settings.js';
import { setupPreferences } from './preferences.js';
import { pieceIcon, playEffects, stopEffects, duration } from './board-effects.js';
import { reviewInput } from './review-input.js';
import { analyzeVariation } from './simulation-engine.js';
import { readReview } from './review-store.js';
import { analyzeGame, ReviewEngineError } from './review-engine.js';

const byId = id => document.getElementById(id);
const main = document.querySelector('main');
const categories = {
  brilliant: ['Brilhante', 'Brilliant', '!!', '#26C2A3'],
  excellent: ['Excelente', 'Great', '!', '#749BBF'],
  tricky: ['Traiçoeiro', 'Tricky', '!?', '#7A66F4'],
  best: ['Melhor', 'Best', null, '#81B64C'],
  great: ['Ótimo', 'Excellent', null, '#81B64C'],
  good: ['Bom', 'Good', null, '#95B776'],
  book: ['Livro', 'Book', null, '#D5A47D'],
  inaccuracy: ['Impreciso', 'Inaccuracy', '?!', '#F7C631'],
  mistake: ['Erro', 'Mistake', '?', '#FFA459'],
  miss: ['Chance perdida', 'Miss', null, '#FF7769'],
  blunder: ['Capivarada', 'Blunder', '??', '#FA412D'],
};
const chartCategories = new Set(['brilliant', 'excellent', 'tricky', 'mistake', 'miss', 'blunder']);
const copy = {
  ...categories,
  title: ['Revisão da partida', 'Game review'],
  language: ['Switch to English', 'Mudar para português'],
  loading: ['Carregando…', 'Loading…'],
  progress: ['Progresso da análise', 'Analysis progress'],
  running: ['Analisando', 'Analyzing'],
  done: ['Revisão concluída', 'Review complete'],
  failed: ['Análise interrompida', 'Analysis interrupted'],
  retry: ['Tentar de novo', 'Retry'],
  empty: ['Nenhuma partida disponível', 'No game available'],
  invalid: ['Não foi possível abrir a partida', 'Unable to open this game'],
  finish: ['Ao terminar uma partida, escolha a revisão gratuita para ver seus lances aqui.',
    'Choose the free review at the end of a game to see your moves here.'],
  studio: ['Abrir treino local', 'Open local training'],
  replay: ['Reprodução da partida', 'Game replay'],
  simulate: ['Simular', 'Explore'],
  simulateHelp: ['Testar lances a partir desta posição', 'Try moves from this position'],
  simulation: ['Simulação', 'Exploration'],
  return: ['Voltar à partida', 'Back to game'],
  returnHelp: ['Sair da simulação (Esc)', 'Leave exploration (Esc)'],
  branch: ['Lances simulados', 'Variation moves'],
  preferred: ['Melhor opção', 'Best move'],
  reply: ['Melhor resposta', 'Best reply'],
  promote: ['Promover peão', 'Promote pawn'],
  hint: ['Mova uma peça para simular. Arraste com o botão direito para desenhar setas.',
    'Move a piece to try a line. Drag with the right button to draw arrows.'],
  hint960: ['Para rocar no Chess960, mova o rei sobre a torre. Arraste com o botão direito para desenhar setas.',
    'To castle in Chess960, move your king onto the rook. Right-drag to draw arrows.'],
  play: ['Reproduzir (K)', 'Play (K)'],
  pause: ['Pausar (K)', 'Pause (K)'],
  replayAgain: ['Reproduzir novamente (K)', 'Play again (K)'],
  elapsed: ['Tempo gasto no lance', 'Time spent on move'],
  clock: ['Tempo restante após o lance', 'Time left after move'],
  first: ['Primeiro lance (Home)', 'First move (Home)'],
  prev: ['Lance anterior (←)', 'Previous move (←)'],
  next: ['Próximo lance (→)', 'Next move (→)'],
  last: ['Último lance (End)', 'Last move (End)'],
  flip: ['Virar o tabuleiro (F)', 'Flip board (F)'],
  score: ['Avaliação para as brancas', 'Evaluation for White'],
  seek: ['Navegar pela partida', 'Seek through game'],
  report: ['Análise dos lances', 'Move analysis'],
  played: ['Jogado', 'Played'],
  compare: ['Comparar', 'Compare'],
  line: ['Linha sugerida', 'Suggested line'],
  accuracy: ['Precisão estimada', 'Est. accuracy'],
  formulaLabel: ['Como calculamos a precisão', 'How we estimate accuracy'],
  formula: ['Os pontos esperados vão de 0 (derrota) a 1 (vitória), com 0,5 para empate. Cada lance vale 100 ÷ (1 + 5 × perda de pontos esperados). A precisão é a média dos lances analisados de cada cor.',
    'Expected points range from 0 (loss) to 1 (win), with 0.5 for a draw. Each move scores 100 ÷ (1 + 5 × expected points lost). Accuracy is the average for each side’s analyzed moves.'],
  summary: ['Resumo', 'Summary'],
  moves: ['Lances', 'Moves'],
  category: ['Categoria', 'Category'],
  w: ['Brancas', 'White'],
  b: ['Pretas', 'Black'],
  jump: ['Ir à próxima ocorrência', 'Jump to next occurrence'],
  pending: ['Aguardando o Stockfish local.', 'Waiting for local Stockfish.'],
  mate: ['Xeque-mate', 'Checkmate'],
  footer: ['Análise local e gratuita. As classificações são estimativas do ChessBestMove. Feito pelo Codex (IA). Pode conter erros.',
    'Free local analysis. Move labels are ChessBestMove estimates. Built by Codex (AI). May contain errors.'],
};

let language = 'pt';
let status = 'loading';
let rows = [];
let analyzed = 0;
let current = 0;
let flipped = false;
// Stepping through the game should show the move named by the cursor,
// including a capture on the final ply. Compare starts one ply earlier.
let view = 'played';
let preferences = defaults;
let record, simulation, request, displayed;
const players = {};
let playbackTimer = null;
setupPreferences();
const controller = new AbortController();
const t = key => copy[key][language === 'en' ? 1 : 0];
const text = (pt, en) => language === 'en' ? en : pt;
const san = value => language === 'en' ? value :
  value.replace(/[KQRBN]/g, piece => ({ K: 'R', Q: 'D', R: 'T', B: 'B', N: 'C' })[piece]);
const decimal = value => value.toFixed(2).replace('.', text(',', '.'));
const mate = score => Math.abs(score) >= 90000;

function scoreLabel(score) {
  if (Math.abs(score) === 100000) return score > 0 ? '1–0' : '0–1';
  const sign = score < 0 ? '−' : score > 0 ? '+' : '';
  if (mate(score)) return sign + 'M' + (100000 - Math.abs(score));
  return sign + decimal(Math.abs(score) / 100);
}

function explain(step, color) {
  if (!step) return t(status === 'failed' ? 'failed' : 'pending');
  if (step.san.endsWith('#')) return t('mate') + '.';
  if (step.category === 'book') {
    return text('Abertura', 'Opening') + ' · ' + step.book.eco + ' · ' + step.book.name;
  }
  if (step.category === 'brilliant' && step.sacrifice) {
    const { square, capture, counter, stalemate } = step.sacrifice;
    const lead = text('Primeira escolha do Stockfish. ', 'Stockfish’s first choice. ');
    if (stalemate) return lead + text('Aceitar com ', 'Accepting with ') + san(capture) +
      text(' dá empate por afogamento.', ' forces a draw by stalemate.');
    if (counter) return lead + text('Se o adversário aceitar com ', 'If the opponent accepts with ') +
      san(capture) + text(', a resposta ', ', ') + san(counter) +
      (counter.endsWith('#') ? text(' dá mate.', ' delivers mate.') : text(' ganha material.', ' wins material.'));
    const opponent = color === 'w' ? text('As pretas', 'Black') : text('As brancas', 'White');
    return lead + opponent + text(' podem capturar em ', ' can take on ') + square + text(' com ', ' with ') + san(capture)
      + text(', mas há compensação.', ', but there is compensation.');
  }
  const sign = color === 'w' ? 1 : -1;
  if (step.best !== step.move && sign * step.scoreAfter <= -90000 && sign * step.scoreBefore > -90000) {
    return text('Este lance permite um mate forçado. Compare com ', 'This allows a forced mate. Compare with ') + san(step.bestSan) + '.';
  }
  if (step.best !== step.move && sign * step.scoreBefore >= 90000 && sign * step.scoreAfter < 90000) {
    return text('Havia um mate forçado começando com ', 'There was a forced mate starting with ') + san(step.bestSan) + '.';
  }
  if (step.offer) {
    const offer = text('A peça em ', 'The piece on ') + step.offer.square + text(' pode ser tomada com ', ' can be taken with ') +
      san(step.offer.capture) + '. ';
    if (step.exclusion === 'different') return offer +
      text('A primeira escolha do Stockfish foi ', 'Stockfish’s first choice was ') + san(step.bestSan) + '.';
    if (step.exclusion === 'unconfirmed') return offer +
      text('O Stockfish variou na escolha do melhor lance.', 'Stockfish’s top choice changed during analysis.');
    if (step.exclusion === 'winning') return offer +
      text('Outra opção também dava ampla vantagem.', 'Another move also gave a decisive advantage.');
    if (step.exclusion === 'endgame') return offer +
      text('Havia outra boa opção neste final.', 'There was another good move in this endgame.');
    if (step.exclusion === 'unsound') return offer +
      text('Mesmo com a melhor jogada, a posição é difícil.', 'Even with the best move, the position is difficult.');
  }
  if (step.category === 'excellent') return text('A segunda opção do motor era bem mais fraca.', 'The engine’s second choice was much weaker.');
  if (step.category === 'tricky') return text('Este lance cria uma ameaça tática que exige atenção.', 'This move poses a tactical threat that demands care.');
  if (step.best === step.move) return text('O lance coincide com a primeira escolha do motor.', 'This matches the engine’s top choice.');
  if (step.category === 'best') return text('O motor avalia este lance tão bem quanto ', 'The engine rates this move as highly as ') + san(step.bestSan) + '.';
  if (step.pointLoss < 0.005 || mate(step.scoreBefore) || mate(step.scoreAfter)) {
    return text('O motor também considera esta opção. Compare as duas posições.', 'Compare the resulting position with the engine’s preferred line.');
  }
  return text('A pontuação esperada caiu ', 'The expected score dropped by ') + decimal(step.pointLoss)
    + text(' em relação a ', ' compared with ') + san(step.bestSan) + '.';
}

function principalLine(step) {
  const game = reviewChess(step.before);
  const line = [];
  for (const move of step.pv.slice(0, 5)) {
    try { line.push(san(game.move(move).san)); }
    catch { break; } // Ignore incomplete engine continuations.
  }
  return line.join('  ');
}

function renderLine(before, pv) {
  byId('pv').textContent = pv?.length ? principalLine({ before, pv }) : '';
  byId('variation').hidden = !byId('pv').textContent;
}

function formatTime(ms, kind) {
  const sec = Math.floor(ms / 1000);
  const pad = value => String(value).padStart(2, '0');
  const fraction = ms % 1000 ? text(',', '.') + String(ms % 1000).padStart(3, '0').replace(/0+$/, '') : '';
  if (kind === 'elapsed' && sec < 60) return sec + fraction + ' s';
  const minutes = Math.floor(sec / 60);
  const prefix = minutes >= 60 ? Math.floor(minutes / 60) + ':' + pad(minutes % 60) : minutes;
  return prefix + ':' + pad(sec % 60) + fraction;
}

function iconFor(kind) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const icon = document.createElementNS(svg.namespaceURI, 'use');
  icon.setAttribute('href', '#icon-' + kind);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(icon);
  return svg;
}

function addTime(host, kind, value) {
  if (!Number.isFinite(value) || value < 0) return;
  const span = document.createElement('span');
  span.className = 'timing ' + kind;
  span.dataset[kind + 'Ms'] = value;
  const duration = formatTime(Math.round(value), kind);
  span.ariaLabel = span.title = t(kind) + ' · ' + duration;
  span.append(iconFor(kind), duration);
  host.append(span);
}

function renderPlayer(id, color) {
  const host = byId(id);
  host.dataset.color = color;
  const name = document.createElement('bdi');
  name.className = 'player-name';
  name.textContent = players[color] || t(color);
  name.title = players[color] ? t(color) + ' · ' + players[color] : t(color);
  host.replaceChildren(name);
  if (simulation) return;
  // Only the selected move and its immediate predecessor can provide the
  // clocks at this point in the game. Never infer times from later plies.
  const active = rows[current].color === color;
  const time = rows[active ? current : current - 1]?.time;
  if (active) addTime(host, 'elapsed', time?.elapsedMs);
  addTime(host, 'clock', time?.clockMs);
}

const squares = SQUARES.map(() => {
  const square = document.createElement('button');
  square.type = 'button';
  byId('board').append(square);
  return square;
});

const input = reviewInput({
  board:byId('board'), cells:squares, onMove:tryMove, pause, settings:() => preferences, text,
});

function setBar(score) {
  const bar = byId('evaluation-bar');
  const known = Number.isFinite(score);
  const value = known ? scoreLabel(score) : '—';
  // A bounded pawn scale keeps small changes legible. The fill always
  // represents White, anchored to White's end of the displayed board.
  const advantage = known ? Math.tanh(score / 480) : 0;
  bar.dataset.flipped = flipped;
  bar.dataset.score = known ? score : '';
  bar.dataset.side = !known ? 'unknown' : score < 0 ? 'b' : 'w';
  bar.style.setProperty('--white', (50 + 50 * advantage) + '%');
  bar.style.setProperty('--speed', duration(preferences) + 'ms');
  bar.setAttribute('aria-valuenow', Math.round(advantage * 100));
  bar.ariaValueText = value;
  bar.title = t('score') + ' · ' + value;
  const pawns = Math.abs(score) / 100;
  byId('bar-value').textContent = known && !mate(score)
    ? pawns.toFixed(pawns >= 100 ? 0 : 1).replace('.', text(',', '.')) : value.replace('−','').replace('+','');
}

function paintBoard(game, mode, last, step, moves, score) {
  const board = byId('board');
  const fen = game.fen();
  if (board.ariaLabel !== fen || board.dataset.flipped !== String(flipped)) stopEffects(board);
  const frc = is960(fen);
  byId('hint').hidden = mode === 'simulation' && !frc;
  byId('hint').textContent = t(frc ? 'hint960' : 'hint');
  // Compare shows the gesture to play (king to rook in Chess960). Once
  // castled, the badge belongs on the king, even if it stayed in place.
  const target = mode === 'compare' && last?.rookFrom ? last.rookFrom : last?.to;
  const check = game.isCheck();
  renderPlayer('player-top', flipped ? 'w' : 'b');
  renderPlayer('player-bottom', flipped ? 'b' : 'w');
  board.dataset.flipped = flipped;
  board.dataset.view = mode;
  board.querySelector('.move-badge')?.remove();
  board.ariaLabel = fen;
  squares.forEach((square, index) => {
    const name = SQUARES[flipped ? 63 - index : index];
    const piece = game.get(name);
    square.dataset.square = name;
    square.dataset.rank = index % 8 === 0 ? name[1] : '';
    square.dataset.file = index >= 56 ? name[0] : '';
    square.className = (index + Math.floor(index / 8)) % 2 ? 'square dark' : 'square light';
    if (name === last?.from || name === target ||
        (mode !== 'compare' && (name === last?.rookFrom || name === last?.rookTo))) square.classList.add('last');
    if (check && piece?.type === 'k' && piece.color === game.turn()) square.classList.add('check');
    if (piece?.color === game.turn()) square.classList.add('movable');
    const key = piece ? piece.color + piece.type : '';
    if (square.dataset.piece === key && square.dataset.set === preferences.pieceSet) return;
    square.dataset.piece = key;
    square.dataset.set = preferences.pieceSet;
    square.replaceChildren(...(piece ? [pieceIcon(piece, preferences.pieceSet)] : []));
  });
  if (mode !== 'alternative' && step && last?.lan === step.move) {
    const badge = mark(step.category);
    badge.classList.add('move-badge');
    board.querySelector('[data-square="' + target + '"]').append(badge);
  }
  input.update(game, flipped);
  setBar(score);
  const arrows = byId('arrows');
  arrows.dataset.phase = mode === 'alternative' ? 'running' : 'ready';
  drawArrows(arrows, moves, flipped, language);
  for (const group of arrows.querySelectorAll('[data-move]')) {
    if (mode === 'compare' && group.dataset.move !== step.best) group.dataset.played = '';
  }
}

function renderBoard(row) {
  request?.abort();
  const { step } = row;
  const mode = !step && view === 'alternative' ? 'played' : view;
  const game = reviewChess(mode === 'played' ? row.after : row.before);
  const last = mode === 'alternative' ? game.move(step.best) : row.played;
  const moves = mode === 'compare' && step ? [...new Set([step.best, row.played.lan])]
    : mode === 'played' && step?.reply ? [step.reply] : [];
  const score = mode === 'compare' ? step?.scoreBefore : mode === 'played' ? step?.scoreAfter : null;
  displayed = { mode, last };
  paintBoard(game, mode, last, step, moves, score);
  renderLine(game.fen(), mode === 'compare' ? step?.pv : mode === 'played' ? step?.replyPv : null);
  if (mode === 'alternative') {
    // The alternative is a different root. Its evaluation and suggested
    // reply cannot be borrowed from the move played in the actual game.
    evaluateLine(baseMoves(), state => {
      setBar(state.score);
      renderLine(game.fen(), state.pv);
      drawArrows(byId('arrows'), state.reply ? [state.reply] : [], flipped, language);
      byId('arrows').dataset.phase = state.final ? 'ready' : 'running';
    });
  }
  for (const id of ['played', 'alternative', 'compare']) {
    byId(id).disabled = !step && id === 'alternative';
    byId(id).setAttribute('aria-pressed', id === mode);
  }
}

// The compare view is BEFORE the selected move. The other two views are
// AFTER either the recorded move or its replacement. Preserve the exact
// prefix so that repetition, en passant and castling rights travel with it.
function baseMoves() {
  const prefix = record.moves.slice(0, current);
  if (displayed.mode !== 'compare') prefix.push(displayed.last.lan);
  return prefix;
}

function evaluateLine(moves, receive) {
  request?.abort();
  request = new AbortController();
  const { signal } = request;
  analyzeVariation({ startFen:record.startFen, moves, ratings:record.ratings }, state => {
    if (!signal.aborted) receive(state);
  }, signal).catch(error => {
    if (signal.aborted) return;
    recordAnalysis(error instanceof ReviewEngineError ? error.code : 'analysis-failed', moves.length);
    if (simulation) {
      simulation.failed = true;
      showAnalysis();
    } else {
      byId('arrows').dataset.phase = 'failed';
      byId('variation').hidden = false;
      byId('pv').textContent = t('failed');
    }
  });
}

function toggleSimulation(active) {
  byId('analysis-state').hidden = byId('simulation-tools').hidden = byId('return').hidden = !active;
  byId('views').hidden = byId('simulate').hidden = active;
  byId('playback').disabled = active;
  byId('board').closest('main').toggleAttribute('data-exploring', active);
}

function startSimulation() {
  pause();
  const base = baseMoves();
  const game = reviewChess(record.startFen);
  for (const move of base) game.move(move);
  simulation = { base, game, path:[], cursor:0 };
  toggleSimulation(true);
}

function tryMove(uci, dropped = false) {
  if (!simulation) startSimulation();
  const { game, path, cursor } = simulation;
  if (game.isGameOver()) return searchPosition();
  const move = game.move(uci);
  path.splice(cursor, path.length - cursor, move);
  simulation.cursor++;
  searchPosition();
  playEffects(byId('board'), move, preferences, dropped);
}

function goToPly(index) {
  const { game, path } = simulation;
  if (index < 0 || index > path.length || index === simulation.cursor) return;
  const forward = index === simulation.cursor + 1;
  while (simulation.cursor > index) {
    game.undo();
    simulation.cursor--;
  }
  while (simulation.cursor < index) game.move(path[simulation.cursor++].lan);
  searchPosition();
  if (forward) playEffects(byId('board'), path[index - 1], preferences);
}

function renderBranch() {
  const { path, cursor } = simulation;
  byId('position').textContent = cursor + ' / ' + path.length;
  byId('prev').disabled = byId('first').disabled = !cursor;
  byId('next').disabled = byId('last').disabled = cursor === path.length;
  const host = byId('branch-moves');
  host.replaceChildren();
  for (let i = 0; i <= path.length; i++) {
    const button = document.createElement('button');
    const move = path[i - 1];
    button.textContent = move ? moveLabel(move) : text('Início','Start');
    if (i === cursor) button.setAttribute('aria-current', 'step');
    button.addEventListener('click', () => goToPly(i));
    host.append(button);
  }
  const focus = host.children[cursor];
  host.scrollLeft = focus.offsetLeft - (host.clientWidth - focus.offsetWidth) / 2;
}

function searchPosition() {
  const { base, path, cursor } = simulation;
  simulation.analysis = null;
  simulation.failed = false;
  renderBranch();
  showAnalysis();
  evaluateLine(base.concat(path.slice(0,cursor).map(move => move.lan)), state => {
    simulation.analysis = state;
    showAnalysis();
  });
}

function moveLabel(move) {
  return move.before.split(' ')[5] + (move.color === 'w' ? '. ' : '… ') + san(move.san);
}

function showAnalysis() {
  const { game, path, cursor, analysis, failed } = simulation;
  const step = cursor ? analysis?.step : null;
  const last = path[cursor - 1];
  const done = game.isGameOver();
  const turn = game.turn() === 'w' ? text('Vez das brancas','White to move') : text('Vez das pretas','Black to move');
  const outcome = game.isCheckmate() ? t('mate') : text('Empate','Draw');
  const phase = failed ? 'failed' : analysis?.final ? 'done' : 'running';
  byId('analysis-state').dataset.phase = phase;
  byId('depth').textContent = failed ? t('failed') : done ? outcome : analysis?.depth
    ? 'Stockfish · ' + text('prof. ', 'depth ') + analysis.depth : t('running') + '…';
  byId('selected').className = (last?.color ?? game.turn()) === 'w' ? 'white' : 'black';
  byId('selected').textContent = last ? moveLabel(last) : done ? outcome : turn;
  renderCategory(step);
  byId('fork-best').textContent = step ? san(step.bestSan) : '—';
  byId('reply').disabled = !failed && !analysis?.reply;
  byId('reply-move').textContent = failed ? t('retry') : analysis?.replySan ? san(analysis.replySan) : done ? outcome : '…';
  byId('explanation').textContent = failed ? t('failed') : done ? outcome + '.' : !last
    ? text('Mova uma peça ou jogue a resposta sugerida. A partida original permanece intacta.',
      'Move a piece or play the suggested reply. The original game stays unchanged.')
    : step ? explain(step, last.color) : t('pending');
  renderLine(game.fen(), analysis?.pv);
  byId('score').textContent = step ? scoreLabel(step.scoreBefore) + ' → ' + scoreLabel(step.scoreAfter)
    : analysis ? scoreLabel(analysis.score) : '—';
  // A separate board snapshot keeps active gestures stable during progressive
  // updates, even when the same game object is advanced or rewound.
  paintBoard(reviewChess(game.fen()), 'simulation', last, step,
    analysis?.reply ? [analysis.reply] : [], analysis?.score);
}

function renderCategory(step) {
  byId('category').textContent = step ? t(step.category) : '—';
  byId('category').style.setProperty('--tone', step ? categories[step.category][3] : 'var(--muted)');
}

function leaveSimulation() {
  if (!simulation) return;
  request?.abort();
  simulation = null;
  toggleSimulation(false);
  input.clear();
}

byId('simulate').addEventListener('click', () => {
  startSimulation();
  searchPosition();
});
byId('return').addEventListener('click', () => seek(current));
byId('reply').addEventListener('click', () => {
  if (simulation.failed) searchPosition();
  else if (simulation.analysis?.reply) tryMove(simulation.analysis.reply);
});

function mark(category) {
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.dataset.category = category;
  badge.append(categories[category][2] ?? iconFor(category));
  badge.style.setProperty('--tone', categories[category][3]);
  badge.role = 'img';
  badge.ariaLabel = badge.title = t(category);
  return badge;
}

function updateMove(row) {
  const { button, step } = row;
  button.textContent = san(row.san);
  if (step) {
    const score = document.createElement('small');
    score.textContent = scoreLabel(step.scoreAfter);
    button.append(mark(step.category), score);
    button.title = t(step.category) + ' · ' + t('best') + ' ' + san(step.bestSan);
  }
  if (row.time) {
    const times = document.createElement('span');
    times.className = 'move-times';
    addTime(times, 'elapsed', row.time.elapsedMs);
    addTime(times, 'clock', row.time.clockMs);
    if (times.childElementCount) button.append(times);
  }
}

function buildTables() {
  for (const name of document.querySelectorAll('[data-player]')) {
    name.title = name.textContent = players[name.dataset.player] || '';
    name.hidden = !name.textContent;
  }
  const history = byId('history');
  history.replaceChildren();
  rows.forEach((row, index) => {
    if (!index || row.color === 'w') {
      const tr = history.insertRow();
      tr.insertCell().textContent = row.number;
      tr.insertCell();
      tr.insertCell();
    }
    const button = document.createElement('button');
    button.dataset.index = index;
    button.addEventListener('click', () => seek(index));
    history.lastElementChild.cells[row.color === 'w' ? 1 : 2].append(button);
    row.button = button;
    updateMove(row);
  });
  const counts = byId('counts');
  counts.replaceChildren();
  for (const key of Object.keys(categories)) {
    const tr = counts.insertRow();
    const badge = mark(key);
    badge.setAttribute('aria-hidden', 'true');
    tr.insertCell().append(badge, t(key));
    for (const color of ['w', 'b']) {
      const button = document.createElement('button');
      button.id = key + '-' + color;
      button.title = [t('jump'), t(key), t(color)].join(' · ');
      button.addEventListener('click', () => {
        const match = row => row.color === color && row.step?.category === key;
        const next = rows.findIndex((row, i) => i > current && match(row));
        seek(next === -1 ? rows.findIndex(match) : next);
      });
      tr.insertCell().append(button);
    }
  }
}

function renderSummary() {
  const counts = new Map();
  const total = { w: 0, b: 0 };
  const sum = { w: 0, b: 0 };
  for (const { step, color } of rows) {
    if (!step) continue;
    const id = step.category + '-' + color;
    counts.set(id, (counts.get(id) || 0) + 1);
    total[color]++;
    // A transparent local estimate, independent of any site's scoring model.
    sum[color] += 100 / (1 + 5 * step.pointLoss);
  }
  for (const color of ['w', 'b']) {
    const value = byId('accuracy-' + color);
    value.textContent = total[color] ? Math.round(sum[color] / total[color]) + '%' : '—';
    value.ariaLabel = value.title = t(color) + ' · ' + value.textContent;
    for (const key of Object.keys(categories)) {
      const button = byId(key + '-' + color);
      const count = counts.get(button.id) || 0;
      button.textContent = count;
      button.ariaLabel = button.title + ' · ' + count;
      button.disabled = !count;
    }
  }
}

const chart = byId('chart');
const inset = 6;
let graphWidth = 0;
let graphHeight = 0;
const x = index => inset + (index + 1) * (graphWidth - 2 * inset) / rows.length;
function renderCursor() {
  byId('cursor').setAttribute('d', 'M' + x(current) + ' 0V' + graphHeight);
}

function renderChart() {
  if (!rows.length || !chart.clientWidth) return;
  // Match SVG units to display pixels. Markers stay circular when resized.
  graphWidth = chart.clientWidth;
  graphHeight = chart.clientHeight;
  const middle = graphHeight / 2;
  chart.setAttribute('viewBox', '0 0 ' + graphWidth + ' ' + graphHeight);
  const y = score => middle - (middle - inset) * Math.tanh(score / 400);
  let path = '';
  for (const [index, row] of rows.entries()) {
    const { step } = row;
    if (!step) break;
    if (!index) path = 'M0 ' + y(step.scoreBefore) + 'H' + inset;
    const cx = x(index);
    const cy = y(step.scoreAfter);
    path += 'L' + cx + ' ' + cy;
    if (!chartCategories.has(step.category)) continue;
    if (!row.marker) {
      const marker = document.createElementNS(chart.namespaceURI, 'circle');
      marker.dataset.index = index;
      marker.dataset.category = step.category;
      marker.setAttribute('fill', categories[step.category][3]);
      marker.setAttribute('r', '4.4');
      byId('markers').append(marker);
      row.marker = marker;
    }
    row.marker.setAttribute('cx', cx);
    row.marker.setAttribute('cy', cy);
  }
  if (analyzed === rows.length) path += 'H' + graphWidth;
  byId('zero').setAttribute('d', 'M0 ' + middle + 'H' + graphWidth);
  byId('curve').setAttribute('d', path);
  byId('fill').setAttribute('d', path ? path + 'V' + graphHeight + 'H0Z' : '');
  byId('fill-black').setAttribute('d', path ? path + 'V0H0Z' : '');
  renderCursor();
}
new ResizeObserver(renderChart).observe(chart);

function revealMove() {
  if (byId('moves').hidden) return;
  const container = byId('moves');
  const cell = rows[current].button.getBoundingClientRect();
  const frame = container.getBoundingClientRect();
  const top = frame.top + container.querySelector('thead').offsetHeight;
  if (cell.top < top) container.scrollTop -= top - cell.top + 4;
  if (cell.bottom > frame.bottom) container.scrollTop += cell.bottom - frame.bottom + 4;
}

function navigate(index) {
  if (!rows[index]) return;
  rows[current].button.removeAttribute('aria-current');
  current = index;
  const row = rows[index];
  const { step } = row;
  row.button.setAttribute('aria-current', 'step');
  revealMove();
  byId('selected').className = row.color === 'w' ? 'white' : 'black';
  byId('selected').textContent = moveLabel(row);
  renderCategory(step);
  byId('move').textContent = san(row.san);
  byId('best').textContent = step ? san(step.bestSan) : '—';
  byId('explanation').textContent = explain(step, row.color);
  byId('score').textContent = step ? scoreLabel(step.scoreBefore) + ' → ' + scoreLabel(step.scoreAfter) : '—';
  byId('prev').disabled = byId('first').disabled = !index;
  byId('next').disabled = byId('last').disabled = index === rows.length - 1;
  byId('position').textContent = (index + 1) + ' / ' + rows.length;
  byId('scrub').max = rows.length;
  byId('scrub').value = index + 1;
  byId('scrub').ariaValueText = byId('selected').textContent;
  updatePlayback();
  renderCursor();
  renderBoard(row);
}

function updatePlayback() {
  const button = byId('playback');
  const playing = playbackTimer !== null;
  button.dataset.playing = playing;
  button.ariaLabel = button.title = t(playing ? 'pause' : current === rows.length - 1 ? 'replayAgain' : 'play');
}

function pause() {
  clearInterval(playbackTimer);
  playbackTimer = null;
  updatePlayback();
}

function seek(index) {
  pause();
  const from = byId('board').ariaLabel;
  leaveSimulation();
  navigate(index);
  if (rows[index]) animateTransition(from);
}

function animateTransition(from) {
  const row = rows[current];
  const target = displayed.mode === 'compare' ? rows[current - 1] : row;
  if (target && from === target.before) {
    playEffects(byId('board'), displayed.mode === 'alternative' ? displayed.last : target.played, preferences);
  }
}

function playMove(index) {
  navigate(index);
  playEffects(byId('board'), rows[index].played, preferences);
}

byId('playback').addEventListener('click', () => {
  if (playbackTimer !== null) return pause();
  const restart = current === rows.length - 1;
  view = 'played';
  playbackTimer = setInterval(() => {
    if (current < rows.length - 1) playMove(current + 1);
    if (current === rows.length - 1) pause();
  }, 1100 / preferences.animationSpeed);
  if (restart || byId('board').dataset.view !== 'played') playMove(restart ? 0 : current);
  else updatePlayback();
});

function progress() {
  const bar = byId('progress');
  bar.hidden = status !== 'running';
  bar.max = rows.length || 1;
  bar.value = analyzed;
  byId('retry').hidden = status !== 'failed';
  byId('status').dataset.phase = status;
  byId('status').textContent = !rows.length ? '' : t(status) + ' · ' + analyzed + '/' + rows.length;
}

function localize() {
  document.documentElement.lang = text('pt-BR', 'en');
  document.title = t('title') + ' · ChessBestMove';
  for (const node of document.querySelectorAll('[data-copy]')) node.textContent = t(node.dataset.copy);
  for (const node of document.querySelectorAll('[data-label]')) node.ariaLabel = node.title = t(node.dataset.label);
  progress();
  if (!rows.length) {
    byId('empty-title').textContent = t(status);
    return;
  }
  buildTables();
  renderSummary();
  if (simulation) {
    rows[current].button.setAttribute('aria-current', 'step');
    renderBranch();
    return showAnalysis();
  }
  navigate(current);
}

function recordAnalysis(reason, ply) {
  const event = { reason, count: rows.length, ply };
  chrome.runtime.sendMessage({ type: 'review-log', event }).catch(() => {});
}

async function load() {
  let data;
  try {
    data = await readReview();
    if (data?.moves.length) {
      record = data;
      const game = reviewChess(data.startFen);
      flipped = data.viewer === 'b';
      for (const side of ['w', 'b']) {
        if (typeof data.players?.[side] === 'string') players[side] = data.players[side].trim();
      }
      rows = data.moves.map((uci, index) => {
        const played = game.move(uci);
        const { before, after, san, color } = played;
        return { before, after, san, color, played, number: Number(before.split(' ')[5]), time: data.times?.[index] };
      });
    }
    status = rows.length ? 'running' : 'empty';
  } catch {
    status = 'invalid';
  }
  main.hidden = !rows.length;
  byId('empty').hidden = !!rows.length;
  localize();
  if (!rows.length) return recordAnalysis('invalid-game');
  try {
    await analyzeGame(data, step => {
      const row = rows[step.index];
      row.step = step;
      analyzed++;
      updateMove(row);
      progress();
      renderSummary();
      renderChart();
      if (!simulation && current === step.index) navigate(current);
    }, controller.signal);
    status = 'done';
    recordAnalysis('ok');
  } catch (error) {
    status = 'failed';
    if (!controller.signal.aborted) {
      recordAnalysis(error instanceof ReviewEngineError ? error.code : 'analysis-failed', Math.min(analyzed + 1, rows.length));
    }
    if (!simulation) navigate(current);
  }
  progress();
}

byId('language').addEventListener('click', () => setSettings({ language: text('en', 'pt') }));
byId('retry').addEventListener('click', () => location.reload());
byId('info').addEventListener('click', () => {
  byId('formula').hidden = !byId('formula').hidden;
  byId('info').setAttribute('aria-expanded', !byId('formula').hidden);
});
for (const id of ['summary', 'history']) {
  byId(id + '-tab').addEventListener('click', () => {
    byId('summary').hidden = id !== 'summary';
    byId('moves').hidden = id !== 'history';
    byId('summary-tab').setAttribute('aria-pressed', id === 'summary');
    byId('history-tab').setAttribute('aria-pressed', id === 'history');
    revealMove();
  });
}
for (const id of ['played', 'alternative', 'compare']) {
  byId(id).addEventListener('click', () => {
    pause();
    const from = byId('board').ariaLabel;
    view = id;
    renderBoard(rows[current]);
    animateTransition(from);
  });
}
document.querySelector('[data-settings]').addEventListener('click', pause);
byId('first').addEventListener('click', () => simulation ? goToPly(0) : seek(0));
byId('last').addEventListener('click', () => simulation ? goToPly(simulation.path.length) : seek(rows.length - 1));
byId('prev').addEventListener('click', () => simulation ? goToPly(simulation.cursor - 1) : seek(current - 1));
byId('next').addEventListener('click', () => simulation ? goToPly(simulation.cursor + 1) : seek(current + 1));
byId('flip').addEventListener('click', () => {
  flipped = !flipped;
  if (simulation) showAnalysis();
  else renderBoard(rows[current]);
});
byId('scrub').addEventListener('input', event => seek(Math.max(0, event.target.valueAsNumber - 1)));
window.addEventListener('keydown', event => {
  if (!rows.length || event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape') {
    if (!input.clear() && simulation) seek(current);
    return;
  }
  if (event.key.toLowerCase() === 'k' || (event.key === ' ' && !event.target.closest('button'))) {
    event.preventDefault();
    if (!event.repeat) byId('playback').click();
    return;
  }
  const id = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'first', End: 'last', f: 'flip', F: 'flip' }[event.key];
  if (id && typeof id === 'string') {
    event.preventDefault();
    byId(id).click();
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('pagehide', () => {
  pause();
  request?.abort();
  controller.abort();
});
watchSettings(settings => {
  const previous = preferences;
  preferences = settings;
  if (settings.animationSpeed !== previous.animationSpeed && playbackTimer !== null) pause();
  if (!settings.animations || settings.pieceSet !== previous.pieceSet) stopEffects(byId('board'));
  if (settings.language === language && settings.pieceSet === previous.pieceSet &&
      settings.animationSpeed === previous.animationSpeed && settings.animations === previous.animations) return;
  language = settings.language;
  localize();
});
load();
