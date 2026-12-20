import { Chess, SQUARES } from 'chess.js';
import { drawArrows } from './arrows.js';
import { watchSettings, setSettings } from './settings.js';
import { readReview } from './review-store.js';
import { analyzeGame } from './review-engine.js';

const byId = id => document.getElementById(id);
const main = document.querySelector('main');
const categories = {
  brilliant: ['Brilhante', 'Brilliant', '!!', '#4de7ee'],
  excellent: ['Excelente', 'Excellent', '!', '#c4adff'],
  tricky: ['Traiçoeiro', 'Tricky', '!?', '#ffadce'],
  best: ['Melhor', 'Best', '★', '#53edbf'],
  great: ['Ótimo', 'Great', '↑', '#8bc3ff'],
  good: ['Bom', 'Good', '✓', '#bade90'],
  inaccuracy: ['Impreciso', 'Inaccuracy', '?!', '#f1d566'],
  mistake: ['Erro', 'Mistake', '?', '#ffad64'],
  miss: ['Chance perdida', 'Miss', '×', '#ff957d'],
  blunder: ['Capivarada', 'Blunder', '??', '#ff7885'],
};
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
  formula: ['Cada lance vale 100 ÷ (1 + perda em peões). A precisão de cada cor é a média de seus lances já analisados.',
    'Each move scores 100 ÷ (1 + loss in pawns). Each side’s accuracy is the average of its analyzed moves.'],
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
let view = 'compare';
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
  const sign = color === 'w' ? 1 : -1;
  if (step.best !== step.move && sign * step.scoreAfter <= -90000 && sign * step.scoreBefore > -90000) {
    return text('Este lance permite um mate forçado. Compare com ', 'This allows a forced mate. Compare with ') + san(step.bestSan) + '.';
  }
  if (step.best !== step.move && sign * step.scoreBefore >= 90000 && sign * step.scoreAfter < 90000) {
    return text('Havia um mate forçado começando com ', 'There was a forced mate starting with ') + san(step.bestSan) + '.';
  }
  if (step.category === 'brilliant') return text('A peça fica exposta, mas a posição se sustenta na análise.', 'The piece is exposed, but the position holds up in analysis.');
  if (step.category === 'excellent') return text('A segunda opção do motor era bem mais fraca.', 'The engine’s second choice was much weaker.');
  if (step.category === 'tricky') return text('Este lance cria uma ameaça tática que exige atenção.', 'This move poses a tactical threat that demands care.');
  if (step.best === step.move) return text('O lance coincide com a primeira escolha do motor.', 'This matches the engine’s top choice.');
  if (step.loss <= 0 || mate(step.scoreBefore) || mate(step.scoreAfter)) {
    return text('O motor também considera esta opção. Compare as duas posições.', 'Compare the resulting position with the engine’s preferred line.');
  }
  return text('Perda estimada de ', 'Estimated loss of ') + decimal(step.loss / 100)
    + (step.loss === 100 ? text(' peão', ' pawn') : text(' peões', ' pawns'))
    + text(' em relação a ', ' compared with ') + san(step.bestSan) + '.';
}

function principalLine(step) {
  const game = new Chess(step.before);
  const line = [];
  for (const move of step.pv.slice(0, 5)) {
    try { line.push(san(game.move(move).san)); }
    catch { break; } // Ignore incomplete engine continuations.
  }
  return line.join('  ');
}

const squares = SQUARES.map(() => {
  const square = document.createElement('div');
  byId('board').append(square);
  return square;
});

function renderBoard(row) {
  const best = row.step?.best;
  const mode = best ? view : 'played';
  const game = new Chess(mode === 'played' ? row.after : row.before);
  if (mode === 'alternative') game.move(best);
  const last = mode === 'alternative' ? best : row.move;
  const check = game.isCheck();
  byId('board').ariaLabel = game.fen();
  squares.forEach((square, index) => {
    const name = SQUARES[flipped ? 63 - index : index];
    const piece = game.get(name);
    square.dataset.square = name;
    square.dataset.rank = index % 8 === 0 ? name[1] : '';
    square.dataset.file = index >= 56 ? name[0] : '';
    square.className = (index + Math.floor(index / 8)) % 2 ? 'square dark' : 'square light';
    if (name === last.slice(0, 2) || name === last.slice(2, 4)) square.classList.add('last');
    if (check && piece?.type === 'k' && piece.color === game.turn()) square.classList.add('check');
    const key = piece ? piece.color + piece.type : '';
    if (square.dataset.piece === key) return;
    square.dataset.piece = key;
    square.replaceChildren();
    if (!piece) return;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const symbol = document.createElementNS(svg.namespaceURI, 'use');
    symbol.setAttribute('href', '#piece-' + piece.type);
    svg.setAttribute('class', 'piece ' + piece.color);
    svg.append(symbol);
    square.append(svg);
  });
  const arrows = byId('arrows');
  // Compare both choices from the same position. The two other views show
  // the actual resulting positions, including captures and promotions.
  const moves = mode === 'compare' ? [...new Set([best, row.move])] : [];
  drawArrows(arrows, moves, flipped, language);
  for (const group of arrows.querySelectorAll('[data-move]')) {
    if (group.dataset.move !== best) group.dataset.played = '';
  }
  for (const id of ['played', 'alternative', 'compare']) {
    byId(id).disabled = !best && id !== 'played';
    byId(id).setAttribute('aria-pressed', id === mode);
  }
}

function mark(category) {
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = categories[category][2];
  badge.style.setProperty('--tone', categories[category][3]);
  badge.title = t(category);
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
}

function buildTables() {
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
    button.addEventListener('click', () => navigate(index));
    history.lastElementChild.cells[row.color === 'w' ? 1 : 2].append(button);
    row.button = button;
    updateMove(row);
  });
  const counts = byId('counts');
  counts.replaceChildren();
  for (const key of Object.keys(categories)) {
    const tr = counts.insertRow();
    tr.insertCell().append(mark(key), t(key));
    for (const color of ['w', 'b']) {
      const button = document.createElement('button');
      button.id = key + '-' + color;
      button.title = [t('jump'), t(key), t(color)].join(' · ');
      button.addEventListener('click', () => {
        const match = row => row.color === color && row.step?.category === key;
        const next = rows.findIndex((row, i) => i > current && match(row));
        navigate(next === -1 ? rows.findIndex(match) : next);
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
    sum[color] += 100 / (1 + step.loss / 100);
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

const x = index => (index + 1) * 600 / rows.length;
function renderChart() {
  // Compress extreme positions while preserving the zero line.
  const y = score => 50 - 45 * Math.tanh(score / 400);
  let path = '';
  for (const [index, { step }] of rows.entries()) {
    if (!step) break;
    if (!index) path = 'M0 ' + y(step.scoreBefore);
    path += 'L' + x(index) + ' ' + y(step.scoreAfter);
  }
  byId('curve').setAttribute('d', path);
  byId('fill').setAttribute('d', path ? path + 'V50H0Z' : '');
}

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
  byId('selected').textContent = row.number + (row.color === 'w' ? '. ' : '… ') + san(row.san);
  byId('category').textContent = step ? t(step.category) : '—';
  byId('category').style.setProperty('--tone', step ? categories[step.category][3] : 'var(--muted)');
  byId('move').textContent = san(row.san);
  byId('best').textContent = step ? san(step.bestSan) : '—';
  byId('explanation').textContent = explain(step, row.color);
  byId('pv').textContent = step ? principalLine(step) : '';
  byId('variation').hidden = !byId('pv').textContent;
  byId('score').textContent = step ? scoreLabel(step.scoreBefore) + ' → ' + scoreLabel(step.scoreAfter) : '—';
  byId('prev').disabled = byId('first').disabled = !index;
  byId('next').disabled = byId('last').disabled = index === rows.length - 1;
  byId('position').textContent = (index + 1) + ' / ' + rows.length;
  byId('scrub').max = rows.length;
  byId('scrub').value = index + 1;
  byId('scrub').ariaValueText = byId('selected').textContent;
  byId('cursor').setAttribute('d', 'M' + x(index) + ' 0V100');
  renderBoard(row);
}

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
  navigate(current);
}

async function load() {
  let data;
  try {
    data = await readReview();
    if (data?.moves.length) {
      const game = new Chess(data.startFen);
      rows = data.moves.map(uci => {
        const { before, after, san, color, lan } = game.move(uci);
        return { before, after, san, color, move: lan, number: Number(before.split(' ')[5]) };
      });
    }
    status = rows.length ? 'running' : 'empty';
  } catch {
    status = 'invalid';
  }
  main.hidden = !rows.length;
  byId('empty').hidden = !!rows.length;
  localize();
  if (!rows.length) return;
  try {
    await analyzeGame(data, step => {
      const row = rows[step.index];
      row.step = step;
      analyzed++;
      updateMove(row);
      progress();
      renderSummary();
      renderChart();
      if (current === step.index) navigate(current);
    }, controller.signal);
    status = 'done';
  } catch {
    status = 'failed';
    navigate(current);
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
    view = id;
    renderBoard(rows[current]);
  });
}
byId('first').addEventListener('click', () => navigate(0));
byId('last').addEventListener('click', () => navigate(rows.length - 1));
byId('prev').addEventListener('click', () => navigate(current - 1));
byId('next').addEventListener('click', () => navigate(current + 1));
byId('flip').addEventListener('click', () => {
  flipped = !flipped;
  renderBoard(rows[current]);
});
byId('scrub').addEventListener('input', event => navigate(Math.max(0, event.target.valueAsNumber - 1)));
window.addEventListener('keydown', event => {
  if (!rows.length || event.ctrlKey || event.altKey || event.metaKey) return;
  const id = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'first', End: 'last', f: 'flip', F: 'flip' }[event.key];
  if (id && typeof id === 'string') {
    event.preventDefault();
    byId(id).click();
  }
});
window.addEventListener('pagehide', () => controller.abort());
watchSettings(settings => {
  if (settings.language === language) return;
  language = settings.language;
  localize();
});
load();
