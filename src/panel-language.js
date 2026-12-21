import { setSettings } from './settings.js';

// Keep the original Portuguese strings alongside their English translations.
const button = document.getElementById('language');
const texts = [...document.querySelectorAll('[data-en]')].map(node => [node, node.textContent]);
const labels = [...document.querySelectorAll('[data-label-en]')].map(node => [node, node.ariaLabel]);
let current;

button.addEventListener('click', () => setSettings({ language: current === 'en' ? 'pt' : 'en' }));

export function localize(language) {
  if (current === language) return false;
  current = language;
  const english = current === 'en';
  document.documentElement.lang = english ? 'en' : 'pt-BR';
  button.textContent = english ? 'PT' : 'EN';
  button.title = english ? 'Mudar para português' : 'Switch to English';
  for (const [node, pt] of texts) node.textContent = english ? node.dataset.en : pt;
  for (const [node, pt] of labels) {
    node.ariaLabel = english ? node.dataset.labelEn : pt;
    if (node.hasAttribute('title')) node.title = node.ariaLabel;
  }
  return true;
}

export function text(pt, en) {
  return current === 'en' ? en : pt;
}

export function description(personality) {
  return {
    default: text('Busca o melhor lance da posição.', 'Looks for the best move.'),
    sacrifice: text('Busca o máximo de sacrifícios brilhantes.', 'Aims for as many brilliant sacrifices as possible.'),
    noob: text('Busca o pior lance da posição.', 'Looks for the worst move.'),
    tricky: text('Busca o selo Traiçoeiro com sacrifícios ou ameaças.',
      'Seeks the Tricky badge with tough threats or sacrifices.'),
  }[personality];
}
