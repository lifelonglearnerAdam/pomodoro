'use strict';
const $ = (id) => document.getElementById(id);
const P = Planner;
const key = 'focus-log.v2';
const labels = { study: '学习', work: '工作', life: '生活', free: '自由专注' };
const states = { todo: '待开始', active: '进行中', done: '已完成' };
const colors = { study: 'blue', work: 'purple', life: 'teal', free: 'secondary' };
const pages = {
  today: ['今日', 'dashboard', '今日概览'],
  tasks: ['任务', 'layout-kanban', '任务看板'],
  plan: ['计划', 'calendar-week', '一周计划'],
  habits: ['习惯', 'flame', '习惯打卡'],
  review: ['复盘', 'chart-bar', '专注与复盘'],
  settings: ['设置', 'settings', '设置与数据'],
};
const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const icon = (name) =>
  `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><use href="vendor/icons.svg#${name}"></use></svg>`;
function button(action, text, value = '', style = '', symbol = '') {
  return `<button type="button" class="btn ${style}" data-act="${action}" data-value="${escape(value)}">${symbol ? icon(symbol) : ''}${escape(text)}</button>`;
}
function tool(action, label, value, symbol) {
  return `<button type="button" class="btn btn-icon btn-ghost-secondary" title="${label}" aria-label="${label}" data-act="${action}" data-value="${escape(value)}">${icon(symbol)}</button>`;
}
function options(items, selected) {
  return Object.entries(items)
    .map(
      ([k, v]) =>
        `<option value="${escape(k)}" ${String(selected) === k ? 'selected' : ''}>${escape(v)}</option>`,
    )
    .join('');
}
function card(title, body, extra = '', flush = false) {
  return `<section class="card"><div class="card-header"><h2 class="card-title">${title}</h2><div class="card-actions">${extra}</div></div><div class="${flush ? '' : 'card-body'}">${body}</div></section>`;
}
function progress(value, max, color = 'primary') {
  const pct = Math.min(100, Math.round((value * 100) / (max || 1)));
  return `<div class="progress"><div class="progress-bar bg-${color}" style="width:${pct}%" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"></div></div>`;
}
const empty = (text) => `<div class="p-4 text-center text-secondary">${text}</div>`;
let s,
  lastRaw,
  day = P.date(),
  planDay = day,
  reviewDay = day;
let category = 'all',
  project = '',
  range = 7,
  query = '',
  sound,
  noticeTimer;
const page = () =>
  Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'today';
const locked = () => !s.rest && !!(s.deadline || s.left !== s.minutes * Clock.minute);
const selected = () => s.tasks.find((t) => t.id === s.selected);
function warn(message) {
  $('warning').hidden = false;
  $('warning').textContent = message;
}
function notice(message) {
  clearTimeout(noticeTimer);
  $('message').innerHTML = `<div class="alert alert-info shadow-sm mb-0">${escape(message)}</div>`;
  noticeTimer = setTimeout(() => $('message').replaceChildren(), 3200);
}
function read() {
  try {
    lastRaw = localStorage.getItem(key);
    const raw = lastRaw ?? localStorage.getItem('focus-log.v1');
    s = raw ? P.restore(JSON.parse(raw)) : P.base();
  } catch {
    s = P.base();
    lastRaw = undefined;
    warn('原有数据不可读，已暂停写入。可以导出当前数据，或在设置中恢复有效备份。');
  }
}
function save() {
  try {
    if (lastRaw === undefined) return;
    if (localStorage.getItem(key) !== lastRaw) {
      read();
      notice('另一标签页已更新，已读取最新进度。请重试刚才的操作。');
      return;
    }
    const raw = JSON.stringify(s);
    localStorage.setItem(key, raw);
    lastRaw = raw;
  } catch {
    warn('本次更改只在当前页有效，请及时导出备份。');
  }
}
function commit() {
  save();
  render();
}
function id() {
  let n = Date.now();
  while (
    s.tasks.some((t) => t.id === n) ||
    s.habits.some((h) => h.id === n) ||
    s.log.some((l) => l.id === n)
  )
    n++;
  return n;
}
function prepareBell() {
  if (s.sound && window.AudioContext) {
    sound ||= new AudioContext();
    sound.resume();
  }
}
function bell() {
  if (!sound || !s.sound) return;
  const osc = sound.createOscillator(),
    gain = sound.createGain();
  osc.frequency.value = 660;
  gain.gain.value = 0.1;
  gain.gain.exponentialRampToValueAtTime(0.001, sound.currentTime + 0.5);
  osc.connect(gain).connect(sound.destination);
  osc.start();
  osc.stop(sound.currentTime + 0.55);
}
function tick() {
  const now = Date.now();
  if (Clock.sync(s, now)) {
    bell();
    notice(s.rest ? '本轮已记录，休息 5 分钟。' : '休息结束，准备好再开始。');
    commit();
    return;
  }
  if (P.date() !== day) {
    day = P.date();
    reviewDay = planDay = day;
    $('editor').close();
    render();
    return;
  }
  const left = s.deadline ? s.deadline - now : s.left;
  const seconds = Math.ceil(left / 1000);
  const text = [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
  for (const target of [$('time'), $('mini-time')])
    if (target && target.textContent !== text) target.textContent = text;
  if ($('countdown'))
    $('countdown').style.width =
      `${Math.min(100, (left * 100) / ((s.rest ? 5 : s.minutes) * Clock.minute))}%`;
  document.title = (s.deadline ? text + ' · ' : '') + pages[page()][2] + ' · 一刻';
}
let completedRounds = new Map();
function taskRounds(t) {
  return completedRounds.get(t.id) || 0;
}
function metric(title, value, detail, symbol, color) {
  return `<div class="col-6 col-lg-3"><div class="card card-sm"><div class="card-body">
    <div class="d-flex align-items-center justify-content-between"><span class="subheader">${title}</span><span class="text-${color}">${icon(symbol)}</span></div>
    <div class="h1 mb-1 metric">${value}</div><div class="text-secondary small">${detail}</div></div></div></div>`;
}
function taskRow(t, kanban = false) {
  const done = t.status === 'done',
    current = t.id === s.selected;
  const parts = t.steps.filter((x) => x.done).length;
  const title = `${t.priority === 2 ? '<span class="badge bg-red-lt me-1">优先</span>' : ''}${escape(t.name)}`;
  return `<div class="list-group-item ${current ? 'bg-primary-lt' : ''}">
    <div class="d-flex gap-2 align-items-start"><input aria-label="完成 ${escape(t.name)}" type="checkbox" class="form-check-input mt-1 flex-shrink-0" data-done="${t.id}" ${done ? 'checked' : ''} ${locked() && current ? 'disabled' : ''}>
    <div class="flex-fill min-0"><button type="button" class="btn-link text-reset border-0 bg-transparent p-0 text-start wrap fw-medium ${done ? 'text-decoration-line-through' : ''}" data-act="edit" data-value="${t.id}">${title}</button>
    <div class="small text-secondary mt-2 wrap"><span class="badge bg-${colors[t.category]}-lt">${labels[t.category]}</span>
      ${escape(t.project)} <span class="${t.date < day && !done ? 'text-danger' : ''}">${t.date === day ? '今天' : t.date.slice(5)}</span> · ${taskRounds(t)}/${t.estimate} 轮${t.steps.length ? ` · ${parts}/${t.steps.length} 步` : ''}</div>
    ${t.steps.length ? `<div class="mt-2">${t.steps.map((step, i) => `<label class="form-check mb-1"><input class="form-check-input" type="checkbox" data-step="${t.id}:${i}" ${step.done ? 'checked' : ''}><span class="form-check-label wrap ${step.done ? 'text-decoration-line-through' : ''}">${escape(step.text)}</span></label>`).join('')}</div>` : ''}</div>
    ${!done && !locked() && !s.rest ? tool('focus', '为此任务开始专注', t.id, 'player-play') : ''}${tool('edit', '编辑任务', t.id, 'pencil')}</div>
    ${kanban ? `<div class="mt-3"><select class="form-select form-select-sm" aria-label="任务状态" data-status="${t.id}" ${current && locked() ? 'disabled' : ''}>${options(states, t.status)}</select></div>` : ''}</div>`;
}
const list = (tasks, hint = '没有待办任务。', board = false) =>
  tasks.length
    ? `<div class="list-group list-group-flush">${tasks.map((t) => taskRow(t, board)).join('')}</div>`
    : empty(hint);
function focusCard() {
  const task = selected(),
    free = !locked() && !s.rest;
  const choices = { '': '自由专注' };
  for (const t of s.tasks) if (t.status !== 'done') choices[t.id] = t.name;
  return `<section class="card"><div class="card-status-top bg-${s.rest ? 'green' : 'primary'}"></div><div class="card-body text-center">
    <div class="d-flex justify-content-between align-items-center"><h2 class="card-title mb-0">${s.rest ? '课间休息' : '专注计时'}</h2>${button('sound', s.sound ? '提示音开' : '提示音关', '', 'btn-sm btn-ghost-secondary')}</div>
    <div class="my-3">${free ? `<select id="target" class="form-select" aria-label="关联任务">${options(choices, s.selected || '')}</select>` : `<div class="text-secondary wrap">${s.rest ? '起身活动，下一轮由你开始' : escape(task?.name || '自由专注')}</div>`}</div>
    <div id="time" role="timer"></div><div class="progress my-3"><div class="progress-bar" id="countdown"></div></div>
    <div class="btn-group my-2" aria-label="专注时长">${[15, 25, 45, 60].map((n) => `<button type="button" class="btn btn-sm ${n === s.minutes ? 'btn-primary' : ''}" data-act="duration" data-value="${n}" aria-pressed="${n === s.minutes}" ${free ? '' : 'disabled'}>${n} 分</button>`).join('')}</div>
    <div class="btn-list mt-3 justify-content-center">${button('toggle', s.deadline ? '暂停' : free ? '开始专注' : '继续', '', 'btn-primary', s.deadline ? 'player-pause' : 'player-play')}${button('reset', s.rest ? '跳过休息' : '重置', '', '', 'refresh')}</div>
    <div class="small text-secondary mt-3">完成后自动休息 5 分钟 · 空格键开始或暂停</div>
    </div></section>`;
}
function overview() {
  const today = P.stats(s, [day]).days[0],
    tasks = P.pending(s, day),
    habits = s.habits.filter((h) => !h.archived);
  const count = habits.filter((h) => h.days.includes(day)).length;
  const upcoming = s.tasks.filter((t) => t.date > day && t.status !== 'done').length;
  return `<div class="row row-cards">
    ${metric('专注分钟', today.minutes, `${today.rounds} / ${s.goal} 轮`, 'clock', 'primary')}
    ${metric('今日完成', today.done, `待处理 ${tasks.length} 项`, 'checklist', 'green')}
    ${metric('习惯打卡', `${count} / ${habits.length}`, habits.length ? '活跃习惯' : '从一个习惯开始', 'flame', 'orange')}
    ${metric('计划用时', tasks.reduce((sum, t) => sum + Math.max(0, t.estimate - taskRounds(t)), 0) * s.minutes + ' 分', `按每轮 ${s.minutes} 分估算`, 'calendar-week', 'purple')}
    <div class="col-lg-5 order-lg-2"><div class="vstack gap-3">${focusCard()}
      ${card('今日习惯', habits.length ? habits.map((h) => `<label class="form-check mb-2"><input type="checkbox" data-habit="${h.id}:${day}" class="form-check-input" ${h.days.includes(day) ? 'checked' : ''}><span class="form-check-label wrap">${escape(h.name)} · 连续 ${P.streak(h, day)} 天</span></label>`).join('') : button('new-habit', '添加每日习惯', '', 'btn-outline-primary', 'plus'), '<a href="#habits">本周</a>')}
    </div></div>
    <div class="col-lg-7 order-lg-1"><div class="vstack gap-3">
      ${card('待办与逾期', list(tasks, '今天没有待办。添加一个任务，或用下面的模板安排时间。'), '<a href="#tasks">全部任务 →</a>', true)}
      ${card('快速安排', `<div class="btn-list">${button('template', '学习计划', 'study', '', 'school')}${button('template', '工作计划', 'work', '', 'briefcase')}${button('template', '生活计划', 'life', '', 'target')}</div><p class="text-secondary small mt-3 mb-0">打开模板，调整步骤和预计轮数后保存。</p>`)}
      ${card('最近七天', trend(7), '<a href="#review">查看复盘 →</a>')}
    </div></div></div>`;
}
function board() {
  const projects = [...new Set(s.tasks.map((t) => t.project).filter(Boolean))];
  if (!projects.includes(project)) project = '';
  return `<div class="card mb-3"><div class="card-body"><div class="row g-2">
    <div class="col-sm-6"><input id="search" type="search" placeholder="搜索任务、项目或步骤" aria-label="搜索任务" value="${escape(query)}" class="form-control"></div>
    <div class="col-6 col-sm-3"><select id="category" class="form-select" aria-label="选择领域">${options({ all: '全部领域', ...P.categories }, category)}</select></div>
    <div class="col-6 col-sm-3"><select id="project" class="form-select" aria-label="选择项目">${options({ '': '全部项目', ...Object.fromEntries(projects.map((p) => [p, p])) }, project)}</select></div>
  </div></div></div><div id="board" class="row row-cards">${columns()}</div>`;
}
function columns() {
  const result = s.tasks.filter(
    (t) =>
      (category === 'all' || t.category === category) &&
      (!project || project === t.project) &&
      [t.name, t.project, ...t.steps.map((x) => x.text)]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  return Object.entries(states)
    .map(([status, title]) => {
      const items = result
        .filter((t) => t.status === status)
        .sort((a, b) => b.priority - a.priority || a.date.localeCompare(b.date));
      return `<div class="col-lg-4">${card(`${title} <span class="badge bg-secondary-lt ms-2">${items.length}</span>`, list(items, '暂无匹配的任务', true), tool('new', '添加任务', status, 'plus'), true)}</div>`;
    })
    .join('');
}
const weekName = (d) => '日一二三四五六'[new Date(d + 'T12:00:00').getDay()];
function weekPicker(value, act) {
  const days = P.days(P.monday(value), 7);
  return `<div class="d-flex justify-content-between align-items-center mb-3">${tool(act, '上一周', P.plus(value, -7), 'chevron-left')}<b>${days[0]} — ${days[6].slice(5)}</b>${tool(act, '下一周', P.plus(value, 7), 'chevron-right')}</div>
    <div class="week">${days.map((d) => `<button class="btn ${value === d ? 'btn-primary' : ''}" data-act="${act}" data-value="${d}"><small>周${weekName(d)}</small><b>${d.slice(8)}</b><small>${act === 'plan-day' ? s.tasks.filter((t) => t.date === d).length + ' 项' : s.reviews[d] ? '已写' : '·'}</small></button>`).join('')}</div>`;
}
function schedulePreview() {
  const { slots, unplaced } = P.schedule(s, day);
  const tasks = new Map(s.tasks.map((t) => [t.id, t]));
  const original = JSON.stringify(s);
  const names = (ids) => ids.map((n) => escape(tasks.get(n).name)).join('、');
  const rows = slots.map(
    (slot) =>
      `<div class="my-3"><div class="d-flex justify-content-between"><strong>${slot.date.slice(5)} 周${weekName(slot.date)}</strong><span>${slot.used}/${s.goal} 轮</span></div>${progress(slot.used, s.goal, slot.used > s.goal ? 'orange' : 'blue')}<div class="wrap mt-1">${names(slot.items)}</div></div>`,
  );
  openEditor(
    '分配未来七天',
    `<p class="text-secondary">按优先级和原定日期分配今天及逾期的待开始任务。先扣除已专注轮数、进行中和未来已排任务。保存后更新下方任务日期。</p>${rows.join('')}
    ${unplaced.length ? `<div class="alert alert-warning wrap">单日装不下或本周已满，以下任务保留原日期，未纳入上方负荷：${names(unplaced)}</div>` : ''}`,
    () => {
      if (original !== JSON.stringify(s)) {
        notice('进度已变更，请重新预览。');
        return;
      }
      for (const slot of slots) for (const n of slot.items) tasks.get(n).date = slot.date;
      planDay = day;
      notice('已更新任务日期');
    },
  );
}
function plan() {
  const tasks = s.tasks.filter((t) => t.date === planDay);
  const overdue = s.tasks.filter((t) => t.date < day && t.status !== 'done');
  return `<div class="row row-cards"><div class="col-lg-8"><div class="vstack gap-3">
    ${card('计划日历', weekPicker(planDay, 'plan-day') + `<div class="mt-3 d-flex flex-wrap gap-2 align-items-center justify-content-between"><span class="text-secondary">每日容量 ${s.goal} 轮，可在设置中调整</span>${button('schedule', '预览自动排期', '', 'btn-outline-primary', 'calendar-week')}</div>`, button('plan-day', '今天', day, 'btn-sm'))}
    ${card(planDay, list(tasks, '还没有安排，点击右上角新建任务。'), button('new', '安排任务', 'todo', 'btn-sm', 'plus'), true)}
    </div></div><div class="col-lg-4">${card('待重新安排', overdue.map((t) => `<div class="border-bottom pb-3 mb-3"><div class="wrap fw-medium">${escape(t.name)}</div><small class="text-secondary">原计划 ${t.date}</small><div class="mt-2">${button('move', '移至 ' + planDay, t.id, 'btn-sm')}</div></div>`).join('') || empty('没有逾期任务'))}</div></div>`;
}
function habits() {
  const days = P.days(P.plus(day, -6), 7);
  return `<div class="row row-cards">${
    s.habits
      .map(
        (h) =>
          `<div class="col-lg-6">${card(
            escape(h.name),
            `
    <div class="d-flex justify-content-between mb-3"><span>连续 ${P.streak(h, day)} 天</span><span>累计 ${h.days.length} 天</span></div>
    <div class="week">${days.map((d) => `<button class="btn ${h.days.includes(d) ? 'btn-success' : ''}" aria-pressed="${h.days.includes(d)}" aria-label="${d}" data-act="habit" data-value="${h.id}:${d}" ${h.archived ? 'disabled' : ''}><small>${d.slice(5).replace('-', '/')}</small><span>${h.days.includes(d) ? '✓' : '−'}</span></button>`).join('')}</div>
    <div class="mt-3 text-secondary small">${h.archived ? '已归档，历史打卡保留。' : '最近 7 天 · 点击日期打卡或撤销。'}</div>`,
            button('archive-habit', h.archived ? '恢复' : '归档', h.id, 'btn-sm'),
          )}</div>`,
      )
      .join('') ||
    `<div class="col-12">${card('从一项小事开始', `<p>打卡按自然日计算，支持补记最近七天。归档习惯会保留历史。</p>${button('new-habit', '设置每日习惯', '', 'btn-primary', 'plus')}`)}</div>`
  }</div>`;
}
function trend(length) {
  const report = P.stats(s, P.days(P.plus(day, 1 - length), length));
  const max = Math.max(1, ...report.days.map((x) => x.minutes));
  return `<div class="trend">${report.days.map((x) => `<div title="${x.date} · ${x.minutes} 分钟" style="height:${Math.max(2, Math.round((105 * x.minutes) / max))}px;opacity:${x.minutes ? 1 : 0.2}"></div>`).join('')}</div>
    <div class="d-flex justify-content-between small text-secondary mt-2"><span>${report.days[0].date.slice(5)}</span><span>共 ${report.days.reduce((sum, x) => sum + x.minutes, 0)} 分钟</span><span>今天</span></div>`;
}
function review() {
  const logs = s.log.filter((l) => l.date === reviewDay).reverse();
  const report = P.stats(s, P.days(P.plus(day, 1 - range), range));
  const total = report.days.reduce((sum, x) => sum + x.minutes, 0);
  return `<div class="row row-cards"><div class="col-lg-5"><div class="vstack gap-3">
    ${card(
      `近 ${range} 天专注`,
      trend(range) +
        `<hr>${Object.entries(report.category)
          .map(
            ([k, value]) =>
              `<div class="my-3"><div class="mb-1">${labels[k]}<span class="float-end">${value} 分</span></div>${progress(value, total, colors[k])}</div>`,
          )
          .join('')}
      <div class="text-secondary">达标 ${report.days.filter((d) => d.rounds >= s.goal).length} 天 · 当前目标 ${s.goal} 轮/日</div>`,
      button('range', range === 7 ? '看 30 天' : '看 7 天', '', 'btn-sm'),
    )}
    ${card(
      '按日统计',
      `<div class="table-responsive"><table class="table card-table table-vcenter"><thead><tr><th>日期</th><th>分钟</th><th>完成</th><th>打卡</th></tr></thead><tbody>${report.days
        .reverse()
        .map(
          (x) =>
            `<tr><td>${button('review-day', x.date.slice(5), x.date, 'btn-sm btn-ghost-primary')}</td><td>${x.minutes}</td><td>${x.done}</td><td>${x.habits}</td></tr>`,
        )
        .join('')}</tbody></table></div>`,
      '',
      true,
    )}
    </div></div><div class="col-lg-7"><div class="vstack gap-3">
    ${card('每日复盘', weekPicker(reviewDay, 'review-day') + `<label class="form-label mt-4" for="journal">${reviewDay} · 今天完成了什么？明天先做什么？</label><textarea id="journal" class="form-control" rows="5" maxlength="4000">${escape(s.reviews[reviewDay])}</textarea><div class="form-hint" id="saved">输入后自动保存到本机</div>`, button('review-day', '今天', day, 'btn-sm'))}
    ${card('专注记录', logs.map((l) => `<div class="d-flex gap-3 mb-3"><span>${new Date(l.end).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span><span class="flex-fill wrap">${escape(l.task || labels.free)}</span><b>${l.minutes} 分</b></div>`).join('') || empty('这一天暂无完整专注记录。'))}
    </div></div></div>`;
}
function settings() {
  return `<div class="row row-cards"><div class="col-md-6">${card('专注设置', `<label class="form-label" for="goal">每日目标（轮）</label><select id="goal" class="form-select mb-3">${options(Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, i + 1])), s.goal)}</select><div class="btn-list">${button('theme', s.theme === 'dark' ? '浅色模式' : '深色模式')}${button('sound', s.sound ? '关闭提示音' : '启用提示音')}</div>`)}</div>
    <div class="col-md-6">${card('迁移与备份', `<p>任务、打卡、复盘和专注记录只存于当前浏览器。清除站点数据前请导出。备份包含任务名称和笔记，请妥善保管。</p><div class="btn-list">${button('export', '导出备份', '', 'btn-primary', 'download')}${button('import', '恢复备份', '', '', 'upload')}</div><input type="file" accept="application/json,.json" id="restore" hidden><p class="form-hint mt-2">恢复前会校验文件并显示记录数量，确认后覆盖本机数据。</p>`)}</div></div>`;
}
function render() {
  completedRounds = P.counts(s.log);
  const route = page();
  document.documentElement.dataset.bsTheme = s.theme;
  $('nav').innerHTML = Object.entries(pages)
    .filter(([id]) => id !== 'settings')
    .map(
      ([id, [label, img]]) =>
        `<a class="nav-link ${route === id ? 'active' : ''}" ${route === id ? 'aria-current="page"' : ''} href="#${id}">${icon(img)}${label}</a>`,
    )
    .join('');
  $('quick').innerHTML =
    `<a class="btn btn-sm" href="#today" aria-label="返回专注">${icon(s.rest ? 'coffee' : 'clock')}<span id="mini-time"></span></a>${tool('theme', '切换主题', '', s.theme === 'light' ? 'moon' : 'sun')}<a class="btn btn-icon btn-ghost-secondary" href="#settings" aria-label="设置">${icon('settings')}</a>`;
  $('date').textContent = `${day} · 星期${weekName(day)}`;
  $('title').textContent = pages[route][2];
  $('tools').innerHTML =
    route === 'habits'
      ? button('new-habit', '新建习惯', '', 'btn-primary', 'plus')
      : route === 'settings'
        ? ''
        : button('new', '新建任务', 'todo', 'btn-primary', 'plus');
  $('view').innerHTML = { today: overview, tasks: board, plan, habits, review, settings }[route]();
  tick();
}
function openEditor(title, content, submit, other = '') {
  const dialog = $('editor');
  dialog.innerHTML = `<form><div class="card-header"><h2 class="card-title" id="edit-title">${title}</h2><button type="button" class="btn-close ms-auto" aria-label="关闭" data-act="close"></button></div><div class="card-body">${content}</div><div class="card-footer d-flex gap-2">${other}<button type="button" class="btn ms-auto" data-act="close">取消</button><button type="submit" class="btn btn-primary">保存</button></div></form>`;
  dialog.querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    if (submit(form) === false) return;
    dialog.close();
    commit();
  };
  dialog.showModal();
}
const templates = {
  study: ['完成一节课程', '预习问题\n独立练习\n整理错题'],
  work: ['交付一份工作成果', '明确交付标准\n完成初稿\n检查并提交'],
  life: ['每日整理', '清理桌面\n准备明日用品'],
};
function editTask(item, kind, state = 'todo') {
  if (item && locked() && item.id === s.selected)
    return notice('请在本轮结束或重置后编辑关联任务。');
  const task = item || {
    name: templates[kind]?.[0] || '',
    project,
    category: kind || (category === 'all' ? 'study' : category),
    date: page() === 'plan' ? planDay : day,
    estimate: kind ? 2 : 1,
    priority: 1,
    steps: [],
  };
  const steps = templates[kind]?.[1] ?? task.steps.map((x) => x.text).join('\n');
  openEditor(
    item ? '编辑任务' : '新建任务',
    `<label class="form-label">任务名称<input class="form-control mt-1" name="name" id="task" required maxlength="100" pattern=".*\\S.*" value="${escape(task.name)}" autofocus></label>
    <div class="row g-2 my-2"><label class="form-label col-6">领域<select name="category" class="form-select mt-1">${options(P.categories, task.category)}</select></label>
    <label class="form-label col-6">项目<input class="form-control mt-1" name="project" maxlength="60" value="${escape(task.project)}" placeholder="如：六级备考"></label>
    <label class="form-label col-12">计划日期<input class="form-control mt-1" type="date" name="date" required value="${task.date}"></label>
    <label class="form-label col-6">预计轮数<input class="form-control mt-1" type="number" min="1" max="32" name="estimate" value="${task.estimate}" required></label>
    <label class="form-label col-6">优先级<select class="form-select mt-1" name="priority">${options(['低', '普通', '高'], task.priority)}</select></label></div>
    <label class="form-label">步骤（每行一项）<textarea class="form-control mt-1" name="steps" rows="4" maxlength="500">${escape(steps)}</textarea></label>`,
    (form) => {
      const previous = [...task.steps];
      const steps = form
        .get('steps')
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean)
        .map((text) => {
          const i = previous.findIndex((x) => x.text === text);
          return i < 0 ? { text, done: false } : previous.splice(i, 1)[0];
        });
      if (!P.validDate(form.get('date'))) {
        alert('请检查日期');
        return false;
      }
      Object.assign(task, {
        name: form.get('name').trim(),
        project: form.get('project').trim(),
        category: form.get('category'),
        date: form.get('date'),
        estimate: +form.get('estimate'),
        priority: +form.get('priority'),
        steps,
      });
      if (!item) {
        task.id = id();
        P.status(s, task, state, day);
        s.tasks.push(task);
      }
      query = '';
      category = 'all';
      project = '';
      notice(task.date > day ? '已排入 ' + task.date : '已保存任务');
    },
    item ? button('delete', '删除', item.id, 'btn-outline-danger') : '',
  );
}
function checkHabit(value) {
  const [n, d] = value.split(':');
  const h = s.habits.find((x) => x.id === +n);
  if (!h || h.archived || d > day || !P.validDate(d)) return;
  h.days = h.days.includes(d) ? h.days.filter((x) => x !== d) : [...h.days, d];
  commit();
}
function toggle() {
  prepareBell();
  if (!s.rest && selected()) P.status(s, selected(), 'active', day);
  Clock.toggle(s, Date.now());
  commit();
}
function download() {
  const a = document.createElement('a');
  a.download = `focus-${day}.json`;
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function restoreFile(file) {
  if (!file) return;
  try {
    const next = P.restore(JSON.parse(await file.text()));
    if (
      !confirm(
        `恢复 ${next.tasks.length} 项任务、${next.habits.length} 个习惯和 ${next.log.length} 次专注？将覆盖当前数据。`,
      )
    )
      return;
    lastRaw = localStorage.getItem(key);
    s = next;
    $('warning').hidden = true;
    commit();
    notice('已恢复备份');
  } catch {
    notice('备份格式不正确，未替换原有记录。');
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const { act, value } = b.dataset,
    task = s.tasks.find((t) => t.id === +value);
  switch (act) {
    case 'close':
      $('editor').close();
      return;
    case 'new':
      return editTask(null, null, value || 'todo');
    case 'template':
      return editTask(null, value);
    case 'edit':
      return editTask(task);
    case 'delete':
      if (!task || !confirm('删除此任务？已记录的专注时间会保留。')) return;
      s.tasks = s.tasks.filter((t) => t !== task);
      if (s.selected === task.id) s.selected = null;
      $('editor').close();
      break;
    case 'move':
      task.date = planDay;
      break;
    case 'schedule':
      return schedulePreview();
    case 'plan-day':
      planDay = value;
      return render();
    case 'review-day':
      reviewDay = value;
      return render();
    case 'range':
      range = range === 7 ? 30 : 7;
      return render();
    case 'duration':
      if (locked() || s.rest) return;
      s.minutes = +value;
      Clock.reset(s);
      break;
    case 'toggle':
      return toggle();
    case 'focus':
      if (locked() || s.rest) return;
      s.selected = task.id;
      location.hash = 'today';
      return toggle();
    case 'reset':
      if (locked() && !confirm('放弃本轮计时？已完成的记录会保留。')) return;
      Clock.reset(s);
      break;
    case 'theme':
      s.theme = s.theme === 'dark' ? 'light' : 'dark';
      break;
    case 'sound':
      s.sound = !s.sound;
      prepareBell();
      bell();
      break;
    case 'new-habit':
      return openEditor(
        '每日习惯',
        '<label class="form-label">完成标准<input class="form-control mt-2" name="name" required autofocus maxlength="100" pattern=".*\\S.*" placeholder="例如：阅读 10 页"></label>',
        (f) => {
          s.habits.push({ name: f.get('name').trim(), id: id(), days: [], archived: false });
        },
      );
    case 'habit':
      return checkHabit(value);
    case 'archive-habit': {
      const h = s.habits.find((x) => x.id === +value);
      h.archived = !h.archived;
      break;
    }
    case 'export':
      return download();
    case 'import':
      return $('restore').click();
    default:
      return;
  }
  commit();
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'search') {
    query = el.value;
    $('board').innerHTML = columns();
  }
  if (el.id === 'journal') {
    s.reviews[reviewDay] = el.value;
    save();
    if ($('saved')) $('saved').textContent = $('warning').hidden ? '已保存' : '请检查存储状态';
  }
});
document.addEventListener('change', (e) => {
  const el = e.target,
    d = el.dataset;
  if (d.habit) return checkHabit(d.habit);
  if (d.done || d.status) {
    const task = s.tasks.find((t) => t.id === Number(d.done || d.status));
    if (task.id === s.selected && locked()) return render();
    P.status(s, task, d.done ? (el.checked ? 'done' : 'todo') : el.value, day);
  } else if (d.step) {
    const [n, i] = d.step.split(':');
    s.tasks.find((t) => t.id === +n).steps[i].done = el.checked;
  } else if (el.id === 'target') s.selected = Number(el.value) || null;
  else if (el.id === 'goal') s.goal = +el.value;
  else if (el.id === 'category') {
    category = el.value;
    return render();
  } else if (el.id === 'project') {
    project = el.value;
    return render();
  } else if (el.id === 'restore') {
    const file = el.files[0];
    el.value = '';
    return restoreFile(file);
  } else return;
  commit();
});
window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target === document.body && !$('editor').open && !e.repeat) {
    e.preventDefault();
    toggle();
  }
});
window.addEventListener('storage', (e) => {
  if (e.key === key) {
    $('editor').close();
    read();
    render();
  }
});
document.addEventListener('visibilitychange', tick);
read();
render();
setInterval(tick, 500);
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker
    .register('./sw.js')
    .catch(() => warn('离线缓存未就绪，当前页面仍可使用。'));
}
