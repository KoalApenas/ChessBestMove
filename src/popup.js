import { watchSettings, setSettings } from './settings.js';
import { description, localize, text } from './panel-language.js';

const enabled = document.querySelector('#enabled');
const state = document.querySelector('#state');
const choices = document.querySelectorAll('input[type="radio"]');
const human = document.querySelector('#human');
const dialog = document.querySelector('#human-dialog');
document.querySelector('#studio').href = chrome.runtime.getURL('studio.html');

watchSettings(settings => {
  if (localize(settings.language)) {
    for (const profile of document.querySelectorAll('.profiles label')) {
      profile.querySelector('small').textContent = description(profile.querySelector('input').value);
    }
  }
  enabled.checked = settings.enabled;
  state.textContent = settings.enabled ? text('Ativado', 'On') : text('Desativado', 'Off');
  for (const choice of choices) choice.checked = settings[choice.name] === choice.value;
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
  choice.addEventListener('change', () => setSettings({ [choice.name]: choice.value }));
}
