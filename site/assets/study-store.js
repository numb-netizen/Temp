/* Study timer log, chapter notes and today's tasks. Kept only on this device (localStorage), included in
   the tracker backup code. The key deliberately does not start with "hsc2027:", so the tracker's reset
   button clears ticks only and never deletes notes or study time. */
(function (root) {
  'use strict';
  var KEY = 'hsc2027-study';
  var CHAPTER = /^[a-z0-9-]{1,40}:[0-9a-z-]{1,40}$/i, DAY = /^\d{4}-\d{2}-\d{2}$/, ID = /^[a-z0-9]{4,24}$/;
  var LIMITS = {sessions: 5000, notes: 500, noteText: 3000, tasks: 1000, taskText: 200};

  // Calendar day in Bangladesh (UTC+6), so a session at 1am counts for that night, not the day before.
  function bdDate(t) { return new Date((t == null ? Date.now() : t) + 6 * 36e5).toISOString().slice(0, 10); }
  function uid() { return (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).slice(0, 24); }
  function blank() { return {v: 1, sessions: [], notes: {}, tasks: [], prefs: {focus: 25, short: 5, long: 15}}; }
  function int(x, lo, hi, fallback) { x = Number(x); return Number.isInteger(x) && x >= lo && x <= hi ? x : fallback; }
  function text(x, max) { return typeof x === 'string' ? x.replace(/\r\n?/g, '\n').slice(0, max) : ''; }

  // Accepts only the expected shape; anything else is dropped. Used for stored data and restored codes.
  function clean(x) {
    var out = blank();
    if (!x || typeof x !== 'object' || Array.isArray(x)) return out;
    (Array.isArray(x.sessions) ? x.sessions : []).slice(-LIMITS.sessions).forEach(function (s) {
      if (!s || !ID.test(s.id) || !DAY.test(s.d)) return;
      var m = int(s.m, 1, 600, 0);
      if (!m) return;
      out.sessions.push({id: s.id, d: s.d, m: m, c: typeof s.c === 'string' && CHAPTER.test(s.c) ? s.c : ''});
    });
    var notes = x.notes && typeof x.notes === 'object' && !Array.isArray(x.notes) ? x.notes : {};
    Object.keys(notes).slice(0, LIMITS.notes).forEach(function (k) {
      var n = notes[k], t = n && text(n.t, LIMITS.noteText);
      if (!CHAPTER.test(k) || !t || !t.trim()) return;
      out.notes[k] = {t: t, u: int(n.u, 0, 9e15, 0)};
    });
    (Array.isArray(x.tasks) ? x.tasks : []).slice(-LIMITS.tasks).forEach(function (t) {
      var body = t && text(t.t, LIMITS.taskText).trim();
      if (!body || !ID.test(t.id) || !DAY.test(t.d)) return;
      out.tasks.push({id: t.id, d: t.d, t: body, done: t.done === true});
    });
    var p = x.prefs || {};
    out.prefs = {focus: int(p.focus, 5, 120, 25), short: int(p.short, 1, 30, 5), long: int(p.long, 5, 60, 15)};
    return out;
  }

  function isEmpty(d) { return !d.sessions.length && !Object.keys(d.notes).length && !d.tasks.length; }

  // Restoring a backup on a device that already has data keeps both: sessions and tasks by id, and the
  // newer version of each note.
  function merge(a, b) {
    a = clean(a); b = clean(b);
    var out = clean(a), seen = {};
    out.sessions.forEach(function (s) { seen[s.id] = true; });
    b.sessions.forEach(function (s) { if (!seen[s.id]) out.sessions.push(s); });
    out.sessions.sort(function (x, y) { return x.d < y.d ? -1 : x.d > y.d ? 1 : 0; });
    Object.keys(b.notes).forEach(function (k) { if (!out.notes[k] || b.notes[k].u > out.notes[k].u) out.notes[k] = b.notes[k]; });
    var tasks = {};
    out.tasks.forEach(function (t) { tasks[t.id] = t; });
    b.tasks.forEach(function (t) { if (tasks[t.id]) tasks[t.id].done = tasks[t.id].done || t.done; else out.tasks.push(t); });
    out.prefs = b.prefs;   // restoring is a deliberate choice, so the code's timer lengths apply
    return clean(out);
  }

  function load() {
    try { return clean(JSON.parse(root.localStorage.getItem(KEY) || 'null')); }
    catch (_) { return blank(); }
  }
  function save(d) {
    try { root.localStorage.setItem(KEY, JSON.stringify(clean(d))); return true; }
    catch (_) { return false; }
  }

  var digits = '০১২৩৪৫৬৭৮৯';
  function bn(n) { return String(n).replace(/[0-9]/g, function (c) { return digits[c]; }); }

  root.HSCStudy = {KEY: KEY, CHAPTER: CHAPTER, LIMITS: LIMITS, bdDate: bdDate, uid: uid, blank: blank, clean: clean,
    isEmpty: isEmpty, merge: merge, load: load, save: save, bn: bn};
})(typeof window !== 'undefined' ? window : this);
