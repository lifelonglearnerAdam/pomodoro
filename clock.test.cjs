const test = require('node:test');
const assert = require('node:assert/strict');
const clock = require('./clock.js');

test('a late callback still starts the break at the actual boundary', () => {
  const s = clock.initial();
  clock.toggle(s, 500);
  clock.sync(s, 500 + 26 * clock.minute);
  assert.equal(s.deadline, 500 + 30 * clock.minute);
  assert.equal(s.rest, true);
  assert.equal(s.log.length, 1);
});

test('restoring after a weekend credits exactly one real session', () => {
  const s = clock.initial();
  s.tasks.push({ id: 1, name: 'demo' });
  s.selected = 1;
  clock.toggle(s, 1000);
  const resumed = JSON.parse(JSON.stringify(s));
  for (let i = 0; i < 4; i++) clock.sync(resumed, 300000000);
  assert.equal(resumed.log.length, 1);
  assert.equal(resumed.log[0].task, 'demo');
  assert.equal(resumed.deadline, 0);
  assert.equal(resumed.rest, false);
});

test('pauses preserve sub-second precision and do not count idle time', () => {
  const s = clock.initial();
  clock.toggle(s, 100);
  clock.toggle(s, 733);
  clock.toggle(s, 50000);
  assert.equal(s.deadline, 50000 + 25 * clock.minute - 633);
  assert.equal(clock.sync(s, s.deadline - 1), false);
  assert.equal(clock.sync(s, s.deadline), true);
});
