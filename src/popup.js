import { watchSettings, setSettings, normalizeFriend } from './settings.js';
import { description, localize, text } from './panel-language.js';

const enabled = document.querySelector('#enabled');
const state = document.querySelector('#state');
const choices = document.querySelectorAll('input[type="radio"]');
const dialog = document.querySelector('#friend-dialog');
const friend = document.querySelector('#friend');
const error = document.querySelector('#error');
let savedFriend = '';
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
  savedFriend = settings.friend;
  document.querySelector('#friend-status').textContent = savedFriend ? '@' + savedFriend : text('Configurar', 'Set up');
});

enabled.addEventListener('change', () => setSettings({ enabled: enabled.checked }));
for (const choice of choices) {
  choice.addEventListener('change', () => setSettings({ [choice.name]: choice.value }));
}

document.querySelector('#manage-friend').addEventListener('click', () => {
  friend.value = savedFriend;
  error.textContent = '';
  dialog.showModal();
  friend.focus();
});
document.querySelector('#close').addEventListener('click', () => dialog.close());
document.querySelector('#clear-friend').addEventListener('click', async () => {
  await setSettings({ friend: '' });
  dialog.close();
});
document.querySelector('#friend-form').addEventListener('submit', async event => {
  event.preventDefault();
  const name = normalizeFriend(friend.value);
  if (!name) {
    error.textContent = text('Use de 2 a 32 letras, números, hífens ou sublinhados.',
      'Use 2–32 letters, digits, hyphens or underscores.');
    return friend.focus();
  }
  await setSettings({ friend: name });
  dialog.close();
});
