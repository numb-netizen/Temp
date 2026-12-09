/*
 * StudyGrid offline data layer.
 * Based on the original Study-Grid Pro LocalStorage schema (same key and field names, so its
 * JSON backups still import), with validation of everything read from storage or a backup file.
 */
'use strict';

const DB_KEY = 'studygrid_db_v1';
const TIMER_KEY = 'studygrid_timer_v1';
const SCHEMA = 2;

const LIMITS = {
  exams: 50, subjects: 400, chapters: 4000, notes: 4000, dailyGoals: 5000, studySessions: 20000,
  name: 160, text: 4000, subTopics: 200, links: 10, image: 1500000
};

const DEFAULT_PREFS = {
  studentName: '',
  theme: 'dark',
  lang: 'bn',
  pomodoroFocus: 25,
  pomodoroShortBreak: 5,
  pomodoroLongBreak: 15,
  dailyReminderTime: '19:00',
  remindersEnabled: false
};

function blankDB() {
  return { schema: SCHEMA, exams: [], subjects: [], chapters: [], notes: [], dailyGoals: [], studySessions: [], preferences: { ...DEFAULT_PREFS } };
}

/* ---------- Small helpers ---------- */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const IMAGE_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/;
const PRIORITIES = ['High', 'Medium', 'Low'];
const REVISION = ['Not Started', 'Revised', 'Mastered'];
const COLORS = ['#3B82F6', '#8B5CF6', '#22D3EE', '#22C55E', '#F59E0B', '#EC4899', '#EF4444', '#14B8A6', '#6366F1'];

function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function str(value, max = LIMITS.name) {
  return typeof value === 'string' ? value.replace(/\u0000/g, '').slice(0, max) : '';
}

function int(value, min, max, fallback) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function oneOf(value, list, fallback) {
  return list.includes(value) ? value : fallback;
}

/** Local calendar day (the phone's time zone), never toISOString(): that is UTC and shifts days at 6 am in Bangladesh. */
function dayKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function todayISO() { return dayKey(new Date()); }
function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n, 12));
}
/** Value for <input type="datetime-local"> in local time. */
function localDateTimeValue(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${dayKey(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function validISO(value, fallback) {
  const d = new Date(typeof value === 'string' || typeof value === 'number' ? value : NaN);
  return Number.isNaN(d.getTime()) ? fallback : d.toISOString();
}
function safeLink(value) {
  try {
    const u = new URL(String(value).trim());
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname ? u.href.slice(0, 500) : '';
  } catch (e) { return ''; }
}

/* ---------- Validation of stored or imported data ---------- */
function list(value, max) {
  return Array.isArray(value) ? value.filter(x => x && typeof x === 'object' && !Array.isArray(x)).slice(0, max) : [];
}
function uniqueById(items) {
  const seen = new Set();
  return items.filter(x => ID_RE.test(x.id) && !seen.has(x.id) && seen.add(x.id));
}

/**
 * Returns a clean database: unknown fields dropped, ids restricted to [A-Za-z0-9_-] (they go into
 * data attributes), colours to #RRGGBB, images to base64 data URLs, links to http(s), and every
 * reference checked. Anything that does not fit is removed rather than trusted.
 */
function sanitizeDB(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = blankDB();
  const p = src.preferences && typeof src.preferences === 'object' ? src.preferences : {};
  out.preferences = {
    studentName: str(p.studentName, 60) === 'Student' ? '' : str(p.studentName, 60),
    theme: oneOf(p.theme, ['dark', 'light'], 'dark'),
    lang: oneOf(p.lang, ['bn', 'en'], 'bn'),
    pomodoroFocus: int(p.pomodoroFocus, 1, 180, 25),
    pomodoroShortBreak: int(p.pomodoroShortBreak, 1, 60, 5),
    pomodoroLongBreak: int(p.pomodoroLongBreak, 1, 90, 15),
    dailyReminderTime: TIME_RE.test(p.dailyReminderTime) ? p.dailyReminderTime : '19:00',
    remindersEnabled: p.remindersEnabled === true
  };

  const now = new Date().toISOString();
  out.exams = uniqueById(list(src.exams, LIMITS.exams).map(e => ({
    id: str(e.id, 64),
    name: str(e.name) || 'Exam',
    date: validISO(e.date, now),
    description: str(e.description, LIMITS.text),
    priority: oneOf(e.priority, PRIORITIES, 'Medium'),
    createdAt: validISO(e.createdAt, now),
    ...(e.hscKey === 'hsc2027' ? { hscKey: 'hsc2027' } : {})
  })));
  const examIds = new Set(out.exams.map(e => e.id));

  out.subjects = uniqueById(list(src.subjects, LIMITS.subjects).map(s => ({
    id: str(s.id, 64),
    examId: str(s.examId, 64),
    name: str(s.name) || 'Subject',
    color: COLOR_RE.test(s.color) ? s.color : COLORS[0],
    lastAccessed: validISO(s.lastAccessed, ''),
    ...(typeof s.hscKey === 'string' && /^[a-z0-9-]{1,20}$/.test(s.hscKey) ? { hscKey: s.hscKey } : {})
  }))).filter(s => examIds.has(s.examId));
  const subjectIds = new Set(out.subjects.map(s => s.id));

  out.chapters = uniqueById(list(src.chapters, LIMITS.chapters).map(c => ({
    id: str(c.id, 64),
    subjectId: str(c.subjectId, 64),
    title: str(c.title, 300) || 'Chapter',
    description: str(c.description, LIMITS.text),
    completed: c.completed === true,
    priority: oneOf(c.priority, PRIORITIES, 'Medium'),
    estimatedMinutes: int(c.estimatedMinutes, 0, 100000, 60),
    actualMinutes: int(c.actualMinutes, 0, 1000000, 0),
    revisionStatus: oneOf(c.revisionStatus, REVISION, 'Not Started'),
    subTopics: uniqueById(list(c.subTopics, LIMITS.subTopics).map(st => ({ id: str(st.id, 64), title: str(st.title, 300) || '—', done: st.done === true }))),
    ...(typeof c.hscKey === 'string' && /^[a-z0-9:-]{1,40}$/.test(c.hscKey) ? { hscKey: c.hscKey } : {})
  }))).filter(c => subjectIds.has(c.subjectId));
  const chapterIds = new Set(out.chapters.map(c => c.id));

  const noteChapters = new Set();
  out.notes = uniqueById(list(src.notes, LIMITS.notes).map(n => ({
    id: str(n.id, 64),
    chapterId: str(n.chapterId, 64),
    content: str(n.content, LIMITS.text * 3),
    highlights: str(n.highlights, LIMITS.text),
    revisionSummary: str(n.revisionSummary, LIMITS.text),
    links: (Array.isArray(n.links) ? n.links : []).map(safeLink).filter(Boolean).slice(0, LIMITS.links),
    imageData: typeof n.imageData === 'string' && n.imageData.length <= LIMITS.image && IMAGE_RE.test(n.imageData) ? n.imageData : '',
    updatedAt: validISO(n.updatedAt, now)
  }))).filter(n => chapterIds.has(n.chapterId) && !noteChapters.has(n.chapterId) && noteChapters.add(n.chapterId));

  out.dailyGoals = uniqueById(list(src.dailyGoals, LIMITS.dailyGoals).map(g => {
    const repeat = g.repeatDaily === true;
    const date = DAY_RE.test(g.date) ? g.date : todayISO();
    const goal = {
      id: str(g.id, 64),
      title: str(g.title, 300) || '—',
      examId: examIds.has(g.examId) ? g.examId : null,
      subjectId: subjectIds.has(g.subjectId) ? g.subjectId : null,
      chapterId: chapterIds.has(g.chapterId) ? g.chapterId : null,
      date,
      targetMinutes: int(g.targetMinutes, 1, 1440, 30),
      repeatDaily: repeat,
      completed: false
    };
    if (repeat) {
      // A repeating goal is ticked per day. Old backups had one flag for every day; keep it for its start day only.
      const days = Array.isArray(g.doneDates) ? g.doneDates.filter(d => DAY_RE.test(d)) : (g.completed === true ? [date] : []);
      goal.doneDates = [...new Set(days)].sort().slice(-400);
    } else {
      goal.completed = g.completed === true;
    }
    return goal;
  }));

  out.studySessions = uniqueById(list(src.studySessions, LIMITS.studySessions).map(s => ({
    id: str(s.id, 64),
    date: DAY_RE.test(s.date) ? s.date : todayISO(),
    minutes: int(s.minutes, 0, 1440, 0),
    subjectName: str(s.subjectName, 300),
    subjectId: subjectIds.has(s.subjectId) ? s.subjectId : null,
    chapterId: chapterIds.has(s.chapterId) ? s.chapterId : null,
    type: oneOf(s.type, ['Pomodoro', 'Manual'], 'Pomodoro')
  }))).filter(s => s.minutes > 0);
  return out;
}

function loadDB() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    return raw ? sanitizeDB(JSON.parse(raw)) : blankDB();
  } catch (e) {
    return blankDB();
  }
}

/** Saves; returns false when storage is full so the caller can tell the student. */
function storeDB(data) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(data));
    return true;
  } catch (e) {
    return false;
  }
}

/** Accepts a StudyGrid backup ({app, data} or the bare database). Throws if it is not one. */
function parseBackup(text) {
  const parsed = JSON.parse(text);
  const data = parsed && typeof parsed === 'object' && parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  if (!data || !Array.isArray(data.exams) || !Array.isArray(data.subjects) || !Array.isArray(data.chapters)) {
    throw new Error('not a StudyGrid backup');
  }
  return sanitizeDB(data);
}

/* ---------- Goals ---------- */
function goalAppliesTo(goal, day) {
  return goal.repeatDaily ? goal.date <= day : goal.date === day;
}
function goalDone(goal, day) {
  return goal.repeatDaily ? (goal.doneDates || []).includes(day) : goal.completed;
}
function setGoalDone(goal, day, done) {
  if (!goal.repeatDaily) { goal.completed = done; return; }
  const days = new Set(goal.doneDates || []);
  if (done) days.add(day); else days.delete(day);
  goal.doneDates = [...days].sort().slice(-400);
}

/* ---------- Statistics ---------- */
function minutesOn(data, day) {
  return data.studySessions.filter(s => s.date === day).reduce((a, s) => a + s.minutes, 0);
}
function studyStreak(data, today = todayISO()) {
  const active = new Set(data.studySessions.filter(s => s.minutes > 0).map(s => s.date));
  let day = active.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (active.has(day)) { streak++; day = addDays(day, -1); }
  return streak;
}
function lastDays(data, count = 7, today = todayISO()) {
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const day = addDays(today, -i);
    out.push({ day, minutes: minutesOn(data, day) });
  }
  return out;
}

/* ---------- HSC 2027 one-tap setup (chapters from the website's tracker) ---------- */
/**
 * Adds the HSC exam and the chosen subjects with their book chapters. Running it again only adds
 * what is missing, so ticks, notes and time already recorded are never touched.
 * Returns {exam, subjects, chapters} counts of what was added.
 */
function setupHSC(data, hsc, subjectIds, lang, examDateISO) {
  const added = { exam: 0, subjects: 0, chapters: 0 };
  let exam = data.exams.find(e => e.hscKey === hsc.exam.key);
  if (!exam) {
    exam = {
      id: uid('exam'), name: lang === 'en' ? hsc.exam.en : hsc.exam.bn,
      date: validISO(examDateISO, new Date(hsc.exam.date).toISOString()), description: '', priority: 'High',
      createdAt: new Date().toISOString(), hscKey: hsc.exam.key
    };
    data.exams.unshift(exam);
    added.exam = 1;
  } else if (examDateISO) {
    exam.date = validISO(examDateISO, exam.date);
  }
  for (const id of subjectIds) {
    const def = hsc.subjects.find(s => s.id === id);
    if (!def) continue;
    let subject = data.subjects.find(s => s.examId === exam.id && s.hscKey === id);
    if (!subject) {
      subject = { id: uid('sub'), examId: exam.id, name: lang === 'en' ? def.en : def.bn, color: def.color, lastAccessed: '', hscKey: id };
      data.subjects.push(subject);
      added.subjects++;
    }
    const have = new Set(data.chapters.filter(c => c.subjectId === subject.id && c.hscKey).map(c => c.hscKey));
    for (const ch of def.chapters) {
      if (have.has(ch.k)) continue;
      data.chapters.push({
        id: uid('ch'), subjectId: subject.id, title: ch.t, description: '', completed: false,
        priority: 'Medium', estimatedMinutes: 90, actualMinutes: 0, revisionStatus: 'Not Started',
        subTopics: (ch.sub || []).map(st => ({ id: uid('st'), title: st.t, done: false })),
        hscKey: ch.k
      });
      added.chapters++;
    }
  }
  return added;
}

/* ---------- Pomodoro timer state (survives closing the app) ---------- */
function loadTimer() {
  try {
    const t = JSON.parse(localStorage.getItem(TIMER_KEY) || 'null');
    if (!t || typeof t !== 'object') return null;
    return {
      mode: oneOf(t.mode, ['focus', 'short', 'long'], 'focus'),
      running: t.running === true && Number.isFinite(t.endsAt),
      endsAt: Number.isFinite(t.endsAt) ? t.endsAt : null,
      remaining: int(t.remaining, 0, 180 * 60, 25 * 60),
      planned: int(t.planned, 60, 180 * 60, 25 * 60),
      cycle: int(t.cycle, 0, 100000, 0),
      chapterId: ID_RE.test(t.chapterId) ? t.chapterId : ''
    };
  } catch (e) { return null; }
}
function storeTimer(t) {
  try { localStorage.setItem(TIMER_KEY, JSON.stringify(t)); } catch (e) { /* timer still works in memory */ }
}

if (typeof module !== 'undefined') {
  module.exports = { DB_KEY, TIMER_KEY, LIMITS, COLORS, blankDB, sanitizeDB, parseBackup, loadDB, storeDB, dayKey, todayISO, addDays, localDateTimeValue, safeLink, uid, goalAppliesTo, goalDone, setGoalDone, minutesOn, studyStreak, lastDays, setupHSC, loadTimer, storeTimer };
}
