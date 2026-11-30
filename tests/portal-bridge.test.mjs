import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readyChannel, readNavigationState, matchesChannel, sendNavigation } from '../extension/portal-bridge.ts';

test('Navigation state is bounded and local channels never receive bookmark authority', async t => {
  const previous = globalThis.window; globalThis.window = {};
  t.after(() => { if (previous === undefined) delete globalThis.window; else globalThis.window = previous; });
  const nonce = 'a'.repeat(32), source = { postMessage() {} };
  const event = { source, origin: 'http://localhost:4173', data: { type: 'gas-portal:side-panel-ready', nonce, capabilities: ['navigation-v3', 'bookmarks-v1'] } };
  assert.equal(readyChannel(event, nonce), null);
  assert.equal(readyChannel(event, nonce, 'http://localhost:4174'), null);
  assert.equal(readyChannel({ ...event, origin: 'https://script.google.com' }, nonce, event.origin), null, 'A local page redirect must not acquire production capabilities');
  assert.equal(readyChannel({ ...event, origin: 'https://evil.test' }, nonce, 'https://evil.test'), null);
  assert.equal(readyChannel({ ...event, data: { ...event.data, capabilities: ['navigation-v1'] } }, nonce, event.origin), null);
  const channel = readyChannel(event, nonce, event.origin);
  assert.deepEqual(channel.capabilities, ['navigation-v3']);
  assert.equal(matchesChannel(event, channel), true);
  assert.equal(matchesChannel({ ...event, source: {} }, channel), false);
  assert.equal(matchesChannel({ ...event, data: { ...event.data, nonce: 'b'.repeat(32) } }, channel), false);
  const state = { page: 'home', panels: ['calendar','inbox-and-tasks'], attached: false, language: 'ja' };
  assert.deepEqual(readNavigationState(state), state);
  assert.deepEqual(readNavigationState({...state, panels: []}).panels, []);
  for (const invalid of [null, { ...state, page: 'arbitrary' }, { ...state, attached: 'true' }, { ...state, panels: ['calendar', 'calendar'] }, { ...state, panels: ['settings'] }]) assert.equal(readNavigationState(invalid), null);
  let sent; source.postMessage = (data, origin) => { sent = {data,origin}; };
  sendNavigation(channel, { action: 'settings' });
  assert.equal(sent.origin, event.origin); assert.equal(sent.data.nonce, nonce);
});
