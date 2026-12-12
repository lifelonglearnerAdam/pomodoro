'use strict';
const Planner = (() => {
  const categories = { study: '学习', work: '工作', life: '生活' };
  const states = ['todo', 'active', 'done'];
  const pad = (n) => String(n).padStart(2, '0');
  function date(value = new Date()) {
    const d = new Date(value);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function plus(day, delta) {
    // Calendar arithmetic, not 24-hour intervals across DST boundaries.
    const d = new Date(day + 'T12:00:00');
    d.setDate(d.getDate() + delta);
    return date(d);
  }
  function monday(day) {
    return plus(day, -((new Date(day + 'T12:00:00').getDay() + 6) % 7));
  }
  function days(start, n) {
    return Array.from({ length: n }, (_, i) => plus(start, i));
  }
  function validDate(value) {
    return (
      typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && plus(value, 0) === value
    );
  }
  function streak(habit, today) {
    const checks = new Set(habit.days);
    let day = checks.has(today) ? today : plus(today, -1),
      count = 0;
    while (checks.has(day)) {
      count++;
      day = plus(day, -1);
    }
    return count;
  }
  function pending(s, day) {
    return s.tasks
      .filter((t) => t.status !== 'done' && t.date <= day)
      .sort(
        (a, b) =>
          (b.status === 'active') - (a.status === 'active') ||
          b.priority - a.priority ||
          a.date.localeCompare(b.date),
      );
  }
  function status(s, task, value, day) {
    if (!states.includes(value)) throw new Error('Invalid state');
    task.status = value;
    task.completed = value === 'done' ? day : null;
    if (task.completed && s.selected === task.id) s.selected = null;
  }
  function counts(log) {
    const totals = new Map();
    for (const entry of log) totals.set(entry.id, (totals.get(entry.id) || 0) + 1);
    return totals;
  }
  function schedule(s, today) {
    // Only move untouched, overdue or today tasks. Active work and future
    // commitments consume capacity first and are never silently rescheduled.
    const rounds = counts(s.log);
    const slots = days(today, 7).map((date) => ({ date, used: 0, items: [] }));
    slots[0].used = s.log.filter((row) => row.date === today).length;
    const cost = (t) => Math.max(1, t.estimate - (rounds.get(t.id) || 0));
    const backlog = pending(s, today).filter((t) => t.status === 'todo');
    for (const task of s.tasks) {
      if (task.status === 'done' || (task.status === 'todo' && task.date <= today)) continue;
      const slot = task.date < today ? slots[0] : slots.find((d) => d.date === task.date);
      if (slot) slot.used += cost(task);
    }
    const unplaced = [];
    for (const task of backlog) {
      const amount = cost(task);
      const slot = slots.find((d) => d.used + amount <= s.goal);
      if (slot) {
        slot.used += amount;
        slot.items.push(task.id);
      } else unplaced.push(task.id);
    }
    return { slots, unplaced };
  }
  function stats(s, range) {
    const days = new Map(
      range.map((d) => [d, { date: d, minutes: 0, rounds: 0, done: 0, habits: 0 }]),
    );
    const category = { study: 0, work: 0, life: 0, free: 0 };
    for (const row of s.log) {
      const day = days.get(row.date || date(row.end));
      if (!day) continue;
      day.minutes += row.minutes;
      day.rounds++;
      category[row.category || 'free'] += row.minutes;
    }
    for (const t of s.tasks) if (days.has(t.completed)) days.get(t.completed).done++;
    for (const h of s.habits) for (const d of h.days) if (days.has(d)) days.get(d).habits++;
    return { days: [...days.values()], category };
  }
  const base = () => ({ ...Clock.initial(), version: 2, habits: [], reviews: {}, theme: 'light' });
  function check(ok) {
    if (!ok) throw new Error('Invalid backup');
  }
  function restore(raw, today = date()) {
    check(raw && typeof raw === 'object' && (raw.version === 2 || raw.version === undefined));
    const legacy = raw.version === undefined;
    const s = base();
    check(Array.isArray(raw.tasks) && Array.isArray(raw.log));
    check(
      [15, 25, 45, 60].includes(raw.minutes) &&
        Number.isInteger(raw.goal) &&
        raw.goal >= 1 &&
        raw.goal <= 16,
    );
    check(
      typeof raw.rest === 'boolean' &&
        Number.isSafeInteger(raw.deadline) &&
        raw.deadline >= 0 &&
        raw.deadline < 8.64e15,
    );
    check(
      Number.isFinite(raw.left) &&
        raw.left > 0 &&
        raw.left <= (raw.rest ? 5 : raw.minutes) * Clock.minute,
    );
    for (const key of ['minutes', 'goal', 'rest', 'deadline', 'left']) s[key] = raw[key];
    s.sound = raw.sound === true;
    s.theme = raw.theme === 'dark' ? 'dark' : 'light';
    const ids = new Set();
    function identity(item) {
      check(Number.isSafeInteger(item.id) && item.id > 0 && !ids.has(item.id));
      ids.add(item.id);
      check(typeof item.name === 'string' && item.name.trim() && item.name.length <= 100);
      return { id: item.id, name: item.name };
    }
    s.tasks = raw.tasks.map((t) => {
      const item = identity(t);
      if (legacy)
        return {
          ...item,
          date: today,
          category: 'study',
          priority: 1,
          estimate: 1,
          project: '',
          status: t.done ? 'done' : 'todo',
          completed: null,
          steps: [],
        };
      check(
        validDate(t.date) && Object.hasOwn(categories, t.category) && states.includes(t.status),
      );
      check(t.completed === null || (validDate(t.completed) && t.status === 'done'));
      check(
        [0, 1, 2].includes(t.priority) &&
          Number.isInteger(t.estimate) &&
          t.estimate >= 1 &&
          t.estimate <= 32,
      );
      check(typeof t.project === 'string' && t.project.length <= 60 && Array.isArray(t.steps));
      const steps = t.steps.map((step) => {
        check(
          typeof step.text === 'string' &&
            step.text.length <= 500 &&
            typeof step.done === 'boolean',
        );
        return { text: step.text, done: step.done };
      });
      return {
        ...item,
        date: t.date,
        category: t.category,
        priority: t.priority,
        estimate: t.estimate,
        project: t.project,
        status: t.status,
        completed: t.completed,
        steps,
      };
    });
    s.selected = s.tasks.some((t) => t.id === raw.selected && t.status !== 'done')
      ? raw.selected
      : null;
    s.log = raw.log.map((row) => {
      check(
        Number.isSafeInteger(row.end) &&
          row.end > 0 &&
          row.end < 8.64e15 &&
          [15, 25, 45, 60].includes(row.minutes),
      );
      check(typeof row.task === 'string' && (row.id === null || Number.isSafeInteger(row.id)));
      const day = row.date ?? date(row.end);
      check(validDate(day));
      return {
        end: row.end,
        task: row.task,
        id: row.id,
        minutes: row.minutes,
        date: day,
        category: Object.hasOwn(categories, row.category) ? row.category : 'free',
      };
    });
    if (!legacy) {
      check(Array.isArray(raw.habits));
      s.habits = raw.habits.map((h) => {
        const item = identity(h);
        check(Array.isArray(h.days) && h.days.every(validDate));
        return { ...item, days: [...new Set(h.days)], archived: h.archived === true };
      });
      check(raw.reviews && typeof raw.reviews === 'object' && !Array.isArray(raw.reviews));
      for (const [day, value] of Object.entries(raw.reviews)) {
        check(validDate(day) && typeof value === 'string' && value.length <= 4000);
        s.reviews[day] = value;
      }
    }
    return s;
  }
  return {
    categories,
    states,
    date,
    plus,
    monday,
    days,
    validDate,
    streak,
    pending,
    status,
    stats,
    base,
    restore,
    counts,
    schedule,
  };
})();
if (typeof module !== 'undefined') module.exports = Planner;
