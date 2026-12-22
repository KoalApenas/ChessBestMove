import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { connectCoach } from '../src/coach.js';
import { gameRoute } from '../src/access.js';

const live = 'https://www.chess.com/game/live/765';
const target = gameRoute(live);
const afterE4 = new Chess().move('e4').after;
const result = { moves:['e2e4'], status:'Motor', statusEn:'Engine', done:true };

function setup(t, { studio = false, prepare = () => 'ticket', post } = {}) {
  t.mock.timers.enable({apis:['setTimeout']});
  const settings = { enabled:true, humanConfirmed:true };
  const requests = [], ports = [], renders = [];
  let refresh;
  const getURL = path => 'chrome-extension://cbm/' + path;
  globalThis.location = {href: studio ? getURL('studio.html') : live};
  globalThis.chrome = {
    storage: {local: {
      get: async defaults => ({...defaults, ...settings}),
      onChanged: {addListener(listener) { refresh = listener; }},
    }},
    runtime: {
      getURL,
      async sendMessage(message) {
        requests.push(message);
        return prepare(requests.length);
      },
      connect() {
        const port = {
          onDisconnect: {addListener(listener) { port.lost = listener; }},
          onMessage: {addListener(listener) { port.receive = listener; }},
          postMessage(message) { port.sent = message; post?.(ports.length); },
          disconnect() { port.closed = true; port.lost(); },
        };
        ports.push(port);
        return port;
      },
    },
  };
  t.after(() => { delete globalThis.location; delete globalThis.chrome; });
  const coach = connectCoach(message => renders.push(message));
  return {
    ...coach, requests, ports, renders, last: () => renders.at(-1),
    change(changes) { Object.assign(settings, changes); return refresh(); },
    async tick(ms = 0) { t.mock.timers.tick(ms); await setImmediate(); },
  };
}

test('rewriting a live URL while the worker prepares keeps the pending analysis', async t => {
  let release;
  const c = setup(t, {prepare:() => new Promise(resolve => { release = resolve; })});
  c.setPosition(DEFAULT_POSITION, target);
  await c.tick();
  globalThis.location.href = 'https://www.chess.com/game/765';
  const alias = gameRoute(location.href);
  c.setPosition(DEFAULT_POSITION, alias);
  release('same-game');
  await c.tick();
  assert.equal(c.requests.length, 1);
  assert.equal(c.ports[0].sent.ticket, 'same-game');
  c.ports[0].receive(result);
  assert.equal(c.last().phase, 'ready');
});

test('a missing or rejected prepare retries with a new ticket and reports a partial result immediately', async t => {
  const c = setup(t, {prepare(n) {
    if (n === 1) throw new Error('worker restarting');
    return n === 2 ? false : 'fresh';
  }});
  c.setPosition(DEFAULT_POSITION, target);
  await c.tick();
  assert.equal(c.last().phase, 'loading');
  await c.tick(250);
  await c.tick(900);
  assert.equal(c.requests.length, 3);
  assert.equal(c.ports[0].sent.ticket, 'fresh');
  c.ports[0].receive({...result, done:false});
  assert.equal(c.last().phase, 'ready');
  assert.deepEqual(c.last().moves, result.moves);
  c.ports[0].receive({...result, moves:['e2e4','d2d4']});
  assert.ok(c.ports[0].closed);
  await c.tick(30000);
  assert.equal(c.requests.length, 3);
  assert.equal(c.last().moves.length, 2);
});

test('a failed port, disconnection and empty engine reply exhaust the same retry budget', async t => {
  const c = setup(t, {post(n) { if (n === 1) throw new Error('port closed'); }});
  c.setPosition(DEFAULT_POSITION, target);
  await c.tick();
  assert.ok(c.ports[0].closed);
  await c.tick(250);
  c.ports[1].lost();
  await c.tick(900);
  c.ports[2].receive({moves:[],done:true});
  await c.tick(30000);
  assert.equal(c.requests.length, 3);
  assert.equal(c.last().phase, 'error');
  assert.deepEqual(c.last().moves, []);
});

test('late prepare replies, hung ports and stale results cannot replace newer analysis', async t => {
  let reply;
  const c = setup(t, { prepare:n => n === 1 ? new Promise(resolve => { reply = resolve; }) : 'new' });
  c.setPosition(DEFAULT_POSITION, target);
  await c.tick();
  await c.tick(6500);
  await c.tick(250);
  reply('old');
  await c.tick();
  assert.equal(c.ports.length, 1);
  assert.equal(c.ports[0].sent.ticket, 'new');
  await c.tick(6500);
  assert.ok(c.ports[0].closed);
  c.setPosition(afterE4, target, 'e2e4', 'b');
  await c.tick(900);
  assert.equal(c.ports.length, 2);
  assert.deepEqual(c.requests.at(-1), {type:'prepare', target, color:'b'});
  assert.equal(c.ports[1].sent.color, 'b');
  c.ports[1].receive({...result, moves:['c7c5']});
  c.ports[0].receive(result);
  assert.deepEqual(c.last().moves, ['c7c5']);
});

test('changing player color on the same FEN cancels active and scheduled searches', async t => {
  const c = setup(t);
  c.setPosition(DEFAULT_POSITION, target, undefined, 'w');
  await c.tick();
  c.setPosition(DEFAULT_POSITION, target, undefined, 'b');
  assert.ok(c.ports[0].closed);
  assert.equal(c.last().phase, 'turn');
  c.setPosition(DEFAULT_POSITION, target);
  await c.tick();
  c.ports[1].lost();
  await c.change({enabled:false});
  await c.tick(6000);
  assert.equal(c.last().phase, 'off');
  assert.equal(c.requests.length, 2);
  await c.change({enabled:true, humanConfirmed:false});
  assert.equal(c.last().phase, 'position');
});

test('studio ignores the board override, respects settings and preserves useful partial moves', async t => {
  const c = setup(t, {studio:true});
  c.setPosition(DEFAULT_POSITION, undefined, undefined, 'b');
  await c.tick();
  assert.deepEqual(c.requests[0], {type:'prepare', target:{kind:'studio'}, color:'w'});
  c.ports[0].receive({...result, done:false});
  c.ports[0].lost();
  await c.tick(250);
  c.ports[1].lost();
  await c.tick(900);
  c.ports[2].lost();
  assert.equal(c.last().phase, 'ready');
  assert.deepEqual(c.last().moves, result.moves);
  await c.change({color:'b', language:'en'});
  assert.equal(c.last().phase, 'turn');
  assert.equal(c.last().status, 'Waiting for your turn');
});
