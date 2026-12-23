import { BOARD_THEMES, defaults, setSettings, watchSettings } from './settings.js';
import { PIECE_SETS } from './piece-sets.js';
import { playSound } from './board-effects.js';

const gear = `<svg aria-hidden="true" viewBox="0 0 24 24">
  <path d="M9.8 2h4.4l.6 2.6 2 .9 2.4-1.1 2.2 3.8L19.5 10v4l1.9 1.8-2.2 3.8-2.4-1.1-2 .9-.6 2.6H9.8l-.6-2.6-2-.9-2.4 1.1-2.2-3.8L4.5 14v-4L2.6 8.2l2.2-3.8 2.4 1.1 2-.9Z"/>
  <circle cx="12" cy="12" r="3.5"/>
</svg>`;

// The popup and diagnostics page have no chessboard SVG symbols.
function knight(id, side) {
  if (id !== 'default') return `<img src="pieces/${id}/${side}N.svg" draggable="false" alt="">`;
  return `<svg class="pref-knight ${side}" viewBox="0 0 48 48" aria-hidden="true">
    <path d="M12 36c1-8 10-9 10-15l-8 5-2 3-6-4 5-10 6-6V4l6 4 4-4 1 5c9 3 12 13 10 27Z"/>
    <path d="M13 34h22l4.5 6Q41 43 38 43H10Q7 43 8.5 40Z"/>
    <path d="M25 12c7 2 10 9 9 19M16 16l2-1m-7 7-.5 1M13 37h22" fill="none" stroke="var(--detail)"/>
  </svg>`;
}

const link = (url, name) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>`;

// All markup and outbound links come from bundled constants. The controls
// receive stored values separately, via checked/value and CSS properties.
function markup(t) {
  const tabs = {
    theme: t('Tema', 'Theme'), audio: t('Áudio', 'Audio'),
    animation: t('Animações', 'Animations'), credits: t('Créditos', 'Credits'),
  };
  const sets = [{ id: 'default', name: t('Padrão', 'Default') }, ...PIECE_SETS];
  const choice = (name, id, label, preview = '') => `<label class="pref-choice">
    <input type="radio" name="${name}" value="${id}">${preview}<span>${label}</span></label>`;
  const toggle = (name, label) => `<label class="pref-row">${label}
    <input id="pref-${name}" class="pref-switch" type="checkbox" role="switch" name="${name}"></label>`;
  return `
    <div class="pref-heading">
      <h2 id="pref-title">${t('Configurações', 'Settings')}</h2>
      <button id="pref-close" aria-label="${t('Fechar', 'Close')}" autofocus>
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
    </div>
    <div role="tablist" aria-labelledby="pref-title">
      ${Object.entries(tabs).map(([id, name]) => `<button role="tab" id="pref-tab-${id}"
        aria-controls="pref-page-${id}">${name}</button>`).join('')}
    </div>
    <section role="tabpanel" id="pref-page-theme" aria-labelledby="pref-tab-theme">
      <div class="pref-row">
        <span id="pref-mode">${t('Aparência', 'Appearance')}</span>
        <div class="pref-modes" role="group" aria-labelledby="pref-mode">
          ${choice('theme', 'dark', t('Escuro', 'Dark'))}
          ${choice('theme', 'light', t('Claro', 'Light'))}
        </div>
      </div>
      <div class="pref-row">
        <label for="pref-background">${t('Cor de fundo', 'Background')}</label>
        <div class="pref-colors">
          <input id="pref-background" type="color" name="background">
          <input id="pref-hex" type="text" aria-label="${t('Cor hexadecimal', 'Hex color')}" maxlength="7"
            spellcheck="false" autocomplete="off" pattern="#?[0-9a-fA-F]{6}">
          <button id="pref-reset">${t('Restaurar', 'Reset')}</button>
        </div>
      </div>
      <fieldset>
        <legend>${t('Tabuleiro', 'Chessboard')}</legend>
        <div class="pref-options">
          ${BOARD_THEMES.map(({id, name, light, dark}) => choice('boardTheme', id, t(...name),
            `<span aria-hidden="true" class="pref-swatch" style="--light:${light};--dark:${dark}"></span>`)).join('')}
        </div>
      </fieldset>
      <fieldset>
        <legend>${t('Peças', 'Pieces')}</legend>
        <div class="pref-options">
          ${sets.map(({id, name}) => choice('pieceSet', id, name,
            `<span aria-hidden="true" class="pref-pair">${knight(id,'w')}${knight(id,'b')}</span>`)).join('')}
        </div>
      </fieldset>
    </section>
    <section role="tabpanel" id="pref-page-audio" aria-labelledby="pref-tab-audio">
      ${toggle('audio', t('Sons dos lances', 'Move sounds'))}
      <div>
        <div class="pref-row"><label for="pref-volume">Volume</label><output for="pref-volume"></output></div>
        <input id="pref-volume" name="volume" type="range" min="0" max="1" step="0.05">
      </div>
      <button id="pref-preview">${t('Ouvir captura', 'Preview capture')}</button>
    </section>
    <section role="tabpanel" id="pref-page-animation" aria-labelledby="pref-tab-animation">
      ${toggle('animations', t('Animar movimentos e capturas', 'Animate moves and captures'))}
      <div>
        <div class="pref-row"><label for="pref-speed">${t('Velocidade', 'Speed')}</label><output for="pref-speed"></output></div>
        <input id="pref-speed" name="animationSpeed" type="range" min="0.5" max="2" step="0.25">
      </div>
      <div class="pref-demo" aria-hidden="true"></div>
      <button id="pref-motion">${t('Ver captura', 'Preview capture')}</button>
    </section>
    <section role="tabpanel" id="pref-page-credits" aria-labelledby="pref-tab-credits">
      <div>
        <h3>ChessBestMove <span id="pref-version"></span></h3>
        <p>${t('Feito pelo Codex, IA da OpenAI. Pode conter erros.', 'Made by Codex, an AI by OpenAI. May contain errors.')}</p>
        <div class="pref-links">
          ${link('https://github.com/KoalApenas/ChessBestMove', t('Projeto no GitHub', 'Project on GitHub'))}
          ${link('LICENSE.txt', 'GPL v3')}
          ${link('NOTICES.txt', t('Licenças e atribuições', 'Notices and licenses'))}
        </div>
      </div>
      <div>
        <h3>${t('Análise e aberturas', 'Analysis and openings')}</h3>
        <div class="pref-links">
          ${link('https://github.com/nmrugg/stockfish.js', 'Stockfish.js')}
          ${link('https://www.stockfish.online/', 'Stockfish.online')}
          ${link('https://github.com/jhlywa/chess.js', 'chess.js')}
          ${link('https://github.com/lichess-org/chess-openings', 'Lichess Openings')}
        </div>
      </div>
      <div>
        <h3>${t('Conjuntos de peças', 'Piece sets')}</h3>
        <p>${t('Padrão por ChessBestMove. Outros conjuntos disponíveis no', 'Default by ChessBestMove. Additional sets available on')}
          ${link('https://github.com/lichess-org/lila/tree/master/public/piece', 'Lichess')}.</p>
        ${PIECE_SETS.map(set => `<div class="pref-credit">${link(set.url, set.name)}
          <span>${set.author}</span> ${link(set.licenseUrl, set.license)}</div>`).join('')}
      </div>
    </section>
    <p role="alert" hidden>${t('Não foi possível salvar. Tente de novo.', 'Could not save. Please try again.')}</p>`;
}

const root = document.documentElement;

// Text directly on a custom canvas must remain readable even when its
// brightness is the opposite of the selected panel theme.
function canvas(background) {
  if (!background) {
    root.style.removeProperty('--canvas');
    delete root.dataset.canvas;
    return;
  }
  const rgb = background.slice(1).match(/../g).map(pair => {
    const n = parseInt(pair, 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  root.dataset.canvas = luminance > 0.18 ? 'light' : 'dark';
  root.style.setProperty('--canvas', background);
}

function applyAppearance(settings) {
  root.dataset.theme = settings.theme;
  root.dataset.animations = String(settings.animations);
  const board = BOARD_THEMES.find(theme => theme.id === settings.boardTheme);
  root.style.setProperty('--square-light', board.light);
  root.style.setProperty('--square-dark', board.dark);
  canvas(settings.background);
}

function motionPreview(demo, speed) {
  demo.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
  const duration = 450 / speed;
  demo.firstElementChild.animate([
    { transform:'translate(0,0)' }, { transform:'translate(200%,-100%)' },
  ], { duration, easing:'ease-in-out', fill:'forwards' });
  demo.lastElementChild.animate([
    { transform:'scale(1)', opacity:1 }, { transform:'scale(.5)', opacity:0 },
  ], { duration:duration * 0.48, delay:duration * 0.7, fill:'forwards' });
}

export function setupPreferences() {
  const button = document.querySelector('[data-settings]');
  const dialog = document.createElement('dialog');
  dialog.id = 'preferences';
  dialog.setAttribute('aria-labelledby', 'pref-title');
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', dialog.id);
  button.innerHTML = gear;
  document.body.append(dialog);

  const find = selector => dialog.querySelector(selector);
  const get = key => find('#pref-' + key);
  let current = defaults, language, tab = 'theme';

  function select(next, focus = false) {
    tab = next;
    for (const item of dialog.querySelectorAll('[role=tab]')) {
      const selected = item === get('tab-' + tab);
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
      find('#' + item.getAttribute('aria-controls')).hidden = !selected;
    }
    if (focus) get('tab-' + tab).focus();
  }

  function showRange(input) {
    const value = input.name === 'volume' ? Math.round(input.valueAsNumber * 100) + '%'
      : input.valueAsNumber.toLocaleString(language) + '×';
    input.setAttribute('aria-valuetext', value);
    find('output[for=' + input.id + ']').value = value;
  }

  function render() {
    if (language !== current.language) {
      language = current.language;
      dialog.innerHTML = markup((pt, en) => language === 'en' ? en : pt);
      get('version').textContent = 'v' + chrome.runtime.getManifest().version;
      select(tab, dialog.open);
    }
    for (const input of dialog.querySelectorAll('input[name]')) {
      const value = current[input.name];
      if (input.type === 'radio') input.checked = input.value === value;
      if (input.type === 'checkbox') input.checked = value;
      if (input.type === 'range') {
        input.value = value;
        showRange(input);
      }
    }
    const background = current.background || getComputedStyle(root).getPropertyValue('--bg').trim();
    get('background').value = background;
    get('hex').value = background;
    get('reset').disabled = !current.background;
    get('preview').disabled = current.volume === 0;
    get('motion').disabled = !current.animations;
    get('speed').disabled = !current.animations;
    const demo = find('.pref-demo');
    if (demo.dataset.set !== current.pieceSet) {
      demo.dataset.set = current.pieceSet;
      demo.innerHTML = knight(current.pieceSet, 'w') + knight(current.pieceSet, 'b');
    }
    if (!current.animations) demo.getAnimations({subtree:true}).forEach(animation => animation.cancel());
  }

  async function save(changes) {
    find('[role=alert]').hidden = true;
    try {
      await setSettings(changes);
    } catch {
      applyAppearance(current);
      render();
      find('[role=alert]').hidden = false;
    }
  }

  watchSettings(settings => {
    current = settings;
    applyAppearance(settings);
    button.title = button.ariaLabel = settings.language === 'en' ? 'Settings' : 'Configurações';
    if (dialog.open) render();
  });

  button.addEventListener('click', () => {
    render();
    select('theme');
    dialog.showModal();
  });

  dialog.addEventListener('keydown', event => {
    // Do not seek the game or flip the board while editing a color or slider.
    event.stopPropagation();
    if (event.target.getAttribute('role') !== 'tab') return;
    const tabs = [...dialog.querySelectorAll('[role=tab]')];
    const index = tabs.indexOf(event.target);
    const next = {
      ArrowRight:(index + 1) % tabs.length, ArrowLeft:(index + tabs.length - 1) % tabs.length,
      Home:0, End:tabs.length - 1,
    }[event.key];
    if (Number.isInteger(next)) {
      event.preventDefault();
      select(tabs[next].id.slice('pref-tab-'.length), true);
    }
  });

  dialog.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.getAttribute('role') === 'tab') select(target.id.slice('pref-tab-'.length));
    if (target === get('close')) dialog.close();
    if (target === get('reset')) save({ background:'' });
    if (target === get('preview')) playSound('capture', get('volume').valueAsNumber);
    if (target === get('motion')) motionPreview(find('.pref-demo'), get('speed').valueAsNumber);
  });

  dialog.addEventListener('input', ({target}) => {
    if (target.type === 'range') showRange(target);
    if (target === get('background')) {
      get('hex').value = target.value;
      canvas(target.value);
    }
  });

  dialog.addEventListener('change', ({target}) => {
    if (target === get('hex')) {
      const value = target.value.replace(/^#/, '');
      if (!/^[0-9a-f]{6}$/i.test(value)) return render();
      target.value = '#' + value.toLowerCase();
      save({ background:target.value });
      return;
    }
    const value = target.type === 'checkbox' ? target.checked
      : target.type === 'range' ? target.valueAsNumber : target.value;
    save({ [target.name]:value });
  });
}
