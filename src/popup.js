import { watchSettings, setSettings } from './settings.js';

const enabled = document.querySelector('#enabled');
const state = document.querySelector('#state');
const choices = document.querySelectorAll('input[type="radio"]');
document.querySelector('#studio').href = chrome.runtime.getURL('studio.html');

watchSettings(settings => {
  enabled.checked = settings.enabled;
  state.textContent = settings.enabled ? 'Ativado' : 'Desativado';
  for (const choice of choices) choice.checked = settings[choice.name] === choice.value;
});

enabled.addEventListener('change', () => setSettings({ enabled: enabled.checked }));
for (const choice of choices) {
  choice.addEventListener('change', () => setSettings({ [choice.name]: choice.value }));
}
