import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REVIEW_LOG_KEY, recordReviewEvent, readReviewLog, clearReviewLog } from '../src/review-log.js';

function session(t) {
  const data = { 'review:other': { game: 'keep' } };
  const storage = {
    get: async key => ({ [key]: structuredClone(data[key]) }),
    set: async changes => Object.assign(data, structuredClone(changes)),
    remove: async key => { delete data[key]; },
  };
  globalThis.chrome = { storage: { session: storage } };
  t.after(() => { delete globalThis.chrome; });
  return { data, storage };
}

test('the session log allows only defined codes and bounded integer counters', async t => {
  const { data } = session(t);
  const allowed = {
    stage: 'read', reason: 'invalid-move', source: 'mixed',
    ply: 92, count: 96, icons: 33, promotions: 1, localized: 1, checks: 0,
  };
  assert.equal(await recordReviewEvent({
    ...allowed, at: 1, moves: ['c2c1q'], san: 'c1=D+', players: {w:'private'}, url: 'private',
    gameId: 123, fen: 'private', message: 'private', error: { stack:'private' },
  }), true);
  const [{at, ...entry}] = data[REVIEW_LOG_KEY];
  assert.ok(Number.isSafeInteger(at) && at > 1);
  assert.deepEqual(entry, allowed);
  assert.equal(await recordReviewEvent({
    stage:'open', reason:'ok', source:'private', count:'23', ply:-1, icons:40000,
    promotions:true, localized:Infinity, checks:1.5,
  }), true);
  assert.deepEqual(Object.keys(data[REVIEW_LOG_KEY][0]).sort(), ['at','reason','stage']);
  for (const input of [null, {}, {stage:'read',reason:'private'}, {stage:['read'],reason:'ok'}]) {
    assert.equal(await recordReviewEvent(input), false);
  }
  assert.equal((await readReviewLog()).length, 2);
});

test('concurrent writes are newest first, bounded, and ordered with clear without deleting reviews', async t => {
  const { data } = session(t);
  const add = ply => recordReviewEvent({stage:'analysis', reason:'ok', ply});
  const saved = await Promise.all(Array.from({length:40}, (_, i) => add(i + 1)));
  assert.ok(saved.every(Boolean));
  assert.deepEqual((await readReviewLog()).map(event => event.ply), Array.from({length:32}, (_, i) => 40 - i));
  await Promise.all([add(41), clearReviewLog(), add(42)]);
  assert.deepEqual((await readReviewLog()).map(event => event.ply), [42]);
  assert.equal(await clearReviewLog(), true);
  assert.deepEqual(await readReviewLog(), []);
  assert.deepEqual(data, { 'review:other': { game: 'keep' } });
});

test('an unavailable session or malformed prior record cannot break subsequent logging', async t => {
  const { storage, data } = session(t);
  const get = storage.get;
  storage.get = async () => { throw Error('unavailable'); };
  assert.equal(await recordReviewEvent({stage:'read', reason:'ok'}), false);
  storage.get = get;
  data[REVIEW_LOG_KEY] = [null, {stage:'read', reason:'ok', at:Infinity}, {stage:'open', reason:'ok', at:1, fen:'private'}];
  assert.equal(await recordReviewEvent({stage:'analysis',reason:'timeout'}), true);
  assert.equal(data[REVIEW_LOG_KEY].length, 2);
  assert.deepEqual(data[REVIEW_LOG_KEY][1], {stage:'open', reason:'ok', at:1});
});
