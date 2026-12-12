const Clock = (() => {
  const minute = 60000;
  const initial = () => ({ minutes:25, goal:4, rest:false, deadline:0,
    left:25 * minute, selected:null, tasks:[], log:[], sound:false });
  function reset(s, rest = false) {
    s.deadline = 0;
    s.rest = rest;
    s.left = (rest ? 5 : s.minutes) * minute;
  }
  function sync(s, now) {
    if (!s.deadline || now < s.deadline) return false;
    const end = s.deadline;
    if (!s.rest) {
      const task = s.tasks.find(t => t.id === s.selected);
      s.log.push({ end, minutes:s.minutes, task:task?.name || '', id:s.selected });
      reset(s, true);
      s.deadline = end + s.left;
    }
    // Don't invent completed focus blocks while the browser is closed.
    if (s.deadline <= now) reset(s);
    return true;
  }
  function toggle(s, now) {
    if (sync(s, now)) return;
    if (s.deadline) {
      s.left = s.deadline - now;
      s.deadline = 0;
    } else s.deadline = now + s.left;
  }
  return { initial, minute, reset, sync, toggle };
})();
if (typeof module !== 'undefined') module.exports = Clock;
