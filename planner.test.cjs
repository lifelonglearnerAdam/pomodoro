const { test } = require('node:test');
const assert = require('node:assert/strict');
global.Clock = require('./clock.js');
const P = require('./planner.js');
const today = '2026-01-01';
function demo() {
  const s = Clock.initial();
  s.tasks = [{ id: 101, name: 'Example', done: false }];
  s.selected = 101;
  return P.restore(s, today);
}

test('migrate the earlier task model without making up past completion dates', () => {
  const old = Clock.initial();
  old.tasks = [{ id: 1, name: 'task', done: true }];
  const state = P.restore(old, today);
  assert.equal(state.tasks[0].completed, null);
  assert.equal(state.tasks[0].status, 'done');
  assert.deepEqual(P.restore(JSON.parse(JSON.stringify(state))), state);
});

test('reject corrupt backups and duplicate IDs before replacing data', () => {
  for (const patch of [
    { goal: 0 },
    { version: 3 },
    { log: [{}] },
    { reviews: { bad: 'x' } },
    { habits: [{ id: 101, name: 'duplicate', days: [] }] },
    { left: -1 },
  ]) {
    assert.throws(() => P.restore({ ...demo(), ...patch }), /Invalid backup/);
  }
});

test('scheduling previews capacity without modifying future or active tasks', () => {
  const s = demo(),
    t = s.tasks[0];
  s.goal = 3;
  s.tasks.push({ ...t, id: 102, priority: 2, estimate: 2 });
  s.tasks.push({ ...t, id: 103, status: 'active', date: '2025-12-30' });
  s.tasks.push({ ...t, id: 104, date: '2026-01-02', estimate: 3 });
  s.tasks.push({ ...t, id: 105, estimate: 5 });
  const original = JSON.stringify(s);
  const plan = P.schedule(s, today);
  assert.deepEqual(plan.slots[0].items, [102]);
  assert.deepEqual(plan.slots[1].items, []);
  assert.deepEqual(plan.slots[2].items, [101]);
  assert.deepEqual(plan.unplaced, [105]);
  assert.equal(JSON.stringify(s), original);
});

test('date and week boundaries use local calendar days', () => {
  assert.equal(P.monday(today), '2025-12-29');
  assert.equal(P.plus('2024-03-01', -1), '2024-02-29');
  assert.equal(P.validDate('2025-02-29'), false);
  assert.equal(P.plus('2026-03-08', 1), '2026-03-09');
});

test('streak survives an unchecked current day but not a missed yesterday', () => {
  const habit = { days: ['2025-12-30', '2025-12-31'] };
  assert.equal(P.streak(habit, today), 2);
  assert.equal(P.streak(habit, '2026-01-02'), 0);
  habit.days.push(today);
  assert.equal(P.streak(habit, today), 3);
});

test('future items stay out of today, completion and reopening update totals', () => {
  const s = demo(),
    t = s.tasks[0];
  s.tasks.push({ ...t, id: 102, date: '2026-01-02', priority: 2 });
  assert.deepEqual(P.pending(s, today), [t]);
  assert.equal(P.pending(s, '2026-01-02')[0].id, 102);
  P.status(s, t, 'done', today);
  assert.equal(s.selected, null);
  assert.equal(P.stats(s, [today]).days[0].done, 1);
  P.status(s, t, 'todo', today);
  assert.equal(P.stats(s, [today]).days[0].done, 0);
});

test('sessions preserve the task title and category even after deletion', () => {
  const s = demo();
  const start = new Date('2026-01-01T23:55:00').getTime();
  Clock.toggle(s, start);
  Clock.sync(s, start + 26 * 60000);
  s.tasks = [];
  const report = P.stats(P.restore(s), P.days(today, 2));
  assert.equal(report.days[0].minutes, 0);
  assert.equal(report.days[1].minutes, 25);
  assert.equal(report.category.study, 25);
  assert.equal(s.log[0].task, 'Example');
});
