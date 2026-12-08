const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const site = path.join(__dirname, '..', 'site');
const read = f => fs.readFileSync(path.join(site, f), 'utf8');

/* ---------- tiny DOM: enough for the study scripts, nothing more ---------- */
function storage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {get length() { return data.size; }, key: i => [...data.keys()][i] ?? null,
    getItem: k => data.has(k) ? data.get(k) : null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k), data};
}
class El {
  constructor(tag, id) { this.tagName = tag; this.id = id || ''; this.children = []; this.dataset = {}; this.style = {}; this.attrs = {}; this.handlers = {}; this.hidden = false; this.disabled = false; this._text = ''; this.value = ''; this.checked = false; this.className = ''; this.parent = null; }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(t, f) { (this.handlers[t] ||= []).push(f); }
  fire(t, target = this) { for (const f of this.handlers[t] || []) f.call(this, {type: t, target, preventDefault() {}}); }
  focus() {} select() {}
  closest(sel) {
    for (let el = this; el; el = el.parent) {
      if (sel === 'li[data-id]' && el.tagName === 'li' && el.dataset.id) return el;
      if (sel === '[data-act]' && el.dataset.act) return el;
      if (sel === '.note-open' && el.className === 'note-open') return el;
    }
    return null;
  }
  all() { return [this, ...this.children.flatMap(c => c.all())]; }
}
function dom(ids, extra = []) {
  const els = Object.fromEntries(ids.map(id => [id, new El('div', id)]));
  const document = {title: 'পড়ার ঘড়ি', hidden: false, activeElement: null, handlers: {},
    getElementById: id => els[id] || null, createElement: tag => new El(tag),
    querySelectorAll: sel => sel === '[data-timer-mode]' ? extra : [],
    addEventListener(t, f) { (this.handlers[t] ||= []).push(f); }, execCommand: () => true};
  return {els, document};
}
function clock(start) {
  let now = Date.parse(start), interval = null;
  class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
  return {Date: FakeDate, setInterval: f => { interval = f; return 1; }, clearInterval: () => { interval = null; },
    setTimeout: f => { f(); return 1; }, clearTimeout: () => {},
    advance(ms) { now += ms; if (interval) interval(); }, get running() { return !!interval; }};
}
function load(ctx, files) { vm.createContext(ctx); ctx.window = ctx; for (const f of files) vm.runInContext(read(f), ctx); return ctx; }

const TIMER_IDS = ['study-timer', 'timerChapter', 'timerDisplay', 'timerLabel', 'timerBar', 'timerStart', 'timerReset', 'timerSkip', 'timerMessage', 'timerTick',
  'prefFocus', 'prefShort', 'prefLong', 'prefSave', 'notifyBtn', 'prefStatus', 'manualMinutes', 'manualAdd', 'manualStatus',
  'statToday', 'statWeek', 'statAvg', 'statStreak', 'weekChart', 'chapterTime', 'chapterTimeEmpty', 'historyClear',
  'noteChapter', 'noteText', 'noteCount', 'noteSave', 'noteDelete', 'noteStatus', 'noteSearch', 'noteSummary', 'noteList'];
function timerPage(localStorage, time) {
  const modes = ['focus', 'short', 'long'].map(m => { const b = new El('button'); b.dataset.timerMode = m; return b; });
  const {els, document} = dom(TIMER_IDS, modes);
  const c = clock(time), events = {};
  const ctx = load({document, localStorage, navigator: {}, confirm: () => true, Math, JSON, Number, Object, Array, String,
    Date: c.Date, setInterval: c.setInterval, clearInterval: c.clearInterval, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout,
    addEventListener: (t, f) => { events[t] = f; }}, ['assets/chapters.js', 'assets/study-store.js', 'assets/study-timer.js']);
  return {els, modes, clock: c, ctx, document, events, data: () => JSON.parse(localStorage.getItem('hsc2027-study'))};
}

/* ---------- chapter list ---------- */
test('the chapter list used by the timer and notes is generated from the tracker and up to date', () => {
  const {build, chapterGroups} = require('../scripts/chapter-list.cjs');
  assert.equal(read('assets/chapters.js'), build(), 'run node scripts/chapter-list.cjs');
  const groups = chapterGroups(read('tracker.html'));
  const keys = groups.flatMap(g => g.c.map(c => c[0]));
  assert.equal(keys.length, (read('tracker.html').match(/<div class="(?:chap|item)" /g) || []).length, 'every tracker row is offered');
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.includes('physics:1') && keys.includes('english-2:0') && keys.includes('marketing:0'));
  assert.ok(groups.some(g => g.c.some(c => c[0] === 'bangla:11' && c[1] === 'লালসালু (উপন্যাস)')), 'badges are kept in the name');
  assert.equal(groups[0].n, 'পদার্থবিজ্ঞান ১ম ও ২য় পত্র');
  assert.deepEqual(groups[0].c[1], ['physics:1', '১ম পত্র: ভেক্টর']);
});

/* ---------- storage ---------- */
test('study data is validated, uses Bangladesh dates and merges without losing either side', () => {
  const ctx = load({localStorage: storage(), Math, JSON, Date}, ['assets/study-store.js']);
  const S = ctx.HSCStudy;
  assert.equal(S.bdDate(Date.parse('2026-12-03T19:30:00Z')), '2026-12-04', '1:30am in Dhaka is already the next day');
  assert.equal(S.bdDate(Date.parse('2026-12-03T17:59:00Z')), '2026-12-03');
  const dirty = S.clean({sessions: [{id: 'abcd1', d: '2026-12-01', m: 25, c: 'physics:1'}, {id: 'x', d: '2026-12-01', m: 25}, {id: 'abcd2', d: 'today', m: 25},
    {id: 'abcd3', d: '2026-12-01', m: 9999}, {id: 'abcd4', d: '2026-12-02', m: 10, c: '<script>'}],
    notes: {'physics:1': {t: 'A·B = AB cosθ', u: 5}, 'bad key': {t: 'x', u: 1}, 'math:0': {t: '   ', u: 1}},
    tasks: [{id: 'task1', d: '2026-12-01', t: '  ১০টা অঙ্ক  ', done: 1}, {id: 'task2', d: '2026-12-01', t: ''}], prefs: {focus: 500, short: 10, long: 'x'}});
  assert.deepEqual(JSON.parse(JSON.stringify(dirty)), {v: 1, sessions: [{id: 'abcd1', d: '2026-12-01', m: 25, c: 'physics:1'}, {id: 'abcd4', d: '2026-12-02', m: 10, c: ''}],
    notes: {'physics:1': {t: 'A·B = AB cosθ', u: 5}}, tasks: [{id: 'task1', d: '2026-12-01', t: '১০টা অঙ্ক', done: false}], prefs: {focus: 25, short: 10, long: 15}});
  assert.equal(S.clean({notes: {'math:0': {t: 'x'.repeat(5000), u: 1}}}).notes['math:0'].t.length, 3000);

  const phone = {sessions: [{id: 'aaaa1', d: '2026-12-02', m: 25, c: ''}], notes: {'physics:1': {t: 'old', u: 1}, 'math:0': {t: 'mine', u: 9}}, tasks: [{id: 'task1', d: '2026-12-02', t: 'a', done: false}]};
  const code = {sessions: [{id: 'aaaa1', d: '2026-12-02', m: 25, c: ''}, {id: 'bbbb2', d: '2026-12-01', m: 50, c: 'math:0'}], notes: {'physics:1': {t: 'new', u: 2}, 'math:0': {t: 'older', u: 3}}, tasks: [{id: 'task1', d: '2026-12-02', t: 'a', done: true}, {id: 'task2', d: '2026-12-02', t: 'b', done: false}]};
  const merged = S.merge(phone, code);
  assert.deepEqual(Array.from(merged.sessions, s => s.id), ['bbbb2', 'aaaa1'], 'no duplicate session, sorted by day');
  assert.equal(merged.notes['physics:1'].t, 'new'); assert.equal(merged.notes['math:0'].t, 'mine', 'newer note wins');
  assert.deepEqual(JSON.parse(JSON.stringify(merged.tasks.map(t => [t.id, t.done]))), [['task1', true], ['task2', false]]);
  assert.equal(S.bn(2027), '২০২৭');
  assert.ok(!S.KEY.startsWith('hsc2027:'), 'the tracker reset button must not wipe notes and study time');
});

/* ---------- backup ---------- */
function backupPage(localStorage, withStudy = true) {
  const {els, document} = dom(['backupCode', 'backupStatus', 'backupMake', 'backupRestore']);
  let reloaded = false;
  const ctx = {document, navigator: {}, localStorage, location: {reload: () => { reloaded = true; }}, setTimeout: f => f(), Math, JSON, Date,
    btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary'), unescape, escape, encodeURIComponent, decodeURIComponent};
  load(ctx, withStudy ? ['assets/study-store.js', 'assets/progress-backup.js'] : ['assets/progress-backup.js']);
  return {els, reloaded: () => reloaded};
}
const backupData = {v: 1, sessions: [{id: 'aaaa1', d: '2026-12-02', m: 25, c: 'physics:1'}, {id: 'aaaa2', d: '2026-12-03', m: 30, c: ''}],
  notes: {'physics:1': {t: 'ভেক্টর: A·B = AB cosθ', u: 7}}, tasks: [{id: 'task1', d: '2026-12-03', t: '১০টা অঙ্ক', done: false}], prefs: {focus: 30, short: 5, long: 15}};
test('the backup code also carries study time, notes and tasks, and restores them on a new phone', () => {
  const old = backupPage(storage({'hsc2027:physics:0': '1', 'hsc2027-study': JSON.stringify(backupData)}));
  old.els.backupMake.fire('click');
  const code = old.els.backupCode.value;
  assert.match(code, /^HSC27-[A-Za-z0-9+/=]+$/);
  assert.equal(old.els.backupStatus.textContent, '1টি টিক, 2টি পড়ার সেশন, 1টি নোট ও 1টি কাজের কোড কপি হয়েছে। এটি নিজের WhatsApp বা নোটে রেখে দাও।');
  const decoded = JSON.parse(Buffer.from(code.slice(6), 'base64').toString('utf8'));
  assert.equal(decoded.v, 2); assert.deepEqual(decoded.t, ['physics:0']);

  const fresh = storage({'hsc2027-study': JSON.stringify({v: 1, sessions: [{id: 'zzzz9', d: '2026-12-04', m: 15, c: ''}], notes: {}, tasks: []})});
  const app = backupPage(fresh);
  app.els.backupCode.value = code; app.els.backupRestore.fire('click');
  assert.equal(fresh.getItem('hsc2027:physics:0'), '1');
  const restored = JSON.parse(fresh.getItem('hsc2027-study'));
  assert.deepEqual(restored.sessions.map(s => s.id), ['aaaa1', 'aaaa2', 'zzzz9'], 'merged with what the new phone already had');
  assert.equal(restored.notes['physics:1'].t, 'ভেক্টর: A·B = AB cosθ');
  assert.equal(restored.prefs.focus, 30);
  assert.match(app.els.backupStatus.textContent, /^1টি টিক, 2টি পড়ার সেশন, 1টি নোট ও 1টি কাজ ফিরিয়ে আনা হয়েছে/);
  assert.ok(app.reloaded());

  // An old copy of the page without the study store explains instead of silently dropping the notes.
  const oldPage = backupPage(storage(), false);
  oldPage.els.backupCode.value = code; oldPage.els.backupRestore.fire('click');
  assert.match(oldPage.els.backupStatus.textContent, /পেজটি রিফ্রেশ করে আবার চেষ্টা করো/);
});

test('ticks-only codes keep the original format so older copies of the site can still read them', () => {
  const a = backupPage(storage({'hsc2027:physics:0': '1', 'hsc2027-study': JSON.stringify({v: 1, sessions: [], notes: {}, tasks: [], prefs: {focus: 40}})}));
  a.els.backupMake.fire('click');
  assert.deepEqual(JSON.parse(Buffer.from(a.els.backupCode.value.slice(6), 'base64').toString('utf8')), ['physics:0']);
  assert.match(a.els.backupStatus.textContent, /^1টি টিকের কোড কপি হয়েছে/);
  const legacy = 'HSC27-' + Buffer.from(JSON.stringify(['math:2'])).toString('base64');
  const s = storage(), b = backupPage(s);
  b.els.backupCode.value = legacy; b.els.backupRestore.fire('click');
  assert.equal(s.getItem('hsc2027:math:2'), '1');
  for (const bad of [{v: 3, s: {}}, {v: 2}, {v: 2, t: ['x:<b>'], s: {}}]) {
    b.els.backupCode.value = 'HSC27-' + Buffer.from(JSON.stringify(bad)).toString('base64'); b.els.backupRestore.fire('click');
    assert.match(b.els.backupStatus.textContent, /কোডটি ঠিক নয়/, JSON.stringify(bad));
  }
  const empty = backupPage(storage());
  empty.els.backupMake.fire('click');
  assert.match(empty.els.backupStatus.textContent, /ব্যাকআপের কিছু নেই/);
});

/* ---------- timer ---------- */
test('a 25 minute reading session is logged for the chosen chapter, then breaks follow, with a long break after 4', () => {
  const ls = storage();
  const p = timerPage(ls, '2026-12-03T20:00:00+06:00');
  assert.equal(p.els.timerDisplay.textContent, '২৫:০০');
  assert.ok(p.els.timerChapter.children.length > 20, 'chapters offered');
  p.els.timerChapter.value = 'physics:1'; p.els.timerChapter.fire('change');
  p.els.timerStart.fire('click');
  assert.equal(p.els.timerStart.textContent, '⏸ থামাও');
  p.clock.advance(60e3);
  assert.equal(p.els.timerDisplay.textContent, '২৪:০০');
  assert.match(p.document.title, /^২৪:০০ · পড়া \| /);
  p.clock.advance(24 * 60e3);
  assert.deepEqual(p.data().sessions.map(s => [s.d, s.m, s.c]), [['2026-12-03', 25, 'physics:1']]);
  assert.match(p.els.timerMessage.textContent, /^২৫ মিনিট পড়া যোগ হলো · পদার্থবিজ্ঞান ১ম ও ২য় পত্র — ১ম পত্র: ভেক্টর। এবার ছোট বিরতি নাও।$/);
  assert.equal(p.els['study-timer'].dataset.mode, 'short');
  assert.equal(p.els.timerDisplay.textContent, '০৫:০০');
  assert.equal(p.els.timerTick.hidden, false, 'offers to tick the chapter in the tracker');
  p.els.timerTick.fire('click');
  assert.equal(ls.getItem('hsc2027:physics:1'), '1');
  assert.equal(p.els.statToday.textContent, '২৫ মিনিট');
  for (let round = 2; round <= 4; round++) {
    p.els.timerStart.fire('click'); p.clock.advance(5 * 60e3);   // short break
    assert.equal(p.els['study-timer'].dataset.mode, 'focus');
    p.els.timerStart.fire('click'); p.clock.advance(25 * 60e3);  // reading
  }
  assert.equal(p.els['study-timer'].dataset.mode, 'long', 'long break after the 4th session');
  assert.equal(p.els.timerDisplay.textContent, '১৫:০০');
  assert.equal(p.data().sessions.length, 4);
  assert.equal(p.els.statToday.textContent, '১ ঘণ্টা ৪০ মিনিট');
});

test('pausing keeps the remaining time, skipping logs the minutes read, and a reload continues the clock', () => {
  const ls = storage();
  let p = timerPage(ls, '2026-12-04T00:30:00+06:00');
  p.els.timerStart.fire('click'); p.clock.advance(10 * 60e3 + 20e3);
  p.els.timerStart.fire('click');
  assert.equal(p.els.timerDisplay.textContent, '১৪:৪০');
  assert.equal(p.els.timerStart.textContent, '▶ আবার চালু করো');
  p.clock.advance(30 * 60e3);
  assert.equal(p.els.timerDisplay.textContent, '১৪:৪০', 'paused clock does not move');
  p.els.timerSkip.fire('click');
  assert.deepEqual(p.data().sessions.map(s => [s.d, s.m]), [['2026-12-04', 10]], 'after midnight in Dhaka counts for the new day');
  assert.match(p.els.timerMessage.textContent, /আগেভাগে শেষ: ১০ মিনিট পড়া যোগ হলো/);

  // Start reading, close the page, come back after the session should have ended.
  p.els.timerSkip.fire('click');
  p.els.timerStart.fire('click');
  const saved = JSON.parse(ls.getItem('hsc2027-timer'));
  assert.equal(saved.mode, 'focus'); assert.equal(typeof saved.endsAt, 'number');
  p = timerPage(ls, new Date(saved.endsAt + 5 * 60e3).toISOString());
  assert.equal(p.data().sessions.length, 2);
  assert.match(p.els.timerMessage.textContent, /^ঘড়ি বন্ধ থাকা অবস্থায় সময় শেষ হয়েছে।/);
  assert.equal(p.els['study-timer'].dataset.mode, 'short');
});

test('settings change the lengths, manual minutes are added, and the 7-day chart and streak use Bangladesh days', () => {
  const day = d => ({id: 'id' + d.replace(/-/g, ''), d, m: 30, c: 'math:0'});
  const ls = storage({'hsc2027-study': JSON.stringify({v: 1, sessions: [day('2026-11-30'), day('2026-12-01'), day('2026-12-02')], notes: {}, tasks: []})});
  const p = timerPage(ls, '2026-12-03T09:00:00+06:00');
  assert.equal(p.els.statStreak.textContent, '৩ দিন', 'today is not over yet, so yesterday keeps the streak');
  assert.equal(p.els.statWeek.textContent, '১ ঘণ্টা ৩০ মিনিট');
  const bars = p.els.weekChart.children;
  assert.equal(bars.length, 7);
  assert.equal(bars[6].attrs['aria-label'], 'বৃহস্পতিবার (আজ): ০ মিনিট');
  assert.equal(bars[5].attrs['aria-label'], 'বুধবার: ৩০ মিনিট');
  assert.equal(bars[5].children[1].children[0].style.height, '100.0%');
  assert.equal(p.els.chapterTime.children[0].textContent, 'উচ্চতর গণিত ১ম ও ২য় পত্র — ' + p.ctx.HSC_CHAPTERS[2].c[0][1] + '১ ঘণ্টা ৩০ মিনিট');
  p.els.prefFocus.value = '50'; p.els.prefShort.value = '10'; p.els.prefLong.value = '999';
  p.els.prefSave.fire('click');
  assert.equal(p.els.timerDisplay.textContent, '৫০:০০');
  assert.deepEqual(p.data().prefs, {focus: 50, short: 10, long: 15});
  p.els.manualMinutes.value = '45'; p.els.manualAdd.fire('click');
  assert.equal(p.els.statToday.textContent, '৪৫ মিনিট');
  assert.equal(p.els.statStreak.textContent, '৪ দিন');
  p.els.manualMinutes.value = '0'; p.els.manualAdd.fire('click');
  assert.match(p.els.manualStatus.textContent, /১ থেকে ৬০০/);
});

test('chapter notes save as you type, list newest first, can be searched and deleted', () => {
  const ls = storage();
  const p = timerPage(ls, '2026-12-03T21:00:00+06:00');
  assert.equal(p.els.noteText.disabled, true);
  p.els.noteChapter.value = 'physics:1'; p.els.noteChapter.fire('change');
  assert.equal(p.els.noteText.disabled, false);
  p.els.noteText.value = 'ডট গুণফল: A·B = AB cosθ <b>'; p.els.noteText.fire('input');
  assert.equal(p.data().notes['physics:1'].t, 'ডট গুণফল: A·B = AB cosθ <b>');
  assert.equal(p.els.noteStatus.textContent, 'সেভ হয়েছে ✓');
  p.clock.advance(1000);
  p.els.noteChapter.value = 'math:0'; p.els.noteChapter.fire('change');
  p.els.noteText.value = 'সূত্র মুখস্থ'; p.els.noteSave.fire('click');
  assert.deepEqual(p.els.noteList.children.map(li => li.children[0].dataset.key), ['math:0', 'physics:1']);
  assert.equal(p.els.noteList.children[1].children[2].textContent, 'ডট গুণফল: A·B = AB cosθ <b>', 'shown as text, never as markup');
  p.els.noteSearch.value = 'cos'; p.els.noteSearch.fire('input');
  assert.equal(p.els.noteList.children.length, 1);
  assert.match(p.els.noteSummary.textContent, /খুঁজে পাওয়া গেছে ১টি/);
  p.els.noteList.fire('click', p.els.noteList.children[0].children[0]);
  assert.equal(p.els.noteChapter.value, 'physics:1');
  assert.equal(p.els.noteText.value, 'ডট গুণফল: A·B = AB cosθ <b>');
  p.els.noteDelete.fire('click');
  assert.equal(p.data().notes['physics:1'], undefined);
  assert.deepEqual(Object.keys(p.data().notes), ['math:0']);
});

/* ---------- today's tasks ---------- */
test('today\'s tasks can be added, ticked and deleted; unfinished ones from earlier days can be brought to today', () => {
  const ls = storage({'hsc2027-study': JSON.stringify({v: 1, sessions: [], notes: {}, tasks: [
    {id: 'old01', d: '2026-12-01', t: 'রসায়ন পড়া', done: false}, {id: 'old02', d: '2026-12-01', t: 'শেষ', done: true}, {id: 'old03', d: '2026-10-01', t: 'পুরোনো শেষ', done: true}]})});
  const {els, document} = dom(['taskForm', 'taskInput', 'taskStatus', 'taskDate', 'taskBar', 'taskSummary', 'taskList', 'taskClearDone', 'taskOld', 'taskOldCount', 'taskOldList']);
  const c = clock('2026-12-03T22:00:00+06:00'), events = {};
  load({document, localStorage: ls, Math, JSON, Number, Object, Array, String, Date: c.Date, setInterval: c.setInterval, addEventListener: (t, f) => { events[t] = f; }},
    ['assets/study-store.js', 'assets/daily-tasks.js']);
  const data = () => JSON.parse(ls.getItem('hsc2027-study'));
  assert.match(els.taskSummary.textContent, /এখনো কোনো কাজ লেখা হয়নি/);
  assert.equal(els.taskOld.hidden, false); assert.equal(els.taskOldCount.textContent, '১');
  els.taskInput.value = '  পদার্থবিজ্ঞান ১০টা অঙ্ক  '; els.taskForm.fire('submit');
  els.taskInput.value = 'ICT MCQ'; els.taskForm.fire('submit');
  els.taskInput.value = '   '; els.taskForm.fire('submit');
  assert.equal(els.taskStatus.textContent, 'কাজের নাম লেখো।');
  assert.deepEqual(data().tasks.filter(t => t.d === '2026-12-03').map(t => t.t), ['পদার্থবিজ্ঞান ১০টা অঙ্ক', 'ICT MCQ']);
  assert.ok(!data().tasks.some(t => t.id === 'old03'), 'finished tasks older than 30 days are dropped');
  const first = els.taskList.children[0], box = first.children[0].children[0];
  els.taskList.fire('change', box);
  assert.equal(data().tasks.find(t => t.t === 'ICT MCQ').done, false);
  assert.equal(data().tasks.find(t => t.t === 'পদার্থবিজ্ঞান ১০টা অঙ্ক').done, true);
  assert.equal(els.taskSummary.textContent, '২টি কাজের মধ্যে ১টি শেষ');
  assert.equal(els.taskBar.style.width, '50%');
  const old = els.taskOldList.children[0];
  els.taskOldList.fire('click', old.children.find(b => b.dataset.act === 'move'));
  assert.equal(data().tasks.find(t => t.id === 'old01').d, '2026-12-03');
  assert.equal(els.taskOld.hidden, true);
  els.taskClearDone.fire('click');
  assert.deepEqual(data().tasks.filter(t => t.d === '2026-12-03').map(t => t.t), ['ICT MCQ', 'রসায়ন পড়া']);
  const del = els.taskList.children[0].children.find(b => b.dataset.act === 'delete');
  assert.equal(del.attrs['aria-label'], '“ICT MCQ” মুছে দাও');
  els.taskList.fire('click', del);
  assert.deepEqual(data().tasks.map(t => t.t), ['শেষ', 'রসায়ন পড়া']);
  c.advance(3 * 36e5);   // past midnight in Dhaka: a fresh list for the new day
  assert.match(els.taskSummary.textContent, /এখনো কোনো কাজ লেখা হয়নি/);
  assert.equal(els.taskOldCount.textContent, '১');
});

/* ---------- pages ---------- */
test('the study timer page, routine tasks and links are wired up and private text is masked from Clarity', () => {
  const page = read('study-timer.html');
  const order = ['assets/app.js', 'assets/chapters.js?v=1', 'assets/study-store.js?v=1', 'assets/study-timer.js?v=1', 'assets/progress-backup.js?v=2'].map(s => page.indexOf(`<script src="${s}`));
  assert.ok(order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1])), 'scripts load in order');
  for (const id of TIMER_IDS.concat(['backupCode', 'backupMake', 'backupRestore', 'backupStatus'])) assert.ok(page.includes(`id="${id}"`), id);
  assert.match(page, /<title>পড়ার ঘড়ি ও নোট \| চুনারুঘাট HSC 2027<\/title>/);
  assert.match(page, /<link rel="stylesheet" href="assets\/study-tools\.css\?v=1">/);
  assert.match(page, /<textarea class="st-field st-note-area" id="noteText" maxlength="3000" data-clarity-mask="True"/);
  assert.match(page, /id="noteList" data-clarity-mask="True"/);
  const routine = read('routine.html');
  assert.ok(routine.indexOf('id="today-tasks"') < routine.indexOf('id="study-planner"'));
  assert.match(routine, /<script src="assets\/study-store\.js\?v=1" defer><\/script>\n<script src="assets\/daily-tasks\.js\?v=1" defer><\/script>/);
  assert.match(routine, /id="taskInput" type="text" maxlength="200" data-clarity-mask="True"/);
  assert.match(routine, /id="taskList" data-clarity-mask="True"/);
  assert.match(read('index.html'), /<a class="dabi-teaser" data-motion="pulse" href="study-timer\.html">/);
  assert.match(read('tracker.html'), /href="study-timer\.html">⏱️ পড়ার ঘড়ি ও নোট →<\/a>/);
  for (const f of fs.readdirSync(site).filter(n => n.endsWith('.html') && n !== 'admin.html' && read(n).includes('<footer>')))
    assert.ok(read(f).includes('<a href="study-timer.html">⏱️ পড়ার ঘড়ি ও নোট</a>'), f);
  assert.match(read('privacy.html'), /পড়ার ঘড়ির হিসাব, অধ্যায়ের নোট, আজকের কাজ/);
  const manifest = JSON.parse(read('offline-manifest.json')).files.map(f => f.path);
  for (const f of ['study-timer.html', 'assets/chapters.js', 'assets/study-store.js', 'assets/study-timer.js', 'assets/daily-tasks.js', 'assets/study-tools.css']) assert.ok(manifest.includes(f), f);
  for (const f of ['assets/study-store.js', 'assets/study-timer.js', 'assets/daily-tasks.js']) {
    const js = read(f);
    assert.doesNotMatch(js, /innerHTML|eval\(|new Function|fetch\(|XMLHttpRequest/, f + ' only builds DOM nodes from text and never sends data');
  }
});
