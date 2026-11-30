import assert from 'node:assert/strict';
import { test } from 'node:test';
import { badgeAt, readReminder } from '../extension/calendar-badge.ts';

test('A one-shot alarm targets the next boundary and catches up after sleep', () => {
  const start = 1234567890;
  const reminder = { start, minutes: 3 };
  for (const [offset, text, next] of [
    [-240000, '', start - 180000], [-180000, '3', start - 120000],
    [-119950, '2', start - 60000], [-1, '1', start], [0, '', null], [60000, '', null],
  ]) assert.deepEqual(badgeAt(reminder, start + offset), { text, next });
  assert.deepEqual(badgeAt(null, start), { text: '', next: null });
});

test('Only supported timing values are forwarded', () => {
  assert.deepEqual(readReminder({ start: 123, minutes: 5, title: 'private' }), { start: 123, minutes: 5 });
  assert.equal(readReminder(null), null);
  for (const input of [false, {}, { start: NaN, minutes: 5 }, { start: 123, minutes: 0 }])
    assert.equal(readReminder(input), undefined);
});
