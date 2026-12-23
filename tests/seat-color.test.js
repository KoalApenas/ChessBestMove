import test from 'node:test';
import assert from 'node:assert/strict';
import { readSeat, reviewSeats, viewerColor } from '../src/review-data.js';

function element(classes, { name = '', hidden = false, transparent = false } = {}) {
  const tokens = new Set(classes.split(' '));
  return {
    classList: { contains: token => tokens.has(token) },
    matches: selector => selector.split(', ').some(token => token.startsWith('.') && tokens.has(token.slice(1))),
    closest: selector => hidden && selector === '[hidden]',
    checkVisibility: options => !(options.checkOpacity && transparent),
    getAttribute: () => null,
    textContent: name,
  };
}

test('prefer the visible clock for this seat over inactive clocks and labels', t => {
  const nodes = [
    element('clock-black clock-bottom', { hidden: true }),
    element('clock-black clock-bottom', { transparent: true }),
    element('clock-black clock-top'), element('player-black'), element('clock-white clock-bottom'),
    element('player-self', { hidden: true }),
    element('cc-user-username-component', { hidden: true, name: 'Old' }),
    element('cc-user-username-component', { name: 'New' }),
  ];
  const region = { ...element(''), querySelectorAll: selector => nodes.filter(node => node.matches(selector)) };
  globalThis.document = { querySelector: () => region };
  t.after(() => { delete globalThis.document; });
  assert.deepEqual(readSeat('bottom'), { name: 'New', color: 'w', self: false });
  assert.equal(readSeat('top').color, 'b');
  nodes.splice(0, nodes.length, element('clock-black'), element('player-white'));
  assert.equal(readSeat('bottom').color, 'b');
  nodes.splice(0, nodes.length, element('player-white'));
  assert.equal(readSeat('bottom').color, 'w');
  nodes.splice(0, nodes.length, element('clock-black', { hidden: true }));
  assert.equal(readSeat('bottom').color, null);
});

test('a late clock corrects a tentative color without keeping the profile on both sides', t => {
  globalThis.document = { querySelector: () => ({ pathname: '/member/alice' }) };
  t.after(() => { delete globalThis.document; });
  const mounting = reviewSeats({}, { name: 'Alice' }, false);
  assert.equal(viewerColor(mounting), 'w');
  const bottom = { name: 'ALICE', color: 'b' };
  const ready = reviewSeats({ color: 'w' }, bottom, true, mounting);
  assert.deepEqual(ready.players, { b: 'ALICE' });
  assert.equal(viewerColor(ready), 'b');
  const flipped = reviewSeats(bottom, { name: 'Bob', color: 'w' }, false, ready);
  assert.deepEqual(flipped.players, { w: 'Bob', b: 'ALICE' });
  assert.equal(viewerColor(flipped), 'b');
});

test('an explicit self marker wins if both seats briefly show the same name', () => {
  const top = { name: 'Alice', color: 'b' };
  const bottom = { name: 'Alice', color: 'w' };
  const first = reviewSeats({ ...top, self: true }, bottom, false);
  assert.deepEqual(first.players, { b: 'Alice' });
  assert.equal(first.viewer, 'b');
  const second = reviewSeats(top, { ...bottom, self: true }, false, first);
  assert.deepEqual(second.players, { w: 'Alice' });
  assert.equal(second.viewer, 'w');
});

test('visible player ratings follow the player on a flip and never leak to a replacement', t => {
  const nodes = [
    element('cc-user-username-component', { name:'Alice' }),
    element('cc-user-rating-component', { hidden:true, name:'(1488)' }),
    element('cc-user-rating-white', { name:'(625)' }),
    element('clock-white clock-bottom'),
  ];
  const region = { ...element(''), querySelectorAll: selector => nodes.filter(node => node.matches(selector)) };
  globalThis.document = { querySelector: () => region };
  t.after(() => { delete globalThis.document; });
  const alice = readSeat('bottom');
  assert.equal(alice.rating, 625);
  const bob = {name:'Bob', color:'b', rating:586};
  const first = reviewSeats(bob, alice, false);
  const flipped = reviewSeats({name:'Alice', color:'w'}, bob, true, first);
  assert.deepEqual(flipped.ratings, {w:625, b:586});
  const replaced = reviewSeats({name:'Other', color:'w'}, bob, true, flipped);
  assert.deepEqual(replaced.ratings, {b:586});
  for (const bad of ['1:23', '??', '(625) +10', '12500', '3.2s']) {
    nodes[2].textContent = bad;
    assert.equal(readSeat('bottom').rating, undefined);
  }
});
