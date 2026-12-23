import { strict as assert } from 'node:assert';
import { PIECE_SETS } from '../src/piece-sets.js';
import { BOARD_THEMES } from '../src/settings.js';

// The Chromium popup is height-limited. Vertical scrolling within the dialog
// is fine, but the dialog and its controls must fit horizontally.
async function checkFit(dialog) {
  const clipped = await dialog.evaluate(el => {
    const { top, left, right, bottom } = el.getBoundingClientRect();
    if (top < 0 || left < 0 || right > innerWidth || bottom > innerHeight) return 'dialog';
    const nodes = [el, ...el.querySelectorAll('*')];
    const wide = nodes.find(node => node.clientWidth && node.scrollWidth > node.clientWidth + 1);
    return wide ? wide.outerHTML.slice(0, 120) : null;
  });
  assert.equal(clipped, null, 'Settings overflow in the popup: ' + clipped);
}

async function checkPieces(studio, id, url) {
  await studio.waitForFunction(set => {
    const pieces = document.querySelectorAll('#board img.piece');
    return pieces.length === 32 && [...pieces].every(img =>
      img.parentElement.dataset.set === set && img.complete && img.naturalWidth &&
      img.naturalHeight && img.clientWidth && img.clientHeight);
  }, id);
  const images = await studio.locator('#board img.piece').evaluateAll(nodes =>
    nodes.map(img => [img.parentElement.dataset.piece, img.currentSrc]));
  assert.equal(new Set(images.map(([, src]) => src)).size, 12);
  for (const [piece, src] of images) {
    assert.equal(src, url + 'pieces/' + id + '/' + piece[0] + piece[1].toUpperCase() + '.svg');
  }
}

const rgb = hex => 'rgb(' + hex.slice(1).match(/../g).map(value => parseInt(value, 16)).join(', ') + ')';

async function checkPalette(studio, palette) {
  const squares = [['light', rgb(palette.light)], ['dark', rgb(palette.dark)]];
  await studio.waitForFunction(colors => colors.every(([square, color]) =>
    getComputedStyle(document.querySelector('#board button.' + square)).backgroundColor === color), squares);
}

// Record actual Web Audio gain ramps and board motion, without depending on
// the speed of the test host or on the presence of a physical audio device.
async function monitorEffects(page) {
  await page.evaluate(() => {
    window.effects = { gains: [], durations: [] };
    const ramp = AudioParam.prototype.linearRampToValueAtTime;
    AudioParam.prototype.linearRampToValueAtTime = function(value, when) {
      const result = ramp.call(this, value, when);
      window.effects.gains.push(value);
      return result;
    };
    const animate = Element.prototype.animate;
    Element.prototype.animate = function(frames, options) {
      const animation = animate.call(this, frames, options);
      if (this.closest('#board') && animation.id === 'chess-move') {
        window.effects.durations.push(animation.effect.getTiming().duration);
      }
      return animation;
    };
  });
}

async function play(studio, move) {
  await studio.evaluate(() => { window.effects = { gains: [], durations: [] }; });
  for (const square of [move.slice(0, 2), move.slice(2)]) {
    await studio.click('#board [data-square=' + square + ']');
  }
  await studio.locator('#board [data-square=' + move.slice(2) + '].last').waitFor();
  return studio.evaluate(() => window.effects);
}

export async function preferencesTest(context, url) {
  const popup = await context.newPage();
  const studio = await context.newPage();
  await popup.setViewportSize({ width: 416, height: 574 });
  await studio.emulateMedia({ reducedMotion: 'no-preference' });
  await popup.goto(url + 'popup.html');
  await studio.goto(url + 'studio.html');
  const dialog = popup.locator('#preferences[open]');
  const select = (group, value) => dialog.locator('label:has(input[name=' + group + '][value="' + value + '"])').click();
  const tab = async name => {
    await dialog.locator('#pref-tab-' + name).click();
    await checkFit(dialog);
  };
  const theme = async name => {
    for (const page of [studio, popup]) {
      await page.locator('html[data-theme=' + name + ']').waitFor({state:'attached'});
    }
  };
  await theme('dark');
  await checkPalette(studio, BOARD_THEMES[0]);
  assert.equal(await studio.locator('#board svg.piece').count(), 32);
  const dark = await studio.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  assert.equal(dark, rgb('#0b1522'));
  await popup.click('[data-settings]');
  assert.equal(await dialog.locator('#pref-title').textContent(), 'Configurações');
  await tab('theme');
  await select('theme', 'light');
  await theme('light');
  const light = await studio.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  assert.equal(light, rgb('#eef3f7'));
  for (const palette of BOARD_THEMES.slice(1)) {
    await select('boardTheme', palette.id);
    await checkPalette(studio, palette);
  }
  for (const set of PIECE_SETS) {
    await select('pieceSet', set.id);
    await checkPieces(studio, set.id, url);
  }
  await select('boardTheme', 'wood');
  const wood = BOARD_THEMES.find(item => item.id === 'wood');
  await checkPalette(studio, wood);
  await dialog.locator('#pref-hex').fill('#c1ddf3');
  await dialog.locator('#pref-hex').press('Tab');
  await studio.waitForFunction(color => getComputedStyle(document.documentElement).backgroundColor === color, rgb('#c1ddf3'));
  await popup.screenshot({ path:'artifacts/preferencias.png', animations:'disabled' });
  await studio.reload();
  await theme('light');
  await checkPieces(studio, PIECE_SETS.at(-1).id, url);
  await checkPalette(studio, wood);
  assert.equal(await studio.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), rgb('#c1ddf3'));
  await studio.screenshot({ path:'artifacts/treino-tema.png', animations:'disabled' });
  await dialog.locator('#pref-reset').click();
  await studio.waitForFunction(color => getComputedStyle(document.documentElement).backgroundColor === color, light);
  await select('boardTheme', 'default');
  await select('pieceSet', 'default');
  await studio.locator('#board svg.piece').first().waitFor();
  assert.equal(await studio.locator('#board svg.piece').count(), 32);
  await select('theme', 'dark');
  await theme('dark');

  await monitorEffects(popup);
  await monitorEffects(studio);
  await tab('audio');
  await popup.locator('#pref-volume').press('End');
  await popup.click('#pref-preview');
  const preview = await popup.evaluate(() => window.effects.gains);
  assert.equal(preview.length, 4);
  assert.equal(await dialog.locator('output[for=pref-volume]').textContent(), '100%');
  await popup.locator('#pref-volume').press('Home');
  await dialog.locator('#pref-preview:disabled').waitFor();
  await popup.locator('#pref-volume').press('End');
  await dialog.locator('#pref-preview:enabled').waitFor();

  await tab('animation');
  await popup.locator('#pref-speed').press('Home');
  await popup.click('#pref-motion');
  assert.equal(await dialog.locator('.pref-demo').evaluate(el => el.getAnimations({subtree:true}).length), 2);
  async function syncSpeed(speed) {
    await studio.click('[data-settings]');
    await studio.click('#pref-tab-animation');
    await studio.waitForFunction(value => document.querySelector('#pref-speed').valueAsNumber === value, speed);
    await studio.click('#pref-close');
  }
  await syncSpeed(0.5);
  const slow = await play(studio, 'e2e4');
  assert.deepEqual(slow.gains, preview.slice(0, 2));
  assert.equal(slow.durations.length, 1);
  await popup.locator('#pref-speed').press('End');
  await syncSpeed(2);
  const fast = await play(studio, 'd7d5');
  assert.equal(fast.durations.length, 1);
  assert.equal(slow.durations[0], 4 * fast.durations[0]);
  await tab('audio');
  await popup.uncheck('#pref-audio');
  await tab('animation');
  await popup.uncheck('#pref-animations');
  await dialog.locator('#pref-speed:disabled').waitFor();
  await studio.locator('html[data-animations=false]').waitFor({state:'attached'});
  assert.deepEqual(await play(studio, 'e4d5'), { gains:[], durations:[] });

  await tab('credits');
  const links = await dialog.locator('#pref-page-credits a').evaluateAll(nodes => nodes.map(a => a.href));
  for (const href of ['https://github.com/KoalApenas/ChessBestMove', url + 'NOTICES.txt', url + 'LICENSE.txt',
    ...PIECE_SETS.flatMap(set => [set.url, set.licenseUrl])]) {
    assert.ok(links.includes(href), 'Missing credit ' + href);
  }
  const notices = await popup.evaluate(async () => Promise.all(
    ['NOTICES.txt', 'pieces/fantasy/LICENSE.txt', 'pieces/chessnut/LICENSE.txt']
      .map(async path => (await fetch(chrome.runtime.getURL(path))).text())
  ));
  for (const { name } of PIECE_SETS) assert.ok(notices[0].includes(name));
  assert.match(notices[1], /Copyright \(c\) Maurizio Monge/);
  assert.match(notices[2], /Apache License\s+Version 2\.0/);
  await popup.click('#pref-close');
  await popup.click('#language');
  await popup.getByRole('button', { name:'Settings', exact:true }).click();
  assert.equal(await dialog.locator('#pref-title').textContent(), 'Settings');
  await checkFit(dialog);
  await tab('audio');
  assert.equal(await popup.isChecked('#pref-audio'), false);
  await tab('animation');
  assert.equal(await popup.isChecked('#pref-animations'), false);
  await tab('credits');
  await dialog.getByText('Project on GitHub').waitFor();
  await popup.keyboard.press('Escape');
  await dialog.waitFor({ state:'hidden' });
  await popup.click('#language');
  await popup.getByRole('button', { name:'Configurações' }).waitFor();
  await popup.evaluate(() => chrome.storage.local.remove([
    'theme', 'pieceSet', 'boardTheme', 'background', 'volume', 'audio', 'animations', 'animationSpeed',
  ]));
  await studio.close();
  await popup.close();
  console.log('Preferences, all packaged pieces and palettes, audio, motion and credits passed.');
}
