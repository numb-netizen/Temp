/* Study timer (25 min reading, 5 min break, a long break after every 4 rounds), the last 7 days of
   study time and chapter notes. Chapters come from the tracker (assets/chapters.js); everything is
   stored on this device by assets/study-store.js. */
(function () {
  'use strict';
  var S = window.HSCStudy, groups = window.HSC_CHAPTERS || [];
  var $ = function (id) { return document.getElementById(id); };
  if (!S || !$('study-timer')) return;
  var bn = S.bn, TKEY = 'hsc2027-timer', TICK = 'hsc2027:';
  var MODES = {focus: 'পড়া', short: 'ছোট বিরতি', long: 'বড় বিরতি'};
  var WEEKDAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
  var WEEKDAYS_FULL = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
  var baseTitle = document.title;

  /* ---------- chapters ---------- */
  var chapters = {};
  groups.forEach(function (g) { g.c.forEach(function (c) { chapters[c[0]] = {name: c[1], group: g.n}; }); });
  function chapterLabel(key) { var c = chapters[key]; return c ? c.group + ' — ' + c.name : 'তালিকা থেকে সরানো অধ্যায়'; }
  function ticked(key) { try { return localStorage.getItem(TICK + key) === '1'; } catch (_) { return false; } }
  function fillChapters(select, emptyText) {
    var keep = select.value;
    select.textContent = '';
    var none = document.createElement('option');
    none.value = ''; none.textContent = emptyText;
    select.appendChild(none);
    groups.forEach(function (g) {
      var group = document.createElement('optgroup');
      group.label = g.n;
      g.c.forEach(function (c) {
        var o = document.createElement('option');
        o.value = c[0]; o.textContent = (ticked(c[0]) ? '✓ ' : '') + c[1];
        group.appendChild(o);
      });
      select.appendChild(group);
    });
    select.value = keep;
  }

  /* ---------- formatting ---------- */
  function clock(sec) { var m = Math.floor(sec / 60), s = sec % 60; return bn((m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s); }
  function minutes(m) {
    if (m < 60) return bn(m) + ' মিনিট';
    return bn(Math.floor(m / 60)) + ' ঘণ্টা' + (m % 60 ? ' ' + bn(m % 60) + ' মিনিট' : '');
  }
  function dayName(t) { return new Date(t + 6 * 36e5).getUTCDay(); }
  function dateText(ms) {
    try { return new Date(ms).toLocaleDateString('bn-BD', {day: 'numeric', month: 'long', timeZone: 'Asia/Dhaka'}); }
    catch (_) { return S.bdDate(ms); }
  }
  function say(id, text) { var el = $(id); if (el) el.textContent = text; }

  /* ---------- timer state (survives reloads; the end time is stored, not a countdown) ---------- */
  var prefs = S.load().prefs;
  function fresh(mode, count, chapter) {
    var planned = prefs[mode];
    return {mode: mode, planned: planned, left: planned * 60, endsAt: null, count: count || 0, chapter: chapter || ''};
  }
  function loadTimer() {
    try {
      var t = JSON.parse(localStorage.getItem(TKEY) || 'null');
      if (t && MODES[t.mode] && t.planned >= 1 && t.planned <= 120 && t.left >= 0 && t.left <= t.planned * 60) {
        return {mode: t.mode, planned: t.planned, left: Math.floor(t.left), endsAt: typeof t.endsAt === 'number' ? t.endsAt : null,
          count: Math.max(0, Math.floor(t.count) || 0), chapter: typeof t.chapter === 'string' && S.CHAPTER.test(t.chapter) ? t.chapter : ''};
      }
    } catch (_) {}
    return fresh('focus');
  }
  function saveTimer() { try { localStorage.setItem(TKEY, JSON.stringify(timer)); } catch (_) {} }
  var timer = loadTimer(), loop = null;
  function remaining() { return timer.endsAt ? Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000)) : timer.left; }
  function running() { return timer.endsAt !== null; }

  /* ---------- sound, vibration, notification ---------- */
  var audio = null;
  function unlockSound() {
    try {
      var A = window.AudioContext || window.webkitAudioContext;
      if (!audio && A) audio = new A();
      if (audio && audio.state === 'suspended') audio.resume();
    } catch (_) {}
  }
  function chime() {
    if (!audio) return;
    try {
      [660, 880, 990].forEach(function (hz, i) {
        var o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * 0.35;
        o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
        o.connect(g); g.connect(audio.destination); o.start(at); o.stop(at + 0.32);
      });
    } catch (_) {}
  }
  function alertDone(text) {
    chime();
    try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (_) {}
    try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('পড়ার ঘড়ি', {body: text}); } catch (_) {}
  }

  /* ---------- logging ---------- */
  function logSession(m, chapter, at) {
    var data = S.load();
    data.sessions.push({id: S.uid(), d: S.bdDate(at), m: m, c: chapter || ''});
    S.save(data);
    renderStats();
  }
  function offerTick(chapter) {
    var btn = $('timerTick');
    if (!btn) return;
    btn.hidden = !chapter || ticked(chapter) || !chapters[chapter];
    if (!btn.hidden) { btn.dataset.key = chapter; btn.textContent = '✓ “' + chapters[chapter].name + '” শেষ — ট্র্যাকারে টিক দাও'; }
  }

  /* ---------- timer actions ---------- */
  function setMode(mode, keepMessage) {
    timer = fresh(mode, timer.count, timer.chapter);
    saveTimer(); render();
    if (!keepMessage) { say('timerMessage', MODES[mode] + ' ' + bn(timer.planned) + ' মিনিটের জন্য প্রস্তুত।'); offerTick(''); }
  }
  function finish(late) {
    var mode = timer.mode, chapter = timer.chapter, planned = timer.planned, at = timer.endsAt || Date.now(), text;
    stopLoop();
    if (mode === 'focus') {
      timer.count++;
      logSession(planned, chapter, at);
      text = minutes(planned) + ' পড়া যোগ হলো' + (chapter ? ' · ' + chapterLabel(chapter) : '') + '। এবার ' + (timer.count % 4 === 0 ? 'বড়' : 'ছোট') + ' বিরতি নাও।';
      setMode(timer.count % 4 === 0 ? 'long' : 'short', true);
      offerTick(chapter);
    } else {
      text = 'বিরতি শেষ। আবার পড়া শুরু করো।';
      setMode('focus', true);
      offerTick('');
    }
    say('timerMessage', late ? 'ঘড়ি বন্ধ থাকা অবস্থায় সময় শেষ হয়েছে। ' + text : text);
    if (!late) alertDone(text);
  }
  function tick() { if (running() && remaining() <= 0) finish(false); else renderClock(); }
  function startLoop() { if (!loop) loop = setInterval(tick, 500); }
  function stopLoop() { if (loop) { clearInterval(loop); loop = null; } }
  function toggle() {
    unlockSound();
    if (running()) { timer.left = remaining(); timer.endsAt = null; stopLoop(); say('timerMessage', 'থামানো আছে। আবার চালু করলে বাকি সময় থেকে চলবে।'); }
    else { timer.endsAt = Date.now() + timer.left * 1000; startLoop(); say('timerMessage', MODES[timer.mode] + ' চলছে' + (timer.mode === 'focus' && timer.chapter ? ' · ' + chapterLabel(timer.chapter) : '') + '।'); offerTick(''); }
    saveTimer(); render();
  }
  function skip() {
    if (timer.mode === 'focus') {
      var done = Math.floor((timer.planned * 60 - remaining()) / 60), chapter = timer.chapter;
      if (done >= 1) logSession(done, chapter);
      setMode('short', true);
      say('timerMessage', done >= 1 ? 'আগেভাগে শেষ: ' + minutes(done) + ' পড়া যোগ হলো। এবার ছোট বিরতি।' : 'এক মিনিটের কম পড়া হয়েছে, তাই যোগ হয়নি। এবার ছোট বিরতি।');
      offerTick(done >= 1 ? chapter : '');
    } else {
      setMode('focus', true);
      say('timerMessage', 'বিরতি বাদ দেওয়া হলো। পড়া শুরু করো।');
      offerTick('');
    }
  }

  /* ---------- rendering ---------- */
  function renderClock() {
    var left = remaining();
    say('timerDisplay', clock(left));
    var bar = $('timerBar');
    if (bar) bar.style.width = (100 - left / (timer.planned * 60) * 100).toFixed(1) + '%';
    document.title = running() ? clock(left) + ' · ' + MODES[timer.mode] + ' | ' + baseTitle : baseTitle;
  }
  function render() {
    var root = $('study-timer');
    root.dataset.mode = timer.mode;
    root.dataset.running = String(running());
    Array.prototype.forEach.call(document.querySelectorAll('[data-timer-mode]'), function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.timerMode === timer.mode));
    });
    var start = $('timerStart');
    start.textContent = running() ? '⏸ থামাও' : timer.left < timer.planned * 60 ? '▶ আবার চালু করো' : '▶ শুরু করো';
    say('timerLabel', MODES[timer.mode] + ' · ' + bn(timer.planned) + ' মিনিট' + (timer.mode === 'focus' ? ' · আজকের ' + bn(todaySessions() + 1) + ' নম্বর সেশন' : ''));
    $('timerChapter').value = timer.chapter;
    renderClock();
  }
  function todaySessions() { var today = S.bdDate(); return S.load().sessions.filter(function (s) { return s.d === today; }).length; }

  function renderStats() {
    var data = S.load(), byDay = {}, byChapter = {};
    data.sessions.forEach(function (s) {
      byDay[s.d] = (byDay[s.d] || 0) + s.m;
      if (s.c) byChapter[s.c] = (byChapter[s.c] || 0) + s.m;
    });
    var now = Date.now(), days = [];
    for (var i = 6; i >= 0; i--) { var t = now - i * 864e5, key = S.bdDate(t); days.push({key: key, day: dayName(t), m: byDay[key] || 0}); }
    var week = days.reduce(function (a, d) { return a + d.m; }, 0), max = Math.max(30, Math.max.apply(null, days.map(function (d) { return d.m; })));
    var streak = 0, cursor = now;
    if (!byDay[S.bdDate(cursor)]) cursor -= 864e5;
    while (byDay[S.bdDate(cursor)]) { streak++; cursor -= 864e5; }
    say('statToday', minutes(days[6].m));
    say('statWeek', minutes(week));
    say('statAvg', minutes(Math.round(week / 7)));
    say('statStreak', bn(streak) + ' দিন');

    var chart = $('weekChart');
    chart.textContent = '';
    days.forEach(function (d, idx) {
      var li = document.createElement('li'), bar = document.createElement('span'), fill = document.createElement('i'), value = document.createElement('b'), label = document.createElement('small');
      li.setAttribute('aria-label', WEEKDAYS_FULL[d.day] + (idx === 6 ? ' (আজ)' : '') + ': ' + minutes(d.m));
      if (idx === 6) li.className = 'is-today';
      bar.className = 'wc-bar'; bar.setAttribute('aria-hidden', 'true');
      fill.style.height = (d.m / max * 100).toFixed(1) + '%';
      value.textContent = bn(d.m); value.setAttribute('aria-hidden', 'true');
      label.textContent = idx === 6 ? 'আজ' : WEEKDAYS[d.day]; label.setAttribute('aria-hidden', 'true');
      bar.appendChild(fill); li.appendChild(value); li.appendChild(bar); li.appendChild(label); chart.appendChild(li);
    });

    var list = $('chapterTime'), top = Object.keys(byChapter).sort(function (a, b) { return byChapter[b] - byChapter[a]; }).slice(0, 8);
    list.textContent = '';
    top.forEach(function (key) {
      var li = document.createElement('li'), name = document.createElement('span'), time = document.createElement('b');
      name.textContent = chapterLabel(key); time.textContent = minutes(byChapter[key]);
      li.appendChild(name); li.appendChild(time); list.appendChild(li);
    });
    $('chapterTimeEmpty').hidden = top.length > 0;
    $('historyClear').hidden = !data.sessions.length;
  }

  /* ---------- notes ---------- */
  var noteSelect = $('noteChapter'), noteText = $('noteText'), noteTimer = null;
  function noteFor(key) { var n = S.load().notes[key]; return n || null; }
  function showNote() {
    var key = noteSelect.value, n = key ? noteFor(key) : null;
    noteText.disabled = !key;
    noteText.value = n ? n.t : '';
    $('noteDelete').hidden = !n;
    say('noteStatus', !key ? 'আগে অধ্যায় বাছাই করো।' : n ? 'শেষ বদল: ' + dateText(n.u) : 'এই অধ্যায়ে এখনো নোট নেই। লিখলেই নিজে থেকে সেভ হবে।');
    countNote();
  }
  function countNote() { say('noteCount', bn(noteText.value.length) + '/' + bn(S.LIMITS.noteText)); }
  function saveNote(quiet) {
    var key = noteSelect.value;
    if (!key) return;
    var data = S.load(), t = noteText.value.slice(0, S.LIMITS.noteText);
    if (t.trim()) data.notes[key] = {t: t, u: Date.now()};
    else delete data.notes[key];
    if (!S.save(data)) { say('noteStatus', 'ফোনের স্টোরেজে সেভ করা যাচ্ছে না।'); return; }
    $('noteDelete').hidden = !t.trim();
    say('noteStatus', t.trim() ? 'সেভ হয়েছে ✓' : (quiet ? 'এই অধ্যায়ে এখনো নোট নেই।' : 'নোট খালি, তাই মুছে ফেলা হলো।'));
    renderNotes();
  }
  function renderNotes() {
    var data = S.load(), q = ($('noteSearch').value || '').trim().toLowerCase();
    var keys = Object.keys(data.notes).sort(function (a, b) { return data.notes[b].u - data.notes[a].u; });
    var list = $('noteList');
    list.textContent = '';
    var shown = 0;
    keys.forEach(function (key) {
      var n = data.notes[key], label = chapterLabel(key);
      if (q && (label + ' ' + n.t).toLowerCase().indexOf(q) < 0) return;
      shown++;
      var li = document.createElement('li'), open = document.createElement('button'), when = document.createElement('small'), body = document.createElement('p');
      open.type = 'button'; open.className = 'note-open'; open.dataset.key = key; open.textContent = label;
      when.textContent = dateText(n.u);
      body.textContent = n.t.length > 220 ? n.t.slice(0, 220) + '…' : n.t;
      li.appendChild(open); li.appendChild(when); li.appendChild(body); list.appendChild(li);
    });
    say('noteSummary', keys.length ? bn(keys.length) + 'টি অধ্যায়ের নোট' + (q ? ' · খুঁজে পাওয়া গেছে ' + bn(shown) + 'টি' : '') : 'এখনো কোনো নোট নেই।');
  }

  /* ---------- wiring ---------- */
  fillChapters($('timerChapter'), 'অধ্যায় বাছাই ছাড়া');
  fillChapters(noteSelect, 'অধ্যায় বাছাই করো');
  Array.prototype.forEach.call(document.querySelectorAll('[data-timer-mode]'), function (b) {
    b.addEventListener('click', function () {
      if (running() && !confirm('ঘড়ি চলছে। বদলালে এই ধাপের সময় যোগ হবে না। বদলাবে?')) return;
      stopLoop(); setMode(b.dataset.timerMode);
    });
  });
  $('timerStart').addEventListener('click', toggle);
  $('timerReset').addEventListener('click', function () { stopLoop(); setMode(timer.mode); });
  $('timerSkip').addEventListener('click', function () { stopLoop(); skip(); });
  $('timerChapter').addEventListener('change', function () {
    timer.chapter = this.value; saveTimer();
    if (timer.chapter && !noteSelect.value) { noteSelect.value = timer.chapter; showNote(); }
  });
  $('timerTick').addEventListener('click', function () {
    var key = this.dataset.key;
    try { localStorage.setItem(TICK + key, '1'); } catch (_) { say('timerMessage', 'ফোনের স্টোরেজে টিক রাখা যাচ্ছে না।'); return; }
    this.hidden = true;
    fillChapters($('timerChapter'), 'অধ্যায় বাছাই ছাড়া'); fillChapters(noteSelect, 'অধ্যায় বাছাই করো');
    say('timerMessage', '“' + chapters[key].name + '” ট্র্যাকারে শেষ হিসেবে টিক দেওয়া হলো।');
  });

  var prefInputs = {focus: $('prefFocus'), short: $('prefShort'), long: $('prefLong')};
  Object.keys(prefInputs).forEach(function (k) { prefInputs[k].value = prefs[k]; });
  $('prefSave').addEventListener('click', function () {
    var data = S.load();
    data.prefs = {focus: +prefInputs.focus.value, short: +prefInputs.short.value, long: +prefInputs.long.value};
    data = S.clean(data);
    S.save(data); prefs = data.prefs;
    Object.keys(prefInputs).forEach(function (k) { prefInputs[k].value = prefs[k]; });
    if (!running() && timer.left === timer.planned * 60) setMode(timer.mode, true);
    say('prefStatus', 'সেভ হয়েছে: পড়া ' + bn(prefs.focus) + ', ছোট বিরতি ' + bn(prefs.short) + ', বড় বিরতি ' + bn(prefs.long) + ' মিনিট।');
  });
  var notify = $('notifyBtn');
  if ('Notification' in window && Notification.permission === 'default') {
    notify.hidden = false;
    notify.addEventListener('click', function () {
      try { Notification.requestPermission().then(function (p) { notify.hidden = true; say('prefStatus', p === 'granted' ? 'অন্য ট্যাবে থাকলেও সময় শেষ হলে নোটিফিকেশন আসবে।' : 'নোটিফিকেশন বন্ধ থাকল।'); }); } catch (_) { notify.hidden = true; }
    });
  }
  $('manualAdd').addEventListener('click', function () {
    var m = Number($('manualMinutes').value);
    if (!Number.isInteger(m) || m < 1 || m > 600) { say('manualStatus', '১ থেকে ৬০০-এর মধ্যে মিনিট লেখো।'); return; }
    logSession(m, $('timerChapter').value);
    $('manualMinutes').value = '';
    say('manualStatus', minutes(m) + ' যোগ হলো' + ($('timerChapter').value ? ' · ' + chapterLabel($('timerChapter').value) : '') + '।');
    render();
  });
  $('historyClear').addEventListener('click', function () {
    if (!confirm('পড়ার সময়ের সব হিসাব মুছে ফেলবে? নোট ও ট্র্যাকারের টিক থাকবে।')) return;
    var data = S.load(); data.sessions = []; S.save(data); renderStats(); render();
  });

  noteSelect.addEventListener('change', showNote);
  noteText.addEventListener('input', function () { countNote(); clearTimeout(noteTimer); say('noteStatus', 'লিখছো…'); noteTimer = setTimeout(function () { saveNote(true); }, 700); });
  $('noteSave').addEventListener('click', function () { clearTimeout(noteTimer); saveNote(false); });
  $('noteDelete').addEventListener('click', function () {
    if (!confirm('এই অধ্যায়ের নোট মুছে ফেলবে?')) return;
    noteText.value = ''; saveNote(false); showNote();
  });
  $('noteSearch').addEventListener('input', renderNotes);
  $('noteList').addEventListener('click', function (e) {
    var b = e.target.closest('.note-open');
    if (!b) return;
    noteSelect.value = b.dataset.key; showNote();
    noteText.focus();
  });

  // Another tab (or the routine page) changed the data, or this tab came back from the background.
  window.addEventListener('storage', function (e) {
    if (e.key === TKEY) { timer = loadTimer(); if (running()) startLoop(); else stopLoop(); render(); }
    if (e.key === S.KEY) { renderStats(); renderNotes(); if (document.activeElement !== noteText) showNote(); }
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });

  if (running()) { if (remaining() <= 0) finish(true); else { startLoop(); say('timerMessage', MODES[timer.mode] + ' চলছে।'); } }
  render(); renderStats(); showNote(); renderNotes();
})();
