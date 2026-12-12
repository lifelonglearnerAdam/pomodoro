'use strict';
const $ = id => document.getElementById(id);
const key = 'focus-log.v1';
const presets = [...document.querySelectorAll('.presets button')];
let s = Clock.initial(), audio;
function offline() { $('storage').textContent = '存储不可用，关闭前请先导出记录。'; }
function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Array.isArray(saved.log) && Array.isArray(saved.tasks) &&
        [15,25,45,60].includes(saved.minutes) && Number.isFinite(saved.left)) s = saved;
    else s = Clock.initial();
  } catch { offline(); }
}
function commit() {
  try { localStorage.setItem(key, JSON.stringify(s)); } catch { offline(); }
  paint();
}
function bell() {
  if (!audio || !s.sound) return;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.frequency.value = 660;
  gain.gain.setValueAtTime(0.1, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.54);
  osc.connect(gain).connect(audio.destination);
  osc.start(); osc.stop(audio.currentTime + 0.55);
}
const date = d => d.toLocaleDateString('zh-CN');
let lastDay;
function tick() {
  const now = Date.now();
  if (Clock.sync(s, now)) { commit(); bell(); return; }
  if (lastDay !== date(new Date())) { paint(); return; }
  const left = s.deadline ? s.deadline - now : s.left;
  const n = Math.ceil(left/1000);
  const time = [Math.floor(n/60), n%60].map(x => String(x).padStart(2,'0')).join(':');
  if ($('time').textContent !== time) $('time').textContent = time;
  document.title = time + (s.rest ? ' · 休息' : ' · 专注');
  const ratio = Math.min(1, left/((s.rest ? 5 : s.minutes)*Clock.minute));
  $('ring').style.setProperty('--fill', `${100*ratio}%`);
}
const locked = () => !s.rest && (s.deadline > 0 || s.left !== s.minutes * Clock.minute);
function paint() {
  lastDay = date(new Date());
  $('date').textContent = lastDay;
  document.body.classList.toggle('rest',s.rest);
  $('phase').textContent = s.rest ? '休息' : '专注';
  $('caption').textContent = s.rest ? '起身走一走' : s.tasks.find(t => t.id === s.selected)?.name || '自由专注';
  $('toggle').textContent = s.deadline ? '暂停' : locked() || s.rest ? '继续' : '开始专注';
  $('skip').hidden = !s.rest;
  $('sound').textContent = s.sound ? '提示音 · 开' : '提示音 · 关';
  $('sound').setAttribute('aria-pressed',s.sound);
  $('hint').textContent = s.rest ? '休息结束后，准备好再开始下一轮。' : '完成一轮自动休息 5 分钟 · 仅统计完整轮次';
  for (const b of presets) {
    b.disabled = locked() || s.rest;
    b.setAttribute('aria-pressed', +b.textContent === s.minutes);
  }
  $('goal').value = s.goal;
  const days = Array.from({length:7},(_,i) => {
    const d = new Date(); d.setDate(d.getDate()-6+i);
    return { d, total:0, count:0 };
  });
  const byDay = new Map(days.map(x => [date(x.d),x]));
  const counts = new Map();
  for (const row of s.log) {
    const day = byDay.get(date(new Date(row.end)));
    if (day) { day.total += row.minutes; day.count++; }
    counts.set(row.id,(counts.get(row.id)||0)+1);
  }
  $('total').textContent = days[6].total;
  $('rounds').textContent = `${days[6].count} / ${s.goal} 轮`;
  const max = Math.max(1,...days.map(d => d.total));
  $('week').innerHTML = days.map(({d,total}) => `<div>${total}<b style="height:${total*58/max}px"></b>${'日一二三四五六'[d.getDay()]}</div>`).join('');
  $('left').textContent = `${s.tasks.filter(t => !t.done).length} 项待办`;
  $('clear').hidden = !s.tasks.some(t => t.done);
  $('queue').replaceChildren();
  for (const t of s.tasks) {
    const li = document.createElement('li');
    li.className = t.done ? 'done' : t.id === s.selected ? 'active' : '';
    const check = document.createElement('button'), name = document.createElement('button');
    check.textContent = t.done ? '✓' : '○'; check.setAttribute('aria-label', `${t.done?'恢复':'完成'} ${t.name}`);
    check.disabled = locked() && t.id === s.selected;
    check.onclick = () => { t.done = !t.done; if (s.selected === t.id) s.selected = null; commit(); };
    name.className = 'name'; name.textContent = t.name; name.disabled = locked() || t.done;
    name.setAttribute('aria-pressed', t.id === s.selected);
    name.onclick = () => { s.selected = s.selected === t.id ? null : t.id; commit(); };
    li.append(check,name,`${counts.get(t.id)||0} 轮`); $('queue').append(li);
  }
  tick();
}
for (let i=1; i<=16; i++) $('goal').add(new Option(i,i));
$('goal').onchange = e => { s.goal = +e.target.value; commit(); };
$('sound').onclick = () => {
  if (!s.sound && window.AudioContext) audio ||= new AudioContext();
  s.sound = !s.sound && !!audio; bell(); commit();
};
$('add').onsubmit = e => {
  e.preventDefault();
  const name = $('task').value.trim(); if (!name) return;
  const id = Date.now(); s.tasks.push({id, name, done:false});
  if (!locked() && !s.selected) s.selected = id;
  $('task').value = ''; commit();
};
$('clear').onclick = () => { s.tasks = s.tasks.filter(t => !t.done); commit(); };
for (const b of presets) b.onclick = () => { s.minutes = +b.textContent; Clock.reset(s); commit(); };
$('toggle').onclick = () => {
  if (s.sound && window.AudioContext) { audio ||= new AudioContext(); audio.resume(); }
  Clock.toggle(s,Date.now()); commit();
};
$('reset').onclick = () => { if (!locked() || confirm('重置本轮计时？已完成的记录会保留。')) { Clock.reset(s); commit(); } };
$('skip').onclick = () => { Clock.reset(s); commit(); };
$('export').onclick = () => {
  const blob = new Blob([JSON.stringify(s.log.map(r => ({...r, completedAt:new Date(r.end).toISOString()})),null,2)],{type:'application/json'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download='focus-log.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),1000);
};
window.addEventListener('keydown',e => {
  if (e.code === 'Space' && e.target === document.body && !e.repeat) { e.preventDefault(); $('toggle').click(); }
});
window.addEventListener('storage',e => { if (e.key === key) { restore(); paint(); } });
document.addEventListener('visibilitychange',tick);
restore(); paint(); setInterval(tick,500);
