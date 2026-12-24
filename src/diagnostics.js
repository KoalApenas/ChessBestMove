import { watchSettings } from './settings.js';
import { localize, text } from './panel-language.js';
import { REVIEW_LOG_KEY, logEntries, readReviewLog } from './review-log.js';
import { setupPreferences } from './preferences.js';

const stages = {
  read: ['Leitura', 'Reading moves'],
  open: ['Abertura da aba', 'Opening tab'],
  analysis: ['Análise', 'Analysis'],
};
const reasons = {
  ok: ['Concluída', 'Completed'],
  'invalid-move': ['Lance não reconhecido', 'Unrecognized move'],
  'board-mismatch': ['A lista não corresponde ao tabuleiro', 'Moves do not match the board'],
  'missing-list': ['Lista de lances ausente', 'Move list missing'],
  'invalid-game': ['Partida inválida', 'Invalid game'],
  'invalid-setup': ['Posição inicial indisponível ou inválida', 'Starting position missing or invalid'],
  'open-failed': ['Não foi possível abrir a aba', 'Could not open the tab'],
  engine: ['Falha no motor local', 'Local engine failed'],
  timeout: ['Tempo de espera esgotado', 'Timed out'],
  'analysis-failed': ['Análise interrompida', 'Analysis interrupted'],
  unreadable: ['Histórico ilegível', 'Unreadable history'],
  'too-long': ['Partida acima do limite', 'Game exceeds the length limit'],
};
const sources = {
  standard: ['Notação internacional', 'International notation'],
  localized: ['Notação traduzida', 'Localized notation'],
  mixed: ['Notação mista', 'Mixed notation'],
  tracked: ['Histórico acompanhado', 'Tracked history'],
  unknown: ['Origem desconhecida', 'Unknown source'],
};
const labels = {
  ply: ['Meio-lance', 'Ply'], count: ['Total', 'Total'], icons: ['Ícones', 'Icons'],
  promotions: ['Promoções', 'Promotions'], localized: ['Iniciais locais', 'Local initials'], checks: ['Xeques', 'Checks'],
};

const clear = document.querySelector('#clear');
const error = document.querySelector('#error');
const empty = document.querySelector('#empty');
const list = document.querySelector('#entries');
document.querySelector('#version').textContent = 'v' + chrome.runtime.getManifest().version;
let events;
setupPreferences();

function element(tag, content) {
  const node = document.createElement(tag);
  node.textContent = content;
  return node;
}

function row(entry) {
  const item = document.createElement('li');
  item.dataset.stage = entry.stage;
  item.dataset.reason = entry.reason;
  const header = document.createElement('div');
  header.className = 'event';
  const date = new Date(entry.at);
  const time = element('time', date.toLocaleString(document.documentElement.lang));
  time.dateTime = date.toISOString();
  header.append(element('strong', text(...stages[entry.stage])), element('span', text(...reasons[entry.reason])), time);
  item.append(header);
  const details = entry.source ? [text(...sources[entry.source])] : [];
  for (const [key, label] of Object.entries(labels)) {
    if (entry[key] != null) details.push(text(...label) + ' ' + entry[key]);
  }
  if (details.length) item.append(element('p', details.join(' · ')));
  return item;
}

function render() {
  document.title = document.querySelector('h1').textContent + ' · ChessBestMove';
  if (!events) return;
  list.replaceChildren(...events.map(row));
  empty.hidden = !!events.length;
  clear.disabled = !events.length;
}

watchSettings(({ language }) => {
  if (localize(language)) render();
});
clear.addEventListener('click', async () => {
  clear.disabled = true;
  const success = await chrome.runtime.sendMessage({ type: 'clear-review-log' }).catch(() => false);
  error.hidden = !!success;
  render();
});
chrome.storage.session.onChanged.addListener(changes => {
  if (!changes[REVIEW_LOG_KEY]) return;
  events = logEntries(changes[REVIEW_LOG_KEY].newValue);
  error.hidden = true;
  render();
});
readReviewLog().then(entries => {
  events ??= entries;
  render();
}, () => { error.hidden = false; });
