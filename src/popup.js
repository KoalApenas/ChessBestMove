import { watchSettings, setSettings } from './settings.js';
import { description, localize, text } from './panel-language.js';

const enabled = document.querySelector('#enabled');
const state = document.querySelector('#state');
const choices = document.querySelectorAll('input[type="radio"]');
const unrated = document.querySelector('#unrated');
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
  unrated.checked = settings.unrated;
});

enabled.addEventListener('change', () => setSettings({ enabled: enabled.checked }));
unrated.addEventListener('change', () => setSettings({ unrated: unrated.checked }));
for (const choice of choices) {
  choice.addEventListener('change', () => setSettings({ [choice.name]: choice.value }));
}
