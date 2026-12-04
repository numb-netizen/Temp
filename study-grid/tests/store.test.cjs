'use strict';
// Unit tests for the data layer and translations (node --test study-grid/tests/*.test.cjs).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

global.localStorage = { _d: {}, getItem(k) { return k in this._d ? this._d[k] : null; }, setItem(k, v) { this._d[k] = String(v); }, removeItem(k) { delete this._d[k]; } };
const store = require('../web/store.js');
const { BN } = require('../web/i18n.js');
global.window = {};
require('../web/hsc-data.js');
const HSC = global.window.SG_HSC;

test('local day keys never use UTC', () => {
  const lateNight = new Date(2026, 11, 3, 23, 30); // 3 Dec 23:30 local
  assert.equal(store.dayKey(lateNight), '2026-12-03');
  assert.equal(store.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(store.addDays('2027-03-01', -1), '2027-02-28');
});

test('sanitizeDB drops unsafe values and broken references', () => {
  const db = store.sanitizeDB({
    exams: [{ id: 'e1', name: 'X', date: 'nope', priority: 'Urgent' }, { id: 'e1', name: 'dup' }],
    subjects: [{ id: 's1', examId: 'e1', name: 'P', color: 'url(x)' }, { id: 's2', examId: 'missing', name: 'Q' }, { id: '"><img>', examId: 'e1' }],
    chapters: [{ id: 'c1', subjectId: 's1', title: 'T', estimatedMinutes: -5, revisionStatus: 'Hmm', subTopics: [{ id: 't1', title: 'a', done: 1 }] }, { id: 'c2', subjectId: 's2' }],
    notes: [{ id: 'n1', chapterId: 'c1', links: ['javascript:x', 'http://ok.example/'], imageData: 'data:image/svg+xml;base64,AAAA' }, { id: 'n2', chapterId: 'c1' }],
    dailyGoals: [{ id: 'g1', title: 'g', date: '2026-12-01', repeatDaily: true, completed: true, subjectId: 'zzz' }],
    studySessions: [{ id: 'x1', date: '2026-12-01', minutes: 0 }, { id: 'x2', date: 'bad', minutes: 99999 }],
    preferences: { theme: 'pink', lang: 'fr', pomodoroFocus: 9999, dailyReminderTime: '25:00', remindersEnabled: 'yes' }
  });
  assert.equal(db.exams.length, 1);
  assert.equal(db.exams[0].priority, 'Medium');
  assert.ok(!Number.isNaN(new Date(db.exams[0].date).getTime()));
  assert.deepEqual(db.subjects.map(s => s.id), ['s1']);
  assert.equal(db.subjects[0].color, '#3B82F6');
  assert.deepEqual(db.chapters.map(c => c.id), ['c1']);
  assert.equal(db.chapters[0].estimatedMinutes, 0);
  assert.equal(db.chapters[0].revisionStatus, 'Not Started');
  assert.equal(db.chapters[0].subTopics[0].done, false);
  assert.equal(db.notes.length, 1, 'one note per chapter');
  assert.deepEqual(db.notes[0].links, ['http://ok.example/']);
  assert.equal(db.notes[0].imageData, '', 'SVG data URLs are not allowed');
  assert.equal(db.dailyGoals[0].subjectId, null);
  assert.deepEqual(db.dailyGoals[0].doneDates, ['2026-12-01']);
  assert.equal(db.studySessions.length, 1);
  assert.equal(db.studySessions[0].minutes, 1440);
  assert.deepEqual(db.preferences, { studentName: '', theme: 'dark', lang: 'bn', pomodoroFocus: 180, pomodoroShortBreak: 5, pomodoroLongBreak: 15, dailyReminderTime: '19:00', remindersEnabled: false });
});

test('parseBackup accepts wrapped and bare backups, refuses other JSON', () => {
  const bare = { exams: [], subjects: [], chapters: [] };
  assert.deepEqual(store.parseBackup(JSON.stringify(bare)).exams, []);
  assert.deepEqual(store.parseBackup(JSON.stringify({ app: 'StudyGrid', data: bare })).subjects, []);
  assert.throws(() => store.parseBackup('{"a":1}'));
  assert.throws(() => store.parseBackup('not json'));
});

test('repeating goals are done per day', () => {
  const g = { repeatDaily: true, date: '2026-12-01', doneDates: [] };
  assert.equal(store.goalAppliesTo(g, '2026-11-30'), false);
  assert.equal(store.goalAppliesTo(g, '2026-12-05'), true);
  store.setGoalDone(g, '2026-12-05', true);
  assert.equal(store.goalDone(g, '2026-12-05'), true);
  assert.equal(store.goalDone(g, '2026-12-06'), false);
  const once = { repeatDaily: false, date: '2026-12-01', completed: false };
  assert.equal(store.goalAppliesTo(once, '2026-12-02'), false);
});

test('streak counts consecutive local days ending today or yesterday', () => {
  const db = store.blankDB();
  for (const date of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-11-28']) db.studySessions.push({ id: 's' + date, date, minutes: 20 });
  assert.equal(store.studyStreak(db, '2026-12-03'), 3);
  assert.equal(store.studyStreak(db, '2026-12-04'), 3);
  assert.equal(store.studyStreak(db, '2026-12-05'), 0);
  assert.deepEqual(store.lastDays(db, 3, '2026-12-03').map(d => d.minutes), [20, 20, 20]);
});

test('HSC data matches the tracker and setup never duplicates', () => {
  const ids = HSC.subjects.map(s => s.id);
  assert.equal(ids.length, 17);
  for (const g of Object.values(HSC.groups)) for (const id of g) assert.ok(ids.includes(id), id);
  assert.equal(HSC.subjects.find(s => s.id === 'physics').chapters.length, 21);
  assert.equal(HSC.subjects.find(s => s.id === 'english-2').chapters.length, 6);
  assert.equal(HSC.exam.date, '2027-06-06T10:00:00+06:00');
  const keys = HSC.subjects.flatMap(s => s.chapters.map(c => c.k));
  assert.equal(new Set(keys).size, keys.length, 'chapter keys unique');
  const db = store.blankDB();
  const first = store.setupHSC(db, HSC, ['bangla', 'physics'], 'bn');
  assert.deepEqual(first, { exam: 1, subjects: 2, chapters: 26 + 21 });
  db.chapters[0].completed = true;
  const again = store.setupHSC(db, HSC, ['bangla', 'physics', 'ict'], 'en');
  assert.deepEqual(again, { exam: 0, subjects: 1, chapters: 6 });
  assert.equal(db.chapters[0].completed, true);
  assert.equal(db.exams[0].name, 'এইচএসসি পরীক্ষা ২০২৭');
  assert.deepEqual(store.sanitizeDB(JSON.parse(JSON.stringify(db))), db, 'setup output survives validation unchanged');
});

test('every UI string has a Bangla translation and keeps its placeholders', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
  const keys = new Set();
  for (const m of src.matchAll(/\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) keys.add(m[2].replace(/\\(['"])/g, '$1'));
  for (const m of src.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)) keys.add(m[1]);
  ['High', 'Medium', 'Low', 'Not Started', 'Revised', 'Mastered', 'Pomodoro', 'Manual', 'All', 'Pending', 'Completed'].forEach(k => keys.add(k));
  const missing = [...keys].filter(k => !(k in BN));
  assert.deepEqual(missing, []);
  for (const [en, bn] of Object.entries(BN)) {
    const ph = s => (s.match(/\{\w+\}/g) || []).sort().join();
    assert.equal(ph(bn), ph(en), 'placeholders differ for: ' + en);
  }
});

test('web app makes no network references', () => {
  const dir = path.join(__dirname, '..', 'web');
  for (const f of ['index.html', 'app.js', 'store.js', 'app.css', 'fonts.css', 'tailwind.css']) {
    const s = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/cdn\.|googleapis|gstatic|unpkg|jsdelivr|@import\s+url\(\s*['"]?https?:/i.test(s), f + ' references a CDN');
    assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/.test(s), f + ' uses a network API');
    assert.ok(!/\son[a-z]+\s*=\s*["']/.test(f.endsWith('.js') ? '' : s), f + ' has inline handlers');
  }
  for (const m of fs.readFileSync(path.join(dir, 'fonts.css'), 'utf8').matchAll(/url\(([^)]+)\)/g)) {
    assert.ok(fs.existsSync(path.join(dir, m[1])), 'missing font ' + m[1]);
  }
});
