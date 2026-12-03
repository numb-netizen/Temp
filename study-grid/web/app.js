/*
 * StudyGrid – Plan Smart. Study Better. Achieve More.
 * Offline Android edition. UI and features from the original Study-Grid Pro; this version adds
 * Bangla/English, HSC 2027 chapters, a timer that survives closing the app, Android reminders,
 * validated backups and no network use at all.
 */
'use strict';

/* global SG_HSC, BN, DB_KEY, LIMITS, COLORS, blankDB, sanitizeDB, parseBackup, loadDB, storeDB, todayISO, addDays,
   localDateTimeValue, safeLink, uid, goalAppliesTo, goalDone, setGoalDone, minutesOn, studyStreak, lastDays, setupHSC,
   loadTimer, storeTimer, dayKey */

let db = loadDB();
const android = window.StudyGridAndroid || null;

/* ---------- Language ---------- */
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
function lang() { return db.preferences.lang === 'en' ? 'en' : 'bn'; }
function n(value) {
  const s = String(value);
  return lang() === 'bn' ? s.replace(/[0-9]/g, d => BN_DIGITS[d]) : s;
}
function t(key, vars) {
  let text = lang() === 'bn' && Object.prototype.hasOwnProperty.call(BN, key) ? BN[key] : key;
  if (vars) text = text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? (typeof vars[k] === 'number' ? n(vars[k]) : String(vars[k])) : m));
  return text;
}
function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function locale() { return lang() === 'bn' ? 'bn-BD' : 'en-US'; }
function fmtDate(value, opts) {
  const d = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(value + 'T12:00:00') : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  try { return n(d.toLocaleDateString(locale(), opts)); } catch (e) { return n(dayKey(d)); }
}
function formatMinutes(mins) {
  const m = Math.max(0, Math.round(mins || 0));
  if (m < 60) return t('{m}m', { m });
  const h = Math.floor(m / 60), rem = m % 60;
  return rem ? t('{h}h {m}m', { h, m: rem }) : t('{h}h', { h });
}
function pad2(x) { return n(String(x).padStart(2, '0')); }
function prioLabel(p) { return t(p); }

/* ---------- Saving ---------- */
function saveDB() {
  if (storeDB(db)) return true;
  showToast(t('Phone storage is full. Remove some note photos or export a backup.'), 'error');
  return false;
}

/* ---------- Statistics (from the original, with local-day dates) ---------- */
function getExamStats(examId) {
  const subjects = db.subjects.filter(s => s.examId === examId);
  const ids = new Set(subjects.map(s => s.id));
  const chapters = db.chapters.filter(c => ids.has(c.subjectId));
  const total = chapters.length, completed = chapters.filter(c => c.completed).length;
  return { subjectsCount: subjects.length, total, completed, remaining: total - completed, percent: total ? Math.round(completed / total * 100) : 0 };
}
function getSubjectStats(subjectId) {
  const chapters = db.chapters.filter(c => c.subjectId === subjectId);
  const total = chapters.length, completed = chapters.filter(c => c.completed).length;
  return { total, completed, remaining: total - completed, percent: total ? Math.round(completed / total * 100) : 0 };
}
function getOverallStats() {
  const totalChapters = db.chapters.length;
  const completedChapters = db.chapters.filter(c => c.completed).length;
  return {
    totalChapters, completedChapters, remainingChapters: totalChapters - completedChapters,
    overallPercent: totalChapters ? Math.round(completedChapters / totalChapters * 100) : 0,
    todayMinutes: minutesOn(db, todayISO()),
    totalFocusedMinutes: db.studySessions.reduce((a, s) => a + s.minutes, 0),
    streak: studyStreak(db)
  };
}
function getCountdownParts(target) {
  const diff = new Date(target).getTime() - Date.now();
  if (Number.isNaN(diff) || diff <= 0) return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  return { expired: false, days: Math.floor(diff / 86400000), hours: Math.floor(diff % 86400000 / 3600000), minutes: Math.floor(diff % 3600000 / 60000), seconds: Math.floor(diff % 60000 / 1000) };
}
function sessionLabel(s) {
  const ch = s.chapterId && db.chapters.find(c => c.id === s.chapterId);
  const sub = db.subjects.find(x => x.id === (s.subjectId || (ch && ch.subjectId)));
  if (sub && ch) return `${sub.name} – ${ch.title}`;
  if (sub) return sub.name;
  return s.subjectName || t('Focused Study Session');
}

/* ---------- Routing ---------- */
const state = { route: 'home', selectedExamId: null, selectedSubjectId: null, plannerFilter: 'all', plannerDate: todayISO() };

function navigateTo(route, params = {}) {
  state.route = route;
  if (params.examId !== undefined) state.selectedExamId = params.examId;
  if (params.subjectId !== undefined) state.selectedSubjectId = params.subjectId;
  if (route === 'subjectDetail') {
    const sub = db.subjects.find(s => s.id === state.selectedSubjectId);
    if (sub) { sub.lastAccessed = new Date().toISOString(); saveDB(); }
  }
  updateNavActiveState();
  renderCurrentRoute();
  window.scrollTo({ top: 0 });
}

function updateNavActiveState() {
  const active = state.route === 'examDetail' || state.route === 'subjectDetail' ? 'exams' : state.route;
  document.querySelectorAll('.nav-btn').forEach(btn => {
    const on = btn.dataset.route === active;
    btn.classList.toggle('text-[#3B82F6]', on);
    btn.classList.toggle('bg-blue-500/15', on);
    btn.classList.toggle('font-semibold', on);
    btn.classList.toggle('text-slate-400', !on);
    if (on) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  });
}

function renderCurrentRoute() {
  const main = document.getElementById('mainContent');
  main.classList.remove('screen-enter');
  void main.offsetWidth;
  main.classList.add('screen-enter');
  const screens = { home: renderHomeScreen, exams: renderExamsScreen, examDetail: renderExamDetailScreen, subjectDetail: renderSubjectDetailScreen, planner: renderPlannerScreen, stats: renderStatsScreen, settings: renderSettingsScreen };
  main.innerHTML = (screens[state.route] || renderHomeScreen)();
  if (state.route === 'stats') setTimeout(drawAllCharts, 0);
  if (state.route === 'planner') updatePomodoroUI();
}

/* ---------- Shared bits ---------- */
const ICON_EDIT = '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5Z"/></svg>';
const ICON_DELETE = '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
function closeButton() {
  return `<button type="button" data-act="closeModal" class="w-10 h-10 -mr-2 rounded-xl text-slate-400 hover:text-white text-2xl leading-none" aria-label="${esc(t('Close'))}">×</button>`;
}
function hscSetupCard() {
  return `
    <div class="app-card p-6 text-center space-y-3 border-dashed">
      <div class="w-12 h-12 rounded-2xl gradient-brand mx-auto flex items-center justify-center text-white text-xl font-bold">SG</div>
      <h2 class="text-lg font-bold">${t('Welcome to StudyGrid!')}</h2>
      <p class="text-sm text-slate-400 max-w-md mx-auto">${t('Set up HSC 2027 with all your book chapters in one tap, or create your own exam.')}</p>
      <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
        <button data-act="openHscSetup" class="px-4 py-2.5 rounded-xl gradient-brand text-white text-sm font-semibold">🎓 ${t('Set up HSC 2027')}</button>
        <button data-act="openExamModal" class="px-4 py-2.5 rounded-xl app-card text-sm font-semibold text-cyan-400 hover:border-cyan-400/50">+ ${t('Create My Own Exam')}</button>
      </div>
    </div>`;
}

/* ---------- 1. Home ---------- */
function renderHomeScreen() {
  const stats = getOverallStats();
  const hour = new Date().getHours();
  const greeting = hour < 5 ? t('Good Night') : hour < 12 ? t('Good Morning') : hour < 17 ? t('Good Afternoon') : t('Good Evening');
  const dateLabel = fmtDate(new Date(), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const upcoming = [...db.exams].filter(e => new Date(e.date).getTime() > Date.now()).sort((a, b) => new Date(a.date) - new Date(b.date));
  const nextExam = upcoming[0] || db.exams[0] || null;
  const today = todayISO();
  const todaysGoals = db.dailyGoals.filter(g => goalAppliesTo(g, today));
  const recentSubjects = [...db.subjects].sort((a, b) => (b.lastAccessed || '').localeCompare(a.lastAccessed || '')).slice(0, 4);
  const recentSessions = db.studySessions.slice(-4).reverse();
  const name = db.preferences.studentName;

  return `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div>
        <p class="text-xs font-medium text-[#22D3EE] tracking-wider">${esc(dateLabel)}</p>
        <h1 class="text-2xl sm:text-3xl font-extrabold mt-0.5">${greeting}${name ? `, <span class="text-transparent bg-clip-text bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6]">${esc(name)}</span>` : ''} 👋</h1>
      </div>
      <div class="flex items-center gap-2">
        <div class="px-3.5 py-2 rounded-2xl app-card flex items-center gap-2">
          <span class="text-amber-400 text-base" aria-hidden="true">🔥</span>
          <div><p class="text-[11px] text-slate-400 leading-none">${t('Study Streak')}</p><p class="text-sm font-bold">${t(stats.streak === 1 ? '{n} Day' : '{n} Days', { n: stats.streak })}</p></div>
        </div>
        <div class="px-3.5 py-2 rounded-2xl app-card flex items-center gap-2">
          <span class="text-cyan-400 text-base" aria-hidden="true">⏱️</span>
          <div><p class="text-[11px] text-slate-400 leading-none">${t('Today Focus')}</p><p class="text-sm font-bold text-[#22C55E]">${formatMinutes(stats.todayMinutes)}</p></div>
        </div>
      </div>
    </div>

    ${nextExam ? heroCard(nextExam) : hscSetupCard()}

    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <div class="app-card p-4">
        <div class="flex items-center justify-between"><span class="text-xs text-slate-400 font-medium">${t('Overall Syllabus')}</span><span class="w-8 h-8 rounded-xl bg-blue-500/15 text-[#3B82F6] flex items-center justify-center font-bold text-xs">%</span></div>
        <div class="text-2xl font-extrabold mt-2">${n(stats.overallPercent)}%</div>
        <div class="w-full h-1.5 bg-slate-800 rounded-full mt-2 overflow-hidden"><div class="h-full bg-[#3B82F6] rounded-full" style="width:${stats.overallPercent}%"></div></div>
      </div>
      <div class="app-card p-4">
        <div class="flex items-center justify-between"><span class="text-xs text-slate-400 font-medium">${t('Completed Chapters')}</span><span class="w-8 h-8 rounded-xl bg-emerald-500/15 text-[#22C55E] flex items-center justify-center text-sm">✓</span></div>
        <div class="text-2xl font-extrabold mt-2 text-[#22C55E]">${n(stats.completedChapters)}</div>
        <p class="text-[11px] text-slate-400 mt-1">${t('Out of {n} total chapters', { n: stats.totalChapters })}</p>
      </div>
      <div class="app-card p-4">
        <div class="flex items-center justify-between"><span class="text-xs text-slate-400 font-medium">${t('Remaining Chapters')}</span><span class="w-8 h-8 rounded-xl bg-purple-500/15 text-[#8B5CF6] flex items-center justify-center text-sm">📚</span></div>
        <div class="text-2xl font-extrabold mt-2 text-[#8B5CF6]">${n(stats.remainingChapters)}</div>
        <p class="text-[11px] text-slate-400 mt-1">${t('Pending syllabus units')}</p>
      </div>
      <div class="app-card p-4">
        <div class="flex items-center justify-between"><span class="text-xs text-slate-400 font-medium">${t('Total Focused Time')}</span><span class="w-8 h-8 rounded-xl bg-cyan-500/15 text-[#22D3EE] flex items-center justify-center text-sm">⚡</span></div>
        <div class="text-2xl font-extrabold mt-2 text-[#22D3EE]">${formatMinutes(stats.totalFocusedMinutes)}</div>
        <p class="text-[11px] text-slate-400 mt-1">${t('{n} study sessions', { n: db.studySessions.length })}</p>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="app-card p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div><h3 class="font-bold text-base">${t("Today's Study Goals")}</h3><p class="text-xs text-slate-400">${t('{done} of {all} completed today', { done: todaysGoals.filter(g => goalDone(g, today)).length, all: todaysGoals.length })}</p></div>
          <button data-act="openGoalModal" class="text-xs font-semibold px-3 py-2 rounded-xl bg-blue-500/15 text-[#3B82F6] hover:bg-blue-500/25 shrink-0">+ ${t('Add Goal')}</button>
        </div>
        ${todaysGoals.length === 0 ? `<div class="py-6 text-center text-xs text-slate-400">${t('No study goals set for today. Tap + Add Goal to plan your session.')}</div>` : `
          <div class="space-y-2">${todaysGoals.map(goal => goalRow(goal, today, true)).join('')}</div>`}
      </div>

      <div class="space-y-4">
        <div class="app-card p-4 space-y-3">
          <div class="flex items-center justify-between"><h3 class="font-bold text-base">${t('Recently Accessed Subjects')}</h3><button data-act="navigate" data-route="exams" class="text-xs text-[#3B82F6] font-semibold hover:underline py-1">${t('View All')}</button></div>
          ${recentSubjects.length === 0 ? `<p class="text-xs text-slate-400 py-4 text-center">${t('No subjects added yet.')}</p>` : `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              ${recentSubjects.map(sub => {
                const s = getSubjectStats(sub.id);
                return `
                  <button data-act="openSubject" data-id="${sub.id}" class="text-left p-3 rounded-2xl bg-slate-900/45 border border-slate-800/80 hover:border-blue-500/50 transition">
                    <div class="flex items-center justify-between gap-2"><span class="w-3 h-3 rounded-full shrink-0" style="background:${sub.color}"></span><span class="text-xs font-bold text-slate-300">${n(s.percent)}%</span></div>
                    <p class="font-semibold text-sm mt-2 truncate">${esc(sub.name)}</p>
                    <p class="text-[11px] text-slate-400">${t('{done}/{all} chapters', { done: s.completed, all: s.total })}</p>
                    <div class="w-full h-1.5 bg-slate-800 rounded-full mt-2 overflow-hidden"><div class="h-full rounded-full" style="width:${s.percent}%;background:${sub.color}"></div></div>
                  </button>`;
              }).join('')}
            </div>`}
        </div>

        <div class="app-card p-4 space-y-2.5">
          <div class="flex items-center justify-between"><h3 class="font-bold text-base">${t('Recent Study Activity')}</h3><button data-act="navigate" data-route="planner" class="text-xs text-[#22D3EE] font-semibold hover:underline py-1">${t('Start Focus Timer')}</button></div>
          ${recentSessions.length === 0 ? `<p class="text-xs text-slate-400 py-3 text-center">${t('Complete a Pomodoro focus session to log study activity.')}</p>` : `
            <div class="space-y-2">
              ${recentSessions.map(s => `
                <div class="flex items-center justify-between gap-2 text-xs p-2.5 rounded-xl bg-slate-900/35">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <span class="w-7 h-7 rounded-lg bg-purple-500/15 text-purple-400 flex items-center justify-center font-bold shrink-0">⏱</span>
                    <div class="min-w-0"><p class="font-semibold truncate">${esc(sessionLabel(s))}</p><p class="text-[11px] text-slate-400">${fmtDate(s.date, { day: 'numeric', month: 'short' })} • ${t(s.type)}</p></div>
                  </div>
                  <span class="font-bold text-[#22C55E] shrink-0">+${formatMinutes(s.minutes)}</span>
                </div>`).join('')}
            </div>`}
        </div>
      </div>
    </div>`;
}

function heroCard(exam) {
  const cd = getCountdownParts(exam.date);
  const st = getExamStats(exam.id);
  const box = (key, value, color, label) => `
    <div class="bg-[#0B1020]/80 border border-white/10 rounded-2xl px-2 py-2.5 text-center min-w-0">
      <div class="text-xl sm:text-2xl font-extrabold tabular ${color}" data-cd="${key}">${value}</div>
      <div class="text-[10px] tracking-wider text-slate-400">${label}</div>
    </div>`;
  return `
    <div class="rounded-2xl p-5 gradient-card-hero glow-primary relative overflow-hidden">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div class="space-y-1.5 min-w-0">
          <div class="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-500/20 border border-blue-400/30 text-xs font-semibold text-blue-300">
            <span>🎯 ${t('UPCOMING EXAM')}</span><span>•</span><span>${t('{p} Priority', { p: prioLabel(exam.priority) })}</span>
          </div>
          <h2 class="text-xl sm:text-2xl font-bold"><button data-act="openExam" data-id="${exam.id}" class="text-left hover:underline">${esc(exam.name)}</button></h2>
          <p class="text-xs text-slate-300">${esc(exam.description || t('Stay consistent and complete your target chapters.'))}</p>
          <p class="text-[11px] text-slate-400">📅 ${fmtDate(exam.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        </div>
        <div id="heroCountdown" data-target="${esc(exam.date)}" class="grid grid-cols-4 gap-2 sm:gap-3 shrink-0" aria-live="off">
          ${box('days', n(cd.days), 'text-white', t('Days'))}
          ${box('hours', pad2(cd.hours), 'text-[#3B82F6]', t('Hours'))}
          ${box('minutes', pad2(cd.minutes), 'text-[#8B5CF6]', t('Mins'))}
          ${box('seconds', pad2(cd.seconds), 'text-[#22D3EE]', t('Secs'))}
        </div>
      </div>
      <div class="mt-4 pt-3 border-t border-white/10">
        <div class="flex items-center justify-between gap-2 text-xs mb-1.5"><span class="text-slate-300 font-medium">${t('Exam Syllabus Completion ({done}/{all} chapters)', { done: st.completed, all: st.total })}</span><span class="font-bold text-[#22C55E]">${n(st.percent)}%</span></div>
        <div class="w-full h-2.5 bg-[#0B1020]/80 rounded-full overflow-hidden"><div class="h-full gradient-brand rounded-full transition-all duration-500" style="width:${st.percent}%"></div></div>
      </div>
    </div>`;
}

function goalRow(goal, day, compact) {
  const sub = db.subjects.find(s => s.id === goal.subjectId);
  const ch = db.chapters.find(c => c.id === goal.chapterId);
  const done = goalDone(goal, day);
  return `
    <div class="flex items-center gap-3 ${compact ? 'p-3' : 'p-3.5'} rounded-2xl bg-slate-900/45 border border-slate-800/80 hover:border-blue-500/40 transition">
      <input type="checkbox" ${done ? 'checked' : ''} data-change="toggleGoal" data-id="${goal.id}" data-day="${day}" class="w-5 h-5 rounded-lg accent-[#22C55E] cursor-pointer shrink-0" aria-label="${esc(t('Done'))}: ${esc(goal.title)}" />
      <div class="flex-1 min-w-0">
        <p class="text-sm font-medium break-anywhere ${done ? 'line-through text-slate-500' : ''}">${esc(goal.title)}</p>
        <div class="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-400">
          ${sub ? `<span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full" style="background:${sub.color}"></span>${esc(sub.name)}</span>` : ''}
          ${ch ? `<span>📖 ${esc(ch.title)}</span>` : ''}
          <span>• ${formatMinutes(goal.targetMinutes)}</span>
          ${goal.repeatDaily ? `<span class="text-cyan-400">• 🔁 ${t('Daily')}</span>` : ''}
        </div>
      </div>
      ${compact ? '' : `<button data-act="deleteGoal" data-id="${goal.id}" class="w-10 h-10 flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 shrink-0" aria-label="${esc(t('Delete Goal'))}">${ICON_DELETE}</button>`}
    </div>`;
}

/* ---------- 2. Exams, subjects and chapters ---------- */
function renderExamsScreen() {
  const hasHsc = db.exams.some(e => e.hscKey === 'hsc2027');
  return `
    <div class="flex items-center justify-between gap-3">
      <div><h1 class="text-2xl font-extrabold">${t('Exams & Syllabus')}</h1><p class="text-xs text-slate-400">${t('Organize exams, subjects, chapters, and sub-topics')}</p></div>
      <button data-act="openExamModal" class="px-4 py-2.5 rounded-xl gradient-brand text-white text-sm font-semibold shadow-lg shadow-blue-500/20 shrink-0">+ ${t('New Exam')}</button>
    </div>
    ${db.exams.length === 0 ? hscSetupCard() : `
      ${hasHsc ? '' : `<button data-act="openHscSetup" class="w-full app-card p-4 text-left flex items-center gap-3 hover:border-blue-500/50"><span class="text-2xl">🎓</span><span><span class="block font-bold text-sm">${t('Set up HSC 2027')}</span><span class="block text-xs text-slate-400">${t('All subjects and book chapters from the HSC 2027 chapter tracker')}</span></span></button>`}
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${db.exams.map(exam => {
          const st = getExamStats(exam.id);
          const cd = getCountdownParts(exam.date);
          const prioColor = exam.priority === 'High' ? 'text-rose-400 bg-rose-500/15 border-rose-500/30' : exam.priority === 'Medium' ? 'text-amber-400 bg-amber-500/15 border-amber-500/30' : 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30';
          return `
            <div class="app-card p-5 flex flex-col justify-between gap-4 hover:border-blue-500/50">
              <div>
                <div class="flex items-start justify-between gap-2">
                  <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${prioColor}">${t('{p} Priority', { p: prioLabel(exam.priority) })}</span>
                  <div class="flex items-center gap-1">
                    <button data-act="openExamModal" data-id="${exam.id}" class="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white" aria-label="${esc(t('Edit Exam'))}">${ICON_EDIT}</button>
                    <button data-act="confirmDeleteExam" data-id="${exam.id}" class="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-rose-500/15 text-slate-400 hover:text-rose-400" aria-label="${esc(t('Delete Exam'))}">${ICON_DELETE}</button>
                  </div>
                </div>
                <h2 class="text-lg font-bold mt-2.5"><button data-act="openExam" data-id="${exam.id}" class="text-left hover:text-[#3B82F6] transition">${esc(exam.name)}</button></h2>
                <p class="text-xs text-slate-400 mt-1 line-clamp-2">${esc(exam.description || t('No description added.'))}</p>
              </div>
              <div class="space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-1 text-xs px-3 py-2 rounded-xl bg-slate-900/50 border border-slate-800">
                  <span class="text-slate-400">📅 ${fmtDate(exam.date, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                  <span class="font-bold text-[#22D3EE]">${cd.expired ? t('Exam Date Reached') : t('{d}d {h}h {m}m left', { d: cd.days, h: cd.hours, m: cd.minutes })}</span>
                </div>
                <div>
                  <div class="flex justify-between gap-2 text-xs mb-1"><span class="text-slate-400">${t('{s} Subjects • {done}/{all} Chapters', { s: st.subjectsCount, done: st.completed, all: st.total })}</span><span class="font-bold text-[#22C55E]">${n(st.percent)}%</span></div>
                  <div class="w-full h-2 bg-slate-800 rounded-full overflow-hidden"><div class="h-full gradient-brand rounded-full" style="width:${st.percent}%"></div></div>
                </div>
                <button data-act="openExam" data-id="${exam.id}" class="w-full py-2.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 text-[#3B82F6] font-semibold text-sm transition">${t('Open Subjects & Chapters')} →</button>
              </div>
            </div>`;
        }).join('')}
      </div>`}`;
}

function renderExamDetailScreen() {
  const exam = db.exams.find(e => e.id === state.selectedExamId);
  if (!exam) { state.route = 'exams'; return renderExamsScreen(); }
  const subjects = db.subjects.filter(s => s.examId === exam.id);
  const st = getExamStats(exam.id);
  const cd = getCountdownParts(exam.date);
  return `
    <nav class="flex items-center gap-2 text-xs text-slate-400" aria-label="${esc(t('Breadcrumb'))}">
      <button data-act="navigate" data-route="exams" class="hover:text-white py-1">← ${t('All Exams')}</button><span>/</span><span class="text-slate-200 font-medium truncate">${esc(exam.name)}</span>
    </nav>
    <div class="app-card p-5 gradient-card-hero">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="min-w-0"><h1 class="text-2xl font-extrabold break-anywhere">${esc(exam.name)}</h1><p class="text-xs text-slate-300 mt-1">${esc(exam.description || '')}</p></div>
        <div class="px-3.5 py-2 rounded-xl bg-[#0B1020]/75 border border-white/10 text-right shrink-0">
          <div class="text-[10px] text-slate-400">${t('Countdown')}</div>
          <div class="text-sm font-extrabold text-[#22D3EE]">${cd.expired ? t('Started / Passed') : t('{d}d {h}h {m}m', { d: cd.days, h: cd.hours, m: cd.minutes })}</div>
        </div>
      </div>
      <div class="mt-4">
        <div class="flex justify-between gap-2 text-xs mb-1"><span>${t('Overall Syllabus ({done}/{all} Chapters)', { done: st.completed, all: st.total })}</span><span class="font-bold text-[#22C55E]">${n(st.percent)}%</span></div>
        <div class="w-full h-2.5 bg-[#0B1020]/75 rounded-full overflow-hidden"><div class="h-full gradient-brand rounded-full" style="width:${st.percent}%"></div></div>
      </div>
    </div>
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-lg font-bold">${t('Subjects ({n})', { n: subjects.length })}</h2>
      <div class="flex gap-2">
        ${exam.hscKey ? `<button data-act="openHscSetup" class="px-3 py-2 rounded-xl app-card text-xs font-semibold text-cyan-400">🎓 ${t('Add HSC Subjects')}</button>` : ''}
        <button data-act="openSubjectModal" data-exam="${exam.id}" class="px-4 py-2 rounded-xl gradient-brand text-white text-xs sm:text-sm font-semibold">+ ${t('Add Subject')}</button>
      </div>
    </div>
    ${subjects.length === 0 ? `
      <div class="app-card p-8 text-center space-y-3">
        <p class="text-sm text-slate-400">${t('No subjects under this exam yet. Add subjects like Physics, Math, Biology, or Accounting.')}</p>
        <button data-act="openSubjectModal" data-exam="${exam.id}" class="px-4 py-2 rounded-xl gradient-brand text-white text-sm font-semibold">+ ${t('Add First Subject')}</button>
      </div>` : `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        ${subjects.map(sub => {
          const s = getSubjectStats(sub.id);
          return `
            <div class="app-card p-4 flex flex-col justify-between gap-3 hover:border-blue-500/50">
              <div class="flex items-start justify-between gap-2">
                <button data-act="openSubject" data-id="${sub.id}" class="flex items-center gap-3 text-left flex-1 min-w-0">
                  <span class="w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-white sg-keep-white shrink-0" style="background:${sub.color}">${esc(Array.from(sub.name)[0] || '?')}</span>
                  <span class="min-w-0"><span class="block font-bold text-base truncate hover:text-[#3B82F6]">${esc(sub.name)}</span><span class="block text-xs text-slate-400">${t('{done} of {all} chapters completed', { done: s.completed, all: s.total })}</span></span>
                </button>
                <div class="flex items-center gap-1">
                  <button data-act="openSubjectModal" data-exam="${exam.id}" data-id="${sub.id}" class="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white" aria-label="${esc(t('Edit Subject'))}">${ICON_EDIT}</button>
                  <button data-act="confirmDeleteSubject" data-id="${sub.id}" class="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-rose-500/15 text-slate-400 hover:text-rose-400" aria-label="${esc(t('Delete Subject'))}">${ICON_DELETE}</button>
                </div>
              </div>
              <div>
                <div class="flex justify-between text-xs mb-1"><span class="text-slate-400">${t('Progress')}</span><span class="font-bold" style="color:${sub.color}">${n(s.percent)}%</span></div>
                <div class="w-full h-2 bg-slate-800 rounded-full overflow-hidden"><div class="h-full rounded-full" style="width:${s.percent}%;background:${sub.color}"></div></div>
              </div>
              <button data-act="openSubject" data-id="${sub.id}" class="w-full py-2.5 rounded-xl bg-slate-900/60 hover:bg-slate-800 text-xs font-semibold text-slate-200 border border-slate-800 transition">${t('Manage Chapters & Notes')} →</button>
            </div>`;
        }).join('')}
      </div>`}`;
}

function renderSubjectDetailScreen() {
  const subject = db.subjects.find(s => s.id === state.selectedSubjectId);
  if (!subject) { state.route = 'exams'; return renderExamsScreen(); }
  const exam = db.exams.find(e => e.id === subject.examId);
  const chapters = db.chapters.filter(c => c.subjectId === subject.id);
  const s = getSubjectStats(subject.id);
  return `
    <nav class="flex flex-wrap items-center gap-2 text-xs text-slate-400" aria-label="${esc(t('Breadcrumb'))}">
      <button data-act="navigate" data-route="exams" class="hover:text-white py-1">${t('Exams')}</button><span>/</span>
      <button data-act="openExam" data-id="${subject.examId}" class="hover:text-white truncate max-w-[140px] py-1">${esc(exam ? exam.name : t('Exam'))}</button><span>/</span>
      <span class="text-slate-200 font-semibold break-anywhere">${esc(subject.name)}</span>
    </nav>
    <div class="app-card p-5" style="border-left:4px solid ${subject.color}">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="min-w-0"><h1 class="text-2xl font-extrabold break-anywhere">${esc(subject.name)}</h1><p class="text-xs text-slate-400 mt-0.5">${t('{done} Completed • {left} Remaining • {p}% Done', { done: s.completed, left: s.remaining, p: s.percent })}</p></div>
        <button data-act="openChapterModal" data-subject="${subject.id}" class="px-4 py-2.5 rounded-xl gradient-brand text-white text-sm font-semibold shrink-0">+ ${t('Add Chapter')}</button>
      </div>
      <div class="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden mt-4"><div class="h-full rounded-full transition-all duration-300" style="width:${s.percent}%;background:${subject.color}"></div></div>
    </div>
    ${chapters.length === 0 ? `
      <div class="app-card p-8 text-center space-y-3">
        <p class="text-sm text-slate-400">${t('No chapters added in {name} yet.', { name: esc(subject.name) })}</p>
        <button data-act="openChapterModal" data-subject="${subject.id}" class="px-4 py-2 rounded-xl gradient-brand text-white text-sm font-semibold">+ ${t('Add First Chapter')}</button>
      </div>` : `
      <div class="space-y-3">${chapters.map((ch, idx) => chapterCard(subject, ch, idx, chapters.length)).join('')}</div>`}`;
}

function chapterCard(subject, ch, idx, count) {
  const note = db.notes.find(x => x.chapterId === ch.id);
  const subTopics = ch.subTopics || [];
  const revBadge = ch.revisionStatus === 'Mastered' ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' : ch.revisionStatus === 'Revised' ? 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30' : 'bg-slate-800 text-slate-400 border-slate-700';
  const btn = 'w-10 h-10 flex items-center justify-center rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white';
  return `
    <div class="app-card p-4 space-y-3 ${ch.completed ? 'opacity-90' : ''}" id="chapter-${ch.id}">
      <div class="flex items-start gap-3">
        <input type="checkbox" ${ch.completed ? 'checked' : ''} data-change="toggleChapter" data-id="${ch.id}" class="w-5 h-5 mt-1 rounded-lg accent-[#22C55E] cursor-pointer shrink-0" aria-label="${esc(t('Completed'))}: ${esc(ch.title)}" />
        <div class="flex-1 min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs font-bold text-slate-500">#${n(idx + 1)}</span>
            <h3 class="font-bold text-base break-anywhere ${ch.completed ? 'line-through text-slate-400' : ''}">${esc(ch.title)}</h3>
            <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full border ${revBadge}">${t(ch.revisionStatus)}</span>
            <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300">${prioLabel(ch.priority)}</span>
          </div>
          ${ch.description ? `<p class="text-xs text-slate-400 mt-1 note-text">${esc(ch.description)}</p>` : ''}
          <div class="flex flex-wrap items-center gap-3 mt-2 text-[11px] text-slate-400">
            <span>⏱ ${t('Est')}: <strong>${formatMinutes(ch.estimatedMinutes)}</strong></span>
            <span>✅ ${t('Actual')}: <strong class="text-[#22C55E]">${formatMinutes(ch.actualMinutes)}</strong></span>
            <span>📝 ${t('Notes')}: <strong class="${note ? 'text-cyan-400' : ''}">${note ? t('Saved') : t('Empty')}</strong></span>
          </div>
        </div>
      </div>
      <div class="flex flex-wrap items-center justify-end gap-1">
        <button data-act="moveChapter" data-id="${ch.id}" data-dir="-1" class="${btn}" ${idx === 0 ? 'disabled style="opacity:.35"' : ''} aria-label="${esc(t('Move Up'))}">↑</button>
        <button data-act="moveChapter" data-id="${ch.id}" data-dir="1" class="${btn}" ${idx === count - 1 ? 'disabled style="opacity:.35"' : ''} aria-label="${esc(t('Move Down'))}">↓</button>
        <button data-act="startTimerFor" data-id="${ch.id}" class="px-3 h-10 rounded-xl bg-purple-500/15 text-purple-300 hover:bg-purple-500/25 text-xs font-semibold">⏱ ${t('Study')}</button>
        <button data-act="openNotesModal" data-id="${ch.id}" class="px-3 h-10 rounded-xl bg-cyan-500/15 text-[#22D3EE] hover:bg-cyan-500/25 text-xs font-semibold">📝 ${t('Notes')}</button>
        <button data-act="openChapterModal" data-subject="${subject.id}" data-id="${ch.id}" class="${btn}" aria-label="${esc(t('Edit Chapter'))}">${ICON_EDIT}</button>
        <button data-act="confirmDeleteChapter" data-id="${ch.id}" class="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-rose-500/15 text-slate-400 hover:text-rose-400" aria-label="${esc(t('Delete Chapter'))}">${ICON_DELETE}</button>
      </div>
      <div class="pl-2 sm:pl-8 pt-2 border-t border-slate-800/70 space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-semibold text-slate-400 tracking-wider">${t('Sub-topics ({done}/{all})', { done: subTopics.filter(x => x.done).length, all: subTopics.length })}</span>
          <button data-act="promptAddSubTopic" data-id="${ch.id}" class="text-[11px] text-[#3B82F6] font-semibold hover:underline py-1.5">+ ${t('Add Sub-topic')}</button>
        </div>
        ${subTopics.length ? `
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            ${subTopics.map(st => `
              <div class="flex items-center gap-1 rounded-lg bg-slate-900/40">
                <label class="flex-1 flex items-center gap-2 text-xs p-2 cursor-pointer min-w-0">
                  <input type="checkbox" ${st.done ? 'checked' : ''} data-change="toggleSubTopic" data-id="${ch.id}" data-sub="${st.id}" class="rounded accent-[#3B82F6] shrink-0" />
                  <span class="${st.done ? 'line-through text-slate-500' : 'text-slate-300'} break-anywhere">${esc(st.title)}</span>
                </label>
                <button data-act="deleteSubTopic" data-id="${ch.id}" data-sub="${st.id}" class="w-8 h-8 shrink-0 rounded-lg text-slate-500 hover:text-rose-400" aria-label="${esc(t('Delete'))}">×</button>
              </div>`).join('')}
          </div>` : ''}
      </div>
    </div>`;
}

/* ---------- 3. Planner and Pomodoro timer ---------- */
const pomodoro = { mode: 'focus', running: false, endsAt: null, remaining: 25 * 60, planned: 25 * 60, cycle: 0, chapterId: '', tick: null };

function modeMinutes(mode) {
  const p = db.preferences;
  return mode === 'focus' ? p.pomodoroFocus : mode === 'short' ? p.pomodoroShortBreak : p.pomodoroLongBreak;
}
function secondsLeft() {
  return pomodoro.running ? Math.max(0, Math.ceil((pomodoro.endsAt - Date.now()) / 1000)) : pomodoro.remaining;
}
function persistTimer() {
  storeTimer({ mode: pomodoro.mode, running: pomodoro.running, endsAt: pomodoro.endsAt, remaining: pomodoro.remaining, planned: pomodoro.planned, cycle: pomodoro.cycle, chapterId: pomodoro.chapterId });
}
function formatTimer(sec) { return `${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`; }

function setPomodoroMode(mode, keepChapter = true) {
  stopTick();
  pomodoro.running = false;
  pomodoro.endsAt = null;
  pomodoro.mode = mode;
  pomodoro.planned = modeMinutes(mode) * 60;
  pomodoro.remaining = pomodoro.planned;
  if (!keepChapter) pomodoro.chapterId = '';
  cancelAlarm();
  persistTimer();
  if (state.route === 'planner') renderCurrentRoute(); else updatePomodoroUI();
}

function startPomodoro() {
  if (pomodoro.running) return;
  if (pomodoro.remaining <= 0) pomodoro.remaining = pomodoro.planned;
  pomodoro.running = true;
  pomodoro.endsAt = Date.now() + pomodoro.remaining * 1000;
  persistTimer();
  scheduleAlarm();
  startTick();
  updatePomodoroUI();
}

function pausePomodoro() {
  if (!pomodoro.running) return;
  pomodoro.remaining = secondsLeft();
  pomodoro.running = false;
  pomodoro.endsAt = null;
  stopTick();
  cancelAlarm();
  persistTimer();
  updatePomodoroUI();
}

function resetPomodoro() { setPomodoroMode(pomodoro.mode); }

function nextModeAfterFocus() { return pomodoro.cycle % 4 === 0 ? 'long' : 'short'; }

function skipPomodoro() {
  if (pomodoro.mode === 'focus') {
    // Minutes already studied are kept instead of being lost.
    const studied = Math.floor((pomodoro.planned - secondsLeft()) / 60);
    if (studied >= 1) logSession(studied, todayISO());
    pomodoro.cycle++;
    setPomodoroMode(nextModeAfterFocus());
  } else {
    setPomodoroMode('focus');
  }
}

function logSession(minutes, day) {
  const ch = pomodoro.chapterId && db.chapters.find(c => c.id === pomodoro.chapterId);
  if (ch) ch.actualMinutes += minutes;
  db.studySessions.push({ id: uid('ses'), date: day, minutes, subjectName: '', subjectId: ch ? ch.subjectId : null, chapterId: ch ? ch.id : null, type: 'Pomodoro' });
  if (db.studySessions.length > LIMITS.studySessions) db.studySessions.splice(0, db.studySessions.length - LIMITS.studySessions);
  saveDB();
}

/** Ends the running period. `at` is when it really ended (the app may have been closed). */
function completePomodoroSession(at = Date.now()) {
  stopTick();
  const wasFocus = pomodoro.mode === 'focus';
  const late = Date.now() - at > 60000;
  if (wasFocus) {
    const mins = Math.max(1, Math.round(pomodoro.planned / 60));
    logSession(mins, dayKey(new Date(at)));
    pomodoro.cycle++;
    if (!late) playChimeSound();
    showToast(t('Focus session complete! +{m} logged.', { m: formatMinutes(mins) }), 'success');
    setPomodoroMode(nextModeAfterFocus());
  } else {
    if (!late) playChimeSound();
    showToast(t('Break finished! Ready to focus.'), 'info');
    setPomodoroMode('focus');
  }
  if (state.route === 'home' || state.route === 'stats' || state.route === 'subjectDetail') renderCurrentRoute();
}

function onTick() {
  if (pomodoro.running && Date.now() >= pomodoro.endsAt) completePomodoroSession(pomodoro.endsAt);
  else updatePomodoroUI();
}
function startTick() { stopTick(); pomodoro.tick = setInterval(onTick, 500); }
function stopTick() { if (pomodoro.tick) clearInterval(pomodoro.tick); pomodoro.tick = null; }

function restoreTimer() {
  const saved = loadTimer();
  if (saved) Object.assign(pomodoro, saved, { tick: null });
  else { pomodoro.planned = modeMinutes('focus') * 60; pomodoro.remaining = pomodoro.planned; }
  if (pomodoro.chapterId && !db.chapters.some(c => c.id === pomodoro.chapterId)) pomodoro.chapterId = '';
  if (pomodoro.running) {
    if (Date.now() >= pomodoro.endsAt) completePomodoroSession(pomodoro.endsAt);
    else startTick();
  }
}

function updatePomodoroUI() {
  const formatted = formatTimer(secondsLeft());
  const display = document.getElementById('pomoDisplay');
  if (display) display.textContent = formatted;
  const pill = document.getElementById('miniTimerPill');
  const pillText = document.getElementById('miniTimerText');
  if (pill && pillText) {
    pillText.textContent = formatted;
    pill.classList.toggle('hidden', !pomodoro.running);
    pill.classList.toggle('flex', pomodoro.running);
  }
  const start = document.getElementById('pomoStartBtn');
  const pause = document.getElementById('pomoPauseBtn');
  if (start && pause) {
    start.classList.toggle('hidden', pomodoro.running);
    pause.classList.toggle('hidden', !pomodoro.running);
  }
  const bar = document.getElementById('pomoBar');
  if (bar) bar.style.width = `${Math.round((1 - secondsLeft() / pomodoro.planned) * 100)}%`;
}

function renderPlannerScreen() {
  const day = state.plannerDate;
  const dayGoals = db.dailyGoals.filter(g => goalAppliesTo(g, day));
  const filtered = dayGoals.filter(g => state.plannerFilter === 'pending' ? !goalDone(g, day) : state.plannerFilter === 'completed' ? goalDone(g, day) : true);
  const doneCount = dayGoals.filter(g => goalDone(g, day)).length;
  const dayPercent = dayGoals.length ? Math.round(doneCount / dayGoals.length * 100) : 0;
  const p = db.preferences;
  const modeBtn = (mode, label, mins) => `<button data-act="setMode" data-mode="${mode}" class="py-2 rounded-xl text-xs font-semibold transition ${pomodoro.mode === mode ? 'gradient-brand text-white' : 'text-slate-400 hover:text-white'}" aria-pressed="${pomodoro.mode === mode}">${label} (${formatMinutes(mins)})</button>`;

  return `
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div class="lg:col-span-5 app-card p-5 gradient-card-hero flex flex-col justify-between space-y-4" id="timerCard" data-mode="${pomodoro.mode}">
        <div class="flex items-center justify-between gap-2">
          <div><span class="text-[11px] font-bold tracking-wider text-[#22D3EE]">${t('Pomodoro Focus Timer')}</span><h2 class="text-lg font-extrabold">${t('Deep Study Timer')}</h2></div>
          <span class="text-xs px-2.5 py-1 rounded-full bg-slate-900/70 border border-white/10 font-semibold shrink-0">${t('Cycle {c}/4', { c: (pomodoro.cycle % 4) + 1 })}</span>
        </div>
        <div class="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#0B1020]/70">
          ${modeBtn('focus', t('Focus'), p.pomodoroFocus)}${modeBtn('short', t('Short'), p.pomodoroShortBreak)}${modeBtn('long', t('Long'), p.pomodoroLongBreak)}
        </div>
        <div class="py-5 text-center rounded-3xl bg-[#0B1020]/75 border border-white/10">
          <div id="pomoDisplay" class="text-5xl sm:text-6xl font-extrabold tracking-tight tabular text-white" role="timer">${formatTimer(secondsLeft())}</div>
          <div class="mx-6 mt-3 h-1.5 bg-slate-800 rounded-full overflow-hidden"><div id="pomoBar" class="h-full gradient-brand rounded-full" style="width:0"></div></div>
          <p class="text-xs text-slate-400 mt-2 tracking-widest">${pomodoro.mode === 'focus' ? t('Stay Focused • No Distractions') : t('Recharge Your Brain')}</p>
        </div>
        <div>
          <label for="pomoChapter" class="text-[11px] text-slate-300 font-medium block mb-1">${t('Link Focus Session to Chapter (Optional)')}</label>
          <select id="pomoChapter" data-change="setTimerChapter" class="sg-input text-xs">
            <option value="">${t('-- General Study Session --')}</option>
            ${db.subjects.map(sub => {
              const chs = db.chapters.filter(c => c.subjectId === sub.id);
              return chs.length ? `<optgroup label="${esc(sub.name)}">${chs.map(ch => `<option value="${ch.id}" ${pomodoro.chapterId === ch.id ? 'selected' : ''}>${ch.completed ? '✓ ' : ''}${esc(ch.title)}</option>`).join('')}</optgroup>` : '';
            }).join('')}
          </select>
        </div>
        <div class="flex items-center gap-2">
          <button id="pomoStartBtn" data-act="startTimer" class="${pomodoro.running ? 'hidden' : ''} flex-1 py-3 rounded-xl gradient-brand text-white font-bold text-sm shadow-lg shadow-blue-500/25">▶ ${pomodoro.mode === 'focus' ? t('Start Focus') : t('Start Break')}</button>
          <button id="pomoPauseBtn" data-act="pauseTimer" class="${pomodoro.running ? '' : 'hidden'} flex-1 py-3 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm">⏸ ${t('Pause')}</button>
          <button data-act="resetTimer" class="px-4 py-3 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-xs font-semibold border border-white/10">${t('Reset')}</button>
          <button data-act="skipTimer" class="px-4 py-3 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-xs font-semibold border border-white/10">${t('Skip')} ⏭</button>
        </div>
        <button data-act="openManualModal" class="text-xs text-[#22D3EE] font-semibold hover:underline self-start py-1">+ ${t('Studied without the timer? Add minutes')}</button>
      </div>

      <div class="lg:col-span-7 space-y-4">
        <div class="app-card p-5 space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div><h2 class="text-xl font-extrabold">${t('Daily Study Planner')}</h2><p class="text-xs text-slate-400">${t('Plan chapter targets, track completion & repeat daily habits')}</p></div>
            <button data-act="openGoalModal" class="px-4 py-2.5 rounded-xl gradient-brand text-white text-xs sm:text-sm font-semibold shrink-0">+ ${t('Add Study Goal')}</button>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <input type="date" value="${day}" data-change="setPlannerDate" class="sg-input !w-auto text-xs" aria-label="${esc(t('Date'))}" />
            <div class="flex items-center gap-1 bg-slate-900/60 p-1 rounded-xl" role="group">
              ${['all', 'pending', 'completed'].map(f => `<button data-act="setPlannerFilter" data-filter="${f}" class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${state.plannerFilter === f ? 'bg-[#3B82F6] text-white' : 'text-slate-400 hover:text-white'}" aria-pressed="${state.plannerFilter === f}">${t(f === 'all' ? 'All' : f === 'pending' ? 'Pending' : 'Completed')}</button>`).join('')}
            </div>
          </div>
          <div>
            <div class="flex justify-between text-xs mb-1"><span class="text-slate-400">${t('Daily Goal Progress ({done}/{all})', { done: doneCount, all: dayGoals.length })}</span><span class="font-bold text-[#22C55E]">${n(dayPercent)}%</span></div>
            <div class="w-full h-2 bg-slate-800 rounded-full overflow-hidden"><div class="h-full bg-[#22C55E] rounded-full transition-all" style="width:${dayPercent}%"></div></div>
          </div>
          ${filtered.length === 0 ? `<div class="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-2xl">${t('No study goals for {date}.', { date: fmtDate(day, { day: 'numeric', month: 'long' }) })}</div>` : `
            <div class="space-y-2.5">${filtered.map(g => goalRow(g, day, false)).join('')}</div>`}
        </div>
      </div>
    </div>`;
}

/* ---------- 4. Statistics (canvas charts from the original) ---------- */
function renderStatsScreen() {
  const stats = getOverallStats();
  const week = lastDays(db, 7);
  const weeklyMins = week.reduce((a, d) => a + d.minutes, 0);
  const sessions = [...db.studySessions].reverse().slice(0, 30);
  return `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div><h1 class="text-2xl font-extrabold">${t('Study Analytics & Reports')}</h1><p class="text-xs text-slate-400">${t('Calculated from the data saved on this phone')}</p></div>
      <div class="flex items-center gap-2 text-xs">
        <span class="px-3 py-1.5 rounded-xl app-card font-semibold">${t('Weekly')}: <strong class="text-[#3B82F6]">${formatMinutes(weeklyMins)}</strong></span>
        <span class="px-3 py-1.5 rounded-xl app-card font-semibold">${t('Streak')}: <strong class="text-amber-400">${t(stats.streak === 1 ? '{n} Day' : '{n} Days', { n: stats.streak })} 🔥</strong></span>
      </div>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div class="app-card p-5 flex flex-col justify-between">
        <div><h3 class="font-bold text-base">${t('Syllabus Completion Breakdown')}</h3><p class="text-xs text-slate-400">${t('Completed ({done}) vs Pending ({left}) Chapters', { done: stats.completedChapters, left: stats.remainingChapters })}</p></div>
        <div class="flex items-center justify-center my-4"><canvas id="syllabusPieCanvas" width="220" height="220" role="img" aria-label="${esc(t('{p}% Completed', { p: stats.overallPercent }))}"></canvas></div>
        <div class="flex justify-center gap-6 text-xs">
          <div class="flex items-center gap-2"><span class="w-3 h-3 rounded-full bg-[#22C55E]"></span>${t('Completed')} (${n(stats.completedChapters)})</div>
          <div class="flex items-center gap-2"><span class="w-3 h-3 rounded-full bg-[#3B82F6]"></span>${t('Pending')} (${n(stats.remainingChapters)})</div>
        </div>
      </div>
      <div class="app-card p-5 flex flex-col justify-between">
        <div><h3 class="font-bold text-base">${t('Weekly Study Time (Minutes)')}</h3><p class="text-xs text-slate-400">${t('Daily focused minutes across the past 7 days')}</p></div>
        <div class="my-3 w-full"><canvas id="weeklyBarCanvas" class="w-full h-52" role="img" aria-label="${esc(week.map(d => fmtDate(d.day, { weekday: 'short' }) + ' ' + formatMinutes(d.minutes)).join(', '))}"></canvas></div>
      </div>
      <div class="app-card p-5 flex flex-col justify-between">
        <div><h3 class="font-bold text-base">${t('Study Consistency Trend')}</h3><p class="text-xs text-slate-400">${t('7-day focus momentum curve')}</p></div>
        <div class="my-3 w-full"><canvas id="activityLineCanvas" class="w-full h-52" aria-hidden="true"></canvas></div>
      </div>
      <div class="app-card p-5 space-y-3">
        <div><h3 class="font-bold text-base">${t('Subject-Wise Syllabus Progress')}</h3><p class="text-xs text-slate-400">${t('Completion rate across all enrolled subjects')}</p></div>
        ${db.subjects.length === 0 ? `<p class="text-xs text-slate-400 py-8 text-center">${t('Add subjects and chapters to visualize subject-wise progress.')}</p>` : `
          <div class="space-y-3 max-h-56 overflow-y-auto pr-1">
            ${db.subjects.map(sub => {
              const s = getSubjectStats(sub.id);
              return `<div><div class="flex justify-between gap-2 text-xs mb-1"><span class="font-semibold truncate">${esc(sub.name)}</span><span class="text-slate-400 shrink-0">${n(s.completed)}/${n(s.total)} (${n(s.percent)}%)</span></div>
                <div class="w-full h-2 bg-slate-800 rounded-full overflow-hidden"><div class="h-full rounded-full" style="width:${s.percent}%;background:${sub.color}"></div></div></div>`;
            }).join('')}
          </div>`}
      </div>
    </div>
    <div class="app-card p-5 space-y-3">
      <div class="flex items-center justify-between gap-2"><h3 class="font-bold text-base">${t('Study Session History')}</h3><span class="text-xs text-slate-400">${t('{n} Total Sessions', { n: db.studySessions.length })}</span></div>
      ${sessions.length === 0 ? `<p class="text-xs text-slate-400 py-6 text-center">${t('No study sessions recorded yet. Use the Pomodoro timer in Planner to track focus sessions.')}</p>` : `
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead><tr class="border-b border-slate-800 text-slate-400"><th class="py-2 pr-3">${t('Date')}</th><th class="py-2 pr-3">${t('Subject / Topic')}</th><th class="py-2 pr-3">${t('Mode')}</th><th class="py-2 text-right">${t('Duration')}</th><th class="py-2"><span class="sr-only">${t('Delete')}</span></th></tr></thead>
            <tbody class="divide-y divide-slate-800/60">
              ${sessions.map(s => `<tr>
                <td class="py-2.5 pr-3 text-slate-400 whitespace-nowrap">${fmtDate(s.date, { day: 'numeric', month: 'short' })}</td>
                <td class="py-2.5 pr-3 font-medium break-anywhere">${esc(sessionLabel(s))}</td>
                <td class="py-2.5 pr-3"><span class="px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300">${t(s.type)}</span></td>
                <td class="py-2.5 text-right font-bold text-[#22C55E] whitespace-nowrap">${formatMinutes(s.minutes)}</td>
                <td class="py-1 text-right"><button data-act="confirmDeleteSession" data-id="${s.id}" class="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-400" aria-label="${esc(t('Delete'))}">${ICON_DELETE}</button></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>`}
    </div>`;
}

function chartColors() {
  const light = db.preferences.theme === 'light';
  return { text: light ? '#0F172A' : '#F8FAFC', muted: light ? '#475569' : '#94A3B8', grid: light ? 'rgba(15,23,42,0.10)' : 'rgba(148,163,184,0.14)', empty: light ? '#CBD5E1' : '#334155', dot: light ? '#FFFFFF' : '#0B1020' };
}
function chartFont(size, bold) { return `${bold ? 'bold ' : ''}${size}px ${lang() === 'bn' ? "'Hind Siliguri'" : 'Inter'}, sans-serif`; }
/** Sharp canvas on high-density phone screens. */
function prepareCanvas(canvas, width, height) {
  const ratio = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}
function drawAllCharts() { drawSyllabusPieChart(); drawWeeklyBarChart(); drawActivityLineChart(); }
let resizeTimer = null;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (state.route === 'stats') drawAllCharts(); }, 150); });

function drawSyllabusPieChart() {
  const canvas = document.getElementById('syllabusPieCanvas');
  if (!canvas) return;
  const ctx = prepareCanvas(canvas, 220, 220);
  const c = chartColors();
  const stats = getOverallStats();
  const cx = 110, cy = 110, r = 78;
  ctx.lineWidth = 22;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.strokeStyle = stats.totalChapters ? '#3B82F6' : c.empty; ctx.stroke();
  if (stats.completedChapters > 0) {
    ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + stats.completedChapters / stats.totalChapters * Math.PI * 2);
    ctx.strokeStyle = '#22C55E'; ctx.lineCap = 'round'; ctx.stroke();
  }
  ctx.fillStyle = c.text; ctx.font = chartFont(26, true); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(`${n(stats.overallPercent)}%`, cx, cy - 6);
  ctx.fillStyle = c.muted; ctx.font = chartFont(12);
  ctx.fillText(t('Completed'), cx, cy + 18);
}

function weekData() {
  return lastDays(db, 7).map(d => ({ ...d, label: fmtDate(d.day, { weekday: 'short' }) }));
}

function drawWeeklyBarChart() {
  const canvas = document.getElementById('weeklyBarCanvas');
  if (!canvas) return;
  const width = Math.max(260, canvas.parentElement.getBoundingClientRect().width), height = 200;
  const ctx = prepareCanvas(canvas, width, height);
  const c = chartColors();
  const data = weekData();
  const maxVal = Math.max(60, ...data.map(d => d.minutes));
  const padL = 40, padR = 12, padT = 18, padB = 28, chartW = width - padL - padR, chartH = height - padT - padB;
  ctx.strokeStyle = c.grid; ctx.fillStyle = c.muted; ctx.font = chartFont(10); ctx.textAlign = 'right'; ctx.lineWidth = 1;
  for (let i = 0; i <= 3; i++) {
    const y = padT + chartH / 3 * i;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(width - padR, y); ctx.stroke();
    ctx.fillText(formatMinutes(Math.round(maxVal - maxVal / 3 * i)), padL - 6, y + 3);
  }
  const slot = chartW / data.length, barW = Math.min(28, slot * 0.52);
  data.forEach((d, i) => {
    const barH = d.minutes / maxVal * chartH, x = padL + i * slot + (slot - barW) / 2, y = padT + chartH - barH;
    const grad = ctx.createLinearGradient(0, y, 0, padT + chartH);
    grad.addColorStop(0, '#3B82F6'); grad.addColorStop(1, '#8B5CF6');
    ctx.fillStyle = d.minutes > 0 ? grad : c.grid;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, Math.max(padT, y), barW, Math.max(4, barH), [6, 6, 0, 0]); else ctx.rect(x, Math.max(padT, y), barW, Math.max(4, barH));
    ctx.fill();
    ctx.fillStyle = c.muted; ctx.textAlign = 'center';
    ctx.fillText(d.label, x + barW / 2, height - 8);
  });
}

function drawActivityLineChart() {
  const canvas = document.getElementById('activityLineCanvas');
  if (!canvas) return;
  const width = Math.max(260, canvas.parentElement.getBoundingClientRect().width), height = 200;
  const ctx = prepareCanvas(canvas, width, height);
  const c = chartColors();
  const data = weekData();
  const maxVal = Math.max(60, ...data.map(d => d.minutes));
  const padL = 24, padR = 16, padT = 18, padB = 28, chartW = width - padL - padR, chartH = height - padT - padB;
  const pts = data.map((d, i) => ({ x: padL + chartW / (data.length - 1) * i, y: padT + chartH - d.minutes / maxVal * chartH, label: d.label }));
  const area = ctx.createLinearGradient(0, padT, 0, padT + chartH);
  area.addColorStop(0, 'rgba(34,211,238,0.32)'); area.addColorStop(1, 'rgba(34,211,238,0)');
  ctx.beginPath(); ctx.moveTo(pts[0].x, padT + chartH); pts.forEach(p => ctx.lineTo(p.x, p.y)); ctx.lineTo(pts[pts.length - 1].x, padT + chartH); ctx.closePath();
  ctx.fillStyle = area; ctx.fill();
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.strokeStyle = '#22D3EE'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.font = chartFont(10); ctx.textAlign = 'center';
  pts.forEach(p => {
    ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fillStyle = c.dot; ctx.fill(); ctx.strokeStyle = '#22D3EE'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = c.muted; ctx.fillText(p.label, p.x, height - 8);
  });
}

/* ---------- 5. Settings, backup and reminders ---------- */
function renderSettingsScreen() {
  const p = db.preferences;
  const reminderNote = android ? t('A notification at this time every day.') : t('Reminders work in the Android app.');
  return `
    <div><h1 class="text-2xl font-extrabold">${t('Settings & Data Vault')}</h1><p class="text-xs text-slate-400">${t('Language, theme, timer, reminders and backups')}</p></div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div class="app-card p-5 space-y-4">
        <h3 class="font-bold text-base">${t('Profile & Appearance')}</h3>
        <div>
          <label for="prefName" class="text-xs text-slate-400 block mb-1">${t('Your Name')}</label>
          <input id="prefName" type="text" maxlength="60" value="${esc(p.studentName)}" data-change="updatePref" data-key="studentName" class="sg-input" autocomplete="name" />
        </div>
        <div class="flex items-center justify-between gap-3">
          <div><p class="text-sm font-semibold">${t('Language')}</p><p class="text-xs text-slate-400">বাংলা / English</p></div>
          <div class="flex gap-1 bg-slate-900/60 p-1 rounded-xl" role="group" aria-label="${esc(t('Language'))}">
            <button data-act="setLang" data-lang="bn" class="px-3 py-2 rounded-lg text-xs font-semibold ${p.lang === 'bn' ? 'bg-[#3B82F6] text-white' : 'text-slate-400'}" aria-pressed="${p.lang === 'bn'}" lang="bn">বাংলা</button>
            <button data-act="setLang" data-lang="en" class="px-3 py-2 rounded-lg text-xs font-semibold ${p.lang === 'en' ? 'bg-[#3B82F6] text-white' : 'text-slate-400'}" aria-pressed="${p.lang === 'en'}" lang="en">English</button>
          </div>
        </div>
        <div class="flex items-center justify-between gap-3">
          <div><p class="text-sm font-semibold">${t('App Theme')}</p><p class="text-xs text-slate-400">${t('Switch between Dark Navy & Clean Light UI')}</p></div>
          <button data-act="toggleTheme" class="px-4 py-2 rounded-xl bg-blue-500/15 text-[#3B82F6] font-semibold text-xs border border-blue-500/30 shrink-0">${p.theme === 'dark' ? '🌙 ' + t('Dark Mode') : '☀️ ' + t('Light Mode')}</button>
        </div>
      </div>

      <div class="app-card p-5 space-y-4">
        <h3 class="font-bold text-base">${t('Pomodoro & Smart Reminders')}</h3>
        <div class="grid grid-cols-3 gap-2">
          <div><label for="prefFocus" class="text-[11px] text-slate-400 block mb-1">${t('Focus (min)')}</label><input id="prefFocus" type="number" inputmode="numeric" min="1" max="180" value="${p.pomodoroFocus}" data-change="updateNumberPref" data-key="pomodoroFocus" data-min="1" data-max="180" class="sg-input text-center" /></div>
          <div><label for="prefShort" class="text-[11px] text-slate-400 block mb-1">${t('Short Break')}</label><input id="prefShort" type="number" inputmode="numeric" min="1" max="60" value="${p.pomodoroShortBreak}" data-change="updateNumberPref" data-key="pomodoroShortBreak" data-min="1" data-max="60" class="sg-input text-center" /></div>
          <div><label for="prefLong" class="text-[11px] text-slate-400 block mb-1">${t('Long Break')}</label><input id="prefLong" type="number" inputmode="numeric" min="1" max="90" value="${p.pomodoroLongBreak}" data-change="updateNumberPref" data-key="pomodoroLongBreak" data-min="1" data-max="90" class="sg-input text-center" /></div>
        </div>
        <div class="space-y-2 pt-1">
          <div class="flex items-center justify-between gap-2">
            <label for="prefReminder" class="flex items-center gap-2 text-sm font-semibold cursor-pointer"><input id="prefReminder" type="checkbox" ${p.remindersEnabled ? 'checked' : ''} data-change="toggleReminder" class="w-5 h-5 accent-[#22C55E]" ${android ? '' : 'disabled'} />${t('Daily Study Reminder')}</label>
            <input type="time" value="${p.dailyReminderTime}" data-change="setReminderTime" class="sg-input !w-auto text-xs" aria-label="${esc(t('Reminder time'))}" ${android ? '' : 'disabled'} />
          </div>
          <p class="text-xs text-slate-400">${reminderNote}</p>
        </div>
      </div>

      <div class="app-card p-5 space-y-4">
        <div><h3 class="font-bold text-base">${t('Backup & Restore (100% Private)')}</h3><p class="text-xs text-slate-400 mt-0.5">${t('Save everything into a file before changing or resetting your phone, then restore it here.')}</p></div>
        <div class="flex flex-wrap gap-2.5">
          <button data-act="exportBackup" class="flex-1 py-2.5 px-4 rounded-xl gradient-brand text-white text-xs font-semibold">⬇ ${t('Export Backup File')}</button>
          <button data-act="pickBackup" class="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold border border-slate-700">⬆ ${t('Import & Restore')}</button>
        </div>
        <div class="pt-2 border-t border-slate-800/70 flex items-center justify-between gap-2">
          <span class="text-xs text-slate-400">${t('HSC 2027 subjects and chapters')}</span>
          <button data-act="openHscSetup" class="text-xs font-semibold text-[#22D3EE] hover:underline py-1">🎓 ${t('Set up HSC 2027')}</button>
        </div>
      </div>

      <div class="app-card p-5 space-y-4">
        <div><h3 class="font-bold text-base">${t('Privacy & Data Management')}</h3>
          <p class="text-xs text-slate-400 mt-1">${t('StudyGrid works fully offline. It has no internet permission, no ads, no tracking and no login; everything stays on this phone.')}</p></div>
        <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
          <span class="text-xs text-slate-400">StudyGrid ${n(android && android.version ? String(android.version()) : '1.0.0')} (${t('Offline Edition')})</span>
          <button data-act="confirmResetAllData" class="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30 text-xs font-semibold shrink-0">${t('Reset All Data')}</button>
        </div>
      </div>
    </div>`;
}

function applyTheme() {
  const light = db.preferences.theme === 'light';
  const html = document.documentElement;
  html.classList.toggle('light-theme', light);
  html.classList.toggle('dark', !light);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = light ? '#FFFFFF' : '#111827';
  if (android && android.setDarkTheme) try { android.setDarkTheme(!light); } catch (e) { /* older app shell */ }
}

function applyLanguage() {
  document.documentElement.lang = lang();
  document.title = 'StudyGrid – ' + t('Plan Smart. Study Better. Achieve More.');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-label]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nLabel)); });
}

/* ---------- Modals ---------- */
let modalReturnFocus = null;
function openModal(html, label) {
  const backdrop = document.getElementById('modalBackdrop');
  const content = document.getElementById('modalContent');
  if (backdrop.classList.contains('hidden')) modalReturnFocus = document.activeElement;
  content.innerHTML = html;
  content.setAttribute('aria-label', label || '');
  backdrop.classList.remove('hidden');
  backdrop.classList.add('flex');
  content.scrollTop = 0;
  const first = content.querySelector('[autofocus]') || content.querySelector('input:not([type=hidden]),select,textarea,button');
  if (first && !('ontouchstart' in window && first.matches('input,textarea'))) first.focus({ preventScroll: true });
}
function closeModal() {
  const backdrop = document.getElementById('modalBackdrop');
  if (backdrop.classList.contains('hidden')) return false;
  backdrop.classList.add('hidden');
  backdrop.classList.remove('flex');
  document.getElementById('modalContent').innerHTML = '';
  if (modalReturnFocus && document.contains(modalReturnFocus)) modalReturnFocus.focus({ preventScroll: true });
  return true;
}
function modalHeader(title, kicker) {
  return `<div class="flex items-center justify-between gap-2"><div class="min-w-0">${kicker ? `<span class="text-[10px] font-bold text-[#22D3EE]">${kicker}</span>` : ''}<h3 class="text-lg font-extrabold break-anywhere">${title}</h3></div>${closeButton()}</div>`;
}
function modalButtons(saveLabel) {
  return `<div class="flex justify-end gap-2 pt-2"><button type="button" data-act="closeModal" class="px-4 py-2.5 rounded-xl bg-slate-800 text-xs font-semibold">${t('Cancel')}</button><button type="submit" class="px-5 py-2.5 rounded-xl gradient-brand text-white text-xs font-semibold">${saveLabel}</button></div>`;
}
function confirmModal(title, text, actAttrs, yesLabel) {
  openModal(`
    <div class="space-y-4">
      <h3 class="text-lg font-extrabold text-rose-400">${title}</h3>
      <p class="text-xs text-slate-300">${text}</p>
      <div class="flex justify-end gap-2">
        <button data-act="closeModal" class="px-4 py-2.5 rounded-xl bg-slate-800 text-xs font-semibold">${t('Cancel')}</button>
        <button ${actAttrs} class="px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-semibold">${yesLabel}</button>
      </div>
    </div>`, title);
}

function openQuickAddModal() {
  // Full class names (not built from parts) so the offline Tailwind build keeps them.
  const TILE = {
    emerald: 'bg-emerald-500/15 border-emerald-500/30 hover:bg-emerald-500/25',
    cyan: 'bg-cyan-500/15 border-cyan-500/30 hover:bg-cyan-500/25',
    purple: 'bg-purple-500/15 border-purple-500/30 hover:bg-purple-500/25',
    blue: 'bg-blue-500/15 border-blue-500/30 hover:bg-blue-500/25'
  };
  const tile = (attrs, icon, title, sub, color) => `<button ${attrs} class="p-4 rounded-2xl border ${TILE[color]} text-left space-y-1"><div class="text-xl">${icon}</div><div class="font-bold text-sm">${title}</div><div class="text-[11px] text-slate-400">${sub}</div></button>`;
  const firstExam = db.exams[0], firstSubject = db.subjects[0];
  openModal(`
    <div class="space-y-4">
      ${modalHeader(t('Quick Add'))}
      <div class="grid grid-cols-2 gap-3">
        ${tile('data-act="openGoalModal"', '✅', t('Study Goal'), t("Plan today's target"), 'emerald')}
        ${tile('data-act="openManualModal"', '⏱️', t('Study Time'), t('Add minutes you studied'), 'cyan')}
        ${tile(firstExam ? `data-act="openSubjectModal" data-exam="${firstExam.id}"` : 'data-act="openExamModal"', '📘', t('New Subject'), t('Add subject to exam'), 'purple')}
        ${tile(firstSubject ? `data-act="openChapterModal" data-subject="${firstSubject.id}"` : 'data-act="openExamModal"', '📑', t('New Chapter'), t('Add syllabus unit'), 'blue')}
        ${tile('data-act="openExamModal"', '🎓', t('New Exam'), t('Add exam & countdown'), 'blue')}
        ${tile('data-act="openHscSetup"', '📚', t('HSC 2027'), t('All book chapters'), 'emerald')}
      </div>
    </div>`, t('Quick Add'));
}

function openHscSetup() {
  const hsc = window.SG_HSC;
  const exam = db.exams.find(e => e.hscKey === hsc.exam.key);
  const have = new Set(exam ? db.subjects.filter(s => s.examId === exam.id && s.hscKey).map(s => s.hscKey) : []);
  const groupName = { common: t('Common subjects'), science: t('Science'), arts: t('Humanities'), commerce: t('Business Studies') };
  const subjectBox = id => {
    const s = hsc.subjects.find(x => x.id === id);
    const count = s.chapters.length;
    return `<label class="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/45 border border-slate-800 cursor-pointer">
      <input type="checkbox" name="hscSubject" value="${id}" data-group="${groupOf(id)}" ${have.has(id) ? 'checked disabled' : groupOf(id) === 'common' ? 'checked' : ''} class="w-5 h-5 mt-0.5 accent-[#3B82F6] shrink-0" />
      <span class="min-w-0"><span class="block text-sm font-semibold">${esc(lang() === 'en' ? s.en : s.bn)}</span><span class="block text-[11px] text-slate-400">${have.has(id) ? t('Already added') : t(id === 'english-2' ? '{n} parts' : '{n} chapters', { n: count })}</span></span>
    </label>`;
  };
  function groupOf(id) { return Object.keys(hsc.groups).find(g => hsc.groups[g].includes(id)); }
  openModal(`
    <form data-submit="saveHscSetup" class="space-y-4">
      ${modalHeader(t('Set up HSC 2027'), t('One tap, all book chapters'))}
      <div>
        <p class="text-xs text-slate-400 mb-1.5">${t('Your group')}</p>
        <div class="grid grid-cols-3 gap-1.5" role="radiogroup">
          ${['science', 'arts', 'commerce'].map(g => `<label class="cursor-pointer"><input type="radio" name="hscGroup" value="${g}" data-change="pickHscGroup" class="sr-only peer" /><span class="block text-center py-2.5 rounded-xl border border-slate-700 text-xs font-semibold peer-checked:bg-[#3B82F6] peer-checked:text-white peer-checked:border-[#3B82F6]">${groupName[g]}</span></label>`).join('')}
        </div>
      </div>
      ${['common', 'science', 'arts', 'commerce'].map(g => `
        <fieldset class="space-y-1.5" data-hsc-group="${g}" ${g === 'common' ? '' : 'hidden'}>
          <legend class="text-xs font-semibold text-slate-300 mb-1">${groupName[g]}</legend>
          ${hsc.groups[g].map(subjectBox).join('')}
        </fieldset>`).join('')}
      <div>
        <label for="hscDate" class="text-xs text-slate-400 block mb-1">${t('Exam date (expected; you can change it)')}</label>
        <input id="hscDate" type="datetime-local" required value="${localDateTimeValue(exam ? exam.date : hsc.exam.date)}" class="sg-input" />
      </div>
      <p class="text-[11px] text-slate-400">${t('Chapter names come from the HSC 2027 study site tracker. Running this again only adds what is missing.')}</p>
      ${modalButtons(t('Add Subjects'))}
    </form>`, t('Set up HSC 2027'));
}

function openExamModal(examId) {
  const existing = examId ? db.exams.find(e => e.id === examId) : null;
  const defaultDate = localDateTimeValue(existing ? existing.date : new Date(Date.now() + 14 * 86400000).toISOString());
  openModal(`
    <form data-submit="saveExamForm" data-id="${existing ? existing.id : ''}" class="space-y-4">
      ${modalHeader(existing ? t('Edit Exam') : t('Create New Exam'))}
      <div><label for="examNameInput" class="text-xs text-slate-400 block mb-1">${t('Exam Name')} *</label><input id="examNameInput" required maxlength="160" placeholder="${esc(t('e.g., HSC Test Exam / Model Test'))}" value="${esc(existing ? existing.name : '')}" class="sg-input" /></div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><label for="examDateInput" class="text-xs text-slate-400 block mb-1">${t('Exam Date & Time')} *</label><input id="examDateInput" type="datetime-local" required value="${defaultDate}" class="sg-input" /></div>
        <div><label for="examPriorityInput" class="text-xs text-slate-400 block mb-1">${t('Priority')}</label><select id="examPriorityInput" class="sg-input">${['High', 'Medium', 'Low'].map(p => `<option value="${p}" ${(existing ? existing.priority : 'High') === p ? 'selected' : ''}>${prioLabel(p)}</option>`).join('')}</select></div>
      </div>
      <div><label for="examDescInput" class="text-xs text-slate-400 block mb-1">${t('Description / Target Note')}</label><textarea id="examDescInput" rows="2" maxlength="4000" placeholder="${esc(t('Optional syllabus scope or target GPA...'))}" class="sg-input">${esc(existing ? existing.description : '')}</textarea></div>
      ${modalButtons(t('Save Exam'))}
    </form>`, existing ? t('Edit Exam') : t('Create New Exam'));
}

function openSubjectModal(examId, subjectId) {
  const existing = subjectId ? db.subjects.find(s => s.id === subjectId) : null;
  const chosen = existing ? existing.color : COLORS[db.subjects.length % COLORS.length];
  openModal(`
    <form data-submit="saveSubjectForm" data-exam="${examId}" data-id="${existing ? existing.id : ''}" class="space-y-4">
      ${modalHeader(existing ? t('Edit Subject') : t('Add Subject'))}
      ${!existing && db.exams.length > 1 ? `<div><label for="subExamSelect" class="text-xs text-slate-400 block mb-1">${t('Select Exam')}</label><select id="subExamSelect" class="sg-input">${db.exams.map(ex => `<option value="${ex.id}" ${ex.id === examId ? 'selected' : ''}>${esc(ex.name)}</option>`).join('')}</select></div>` : ''}
      <div><label for="subNameInput" class="text-xs text-slate-400 block mb-1">${t('Subject Name')} *</label><input id="subNameInput" required maxlength="160" placeholder="${esc(t('e.g., Physics 1st Paper'))}" value="${esc(existing ? existing.name : '')}" class="sg-input" /></div>
      <fieldset><legend class="text-xs text-slate-400 block mb-1.5">${t('Subject Accent Color')}</legend>
        <div class="flex flex-wrap items-center gap-2.5">${COLORS.map(c => `<label class="cursor-pointer p-1"><input type="radio" name="subColor" value="${c}" ${chosen === c ? 'checked' : ''} class="sr-only peer" /><span class="block w-8 h-8 rounded-full peer-checked:ring-2 ring-white ring-offset-2 ring-offset-[#182235]" style="background:${c}"></span></label>`).join('')}</div>
      </fieldset>
      ${modalButtons(t('Save Subject'))}
    </form>`, existing ? t('Edit Subject') : t('Add Subject'));
}

function openChapterModal(subjectId, chapterId) {
  const existing = chapterId ? db.chapters.find(c => c.id === chapterId) : null;
  openModal(`
    <form data-submit="saveChapterForm" data-subject="${subjectId}" data-id="${existing ? existing.id : ''}" class="space-y-4">
      ${modalHeader(existing ? t('Edit Chapter') : t('Add Chapter'))}
      ${!existing && db.subjects.length > 1 ? `<div><label for="chSubjectSelect" class="text-xs text-slate-400 block mb-1">${t('Subject')}</label><select id="chSubjectSelect" class="sg-input">${db.subjects.map(s => `<option value="${s.id}" ${s.id === subjectId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>` : ''}
      <div><label for="chTitleInput" class="text-xs text-slate-400 block mb-1">${t('Chapter Title')} *</label><input id="chTitleInput" required maxlength="300" placeholder="${esc(t('e.g., Chapter 4: Newtonian Mechanics'))}" value="${esc(existing ? existing.title : '')}" class="sg-input" /></div>
      <div><label for="chDescInput" class="text-xs text-slate-400 block mb-1">${t('Description / Key Formulas')}</label><textarea id="chDescInput" rows="2" maxlength="4000" placeholder="${esc(t('Important topics in this chapter...'))}" class="sg-input">${esc(existing ? existing.description : '')}</textarea></div>
      <div class="grid grid-cols-3 gap-2">
        <div><label for="chPrioInput" class="text-[11px] text-slate-400 block mb-1">${t('Priority')}</label><select id="chPrioInput" class="sg-input text-xs">${['High', 'Medium', 'Low'].map(p => `<option value="${p}" ${(existing ? existing.priority : 'Medium') === p ? 'selected' : ''}>${prioLabel(p)}</option>`).join('')}</select></div>
        <div><label for="chEstInput" class="text-[11px] text-slate-400 block mb-1">${t('Est. Time (min)')}</label><input id="chEstInput" type="number" inputmode="numeric" min="5" max="10000" value="${existing ? existing.estimatedMinutes : 90}" class="sg-input text-xs" /></div>
        <div><label for="chRevInput" class="text-[11px] text-slate-400 block mb-1">${t('Revision Status')}</label><select id="chRevInput" class="sg-input text-xs">${['Not Started', 'Revised', 'Mastered'].map(r => `<option value="${r}" ${(existing ? existing.revisionStatus : 'Not Started') === r ? 'selected' : ''}>${t(r)}</option>`).join('')}</select></div>
      </div>
      ${modalButtons(t('Save Chapter'))}
    </form>`, existing ? t('Edit Chapter') : t('Add Chapter'));
}

let tempNoteImage = '';
function openNotesModal(chapterId) {
  const ch = db.chapters.find(c => c.id === chapterId);
  if (!ch) return;
  const note = db.notes.find(x => x.chapterId === chapterId) || { content: '', highlights: '', revisionSummary: '', links: [], imageData: '' };
  tempNoteImage = note.imageData || '';
  openModal(`
    <form data-submit="saveChapterNotes" data-id="${ch.id}" class="space-y-3.5">
      ${modalHeader(esc(ch.title), t('Smart Chapter Notes'))}
      <div><label for="noteContentInput" class="text-xs text-slate-400 block mb-1">${t('Detailed Study Notes')}</label><textarea id="noteContentInput" rows="5" maxlength="12000" placeholder="${esc(t('Write concepts, derivations, or explanations...'))}" class="sg-input text-sm">${esc(note.content)}</textarea></div>
      <div><label for="noteHighlightsInput" class="text-xs text-amber-400 font-semibold block mb-1">⭐ ${t('Important Points / Exam Highlights')}</label><textarea id="noteHighlightsInput" rows="2" maxlength="4000" placeholder="${esc(t('Key formulas, exceptions, or MCQ traps...'))}" class="sg-input text-sm border-amber-500/30">${esc(note.highlights)}</textarea></div>
      <div><label for="noteRevisionInput" class="text-xs text-emerald-400 font-semibold block mb-1">🔁 ${t('Quick Revision Summary')}</label><input id="noteRevisionInput" maxlength="4000" placeholder="${esc(t('Last-minute revision checklist...'))}" value="${esc(note.revisionSummary)}" class="sg-input text-sm" /></div>
      <div><label for="noteLinksInput" class="text-xs text-slate-400 block mb-1">${t('Useful Web Links (comma separated)')}</label><input id="noteLinksInput" inputmode="url" placeholder="https://..." value="${esc((note.links || []).join(', '))}" class="sg-input text-sm" />
        ${(note.links || []).length ? `<div class="flex flex-wrap gap-2 mt-1.5">${note.links.map(l => `<a href="${esc(l)}" target="_blank" rel="noopener noreferrer" class="text-[11px] text-[#3B82F6] underline break-anywhere">${esc(l)}</a>`).join('')}</div><p class="text-[10px] text-slate-500 mt-1">${t('Links open in your browser and need internet.')}</p>` : ''}
      </div>
      <div>
        <span class="text-xs text-slate-400 block mb-1">${t('Attach Diagram / Page Photo (saved on this phone)')}</span>
        <label class="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-800 text-xs font-semibold cursor-pointer">📷 ${t('Choose Photo')}<input type="file" accept="image/*" data-change="noteImage" class="sr-only" /></label>
        <div id="noteImgPreview" class="mt-2 ${tempNoteImage ? '' : 'hidden'}">
          <img id="noteImg" alt="${esc(t('Note photo'))}" class="max-h-48 rounded-xl border border-slate-700" />
          <button type="button" data-act="removeNoteImage" class="text-[11px] text-rose-400 mt-1 py-1">${t('Remove Image')}</button>
        </div>
      </div>
      ${modalButtons(t('Save Notes'))}
    </form>`, t('Smart Chapter Notes'));
  // Set via the DOM, not the HTML string, so a stored image can never become markup.
  if (tempNoteImage) document.getElementById('noteImg').src = tempNoteImage;
}

function openGoalModal() {
  openModal(`
    <form data-submit="saveGoalForm" class="space-y-4">
      ${modalHeader(t('Add Study Goal'))}
      <div><label for="goalTitleInput" class="text-xs text-slate-400 block mb-1">${t('Goal Title')} *</label><input id="goalTitleInput" required maxlength="300" placeholder="${esc(t('e.g., Solve 30 Physics MCQs'))}" class="sg-input" /></div>
      <div class="grid grid-cols-2 gap-3">
        <div><label for="goalDateInput" class="text-xs text-slate-400 block mb-1">${t('Target Date')}</label><input id="goalDateInput" type="date" value="${state.plannerDate || todayISO()}" class="sg-input text-xs" /></div>
        <div><label for="goalDurationInput" class="text-xs text-slate-400 block mb-1">${t('Duration (mins)')}</label><input id="goalDurationInput" type="number" inputmode="numeric" min="5" max="1440" value="45" class="sg-input text-xs" /></div>
      </div>
      <div><label for="goalSubjectInput" class="text-xs text-slate-400 block mb-1">${t('Link Subject (Optional)')}</label><select id="goalSubjectInput" class="sg-input text-xs"><option value="">${t('-- Any Subject --')}</option>${db.subjects.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
      <label class="flex items-center gap-2 text-xs text-slate-300 cursor-pointer py-1"><input id="goalRepeatInput" type="checkbox" class="w-5 h-5 rounded accent-[#3B82F6]" /><span>${t('Repeat this goal every day')}</span></label>
      ${modalButtons(t('Save Goal'))}
    </form>`, t('Add Study Goal'));
}

function openManualModal() {
  openModal(`
    <form data-submit="saveManualForm" class="space-y-4">
      ${modalHeader(t('Add Study Time'))}
      <p class="text-xs text-slate-400">${t('For study done without the timer, e.g. in class or at a coaching centre.')}</p>
      <div class="grid grid-cols-2 gap-3">
        <div><label for="manualMinutes" class="text-xs text-slate-400 block mb-1">${t('Minutes')} *</label><input id="manualMinutes" type="number" inputmode="numeric" required min="1" max="720" value="30" class="sg-input" /></div>
        <div><label for="manualDate" class="text-xs text-slate-400 block mb-1">${t('Date')}</label><input id="manualDate" type="date" value="${todayISO()}" max="${todayISO()}" class="sg-input text-xs" /></div>
      </div>
      <div><label for="manualChapter" class="text-xs text-slate-400 block mb-1">${t('Chapter (Optional)')}</label>
        <select id="manualChapter" class="sg-input text-xs"><option value="">${t('-- General Study Session --')}</option>${db.subjects.map(sub => {
          const chs = db.chapters.filter(c => c.subjectId === sub.id);
          return chs.length ? `<optgroup label="${esc(sub.name)}">${chs.map(ch => `<option value="${ch.id}" ${pomodoro.chapterId === ch.id ? 'selected' : ''}>${esc(ch.title)}</option>`).join('')}</optgroup>` : '';
        }).join('')}</select></div>
      ${modalButtons(t('Add'))}
    </form>`, t('Add Study Time'));
}

function promptAddSubTopic(chapterId) {
  openModal(`
    <form data-submit="addSubTopicSubmit" data-id="${chapterId}" class="space-y-4">
      ${modalHeader(t('Add Sub-Topic'))}
      <input id="subTopicTitleInput" required maxlength="300" placeholder="${esc(t('e.g., Projectile Range Derivation'))}" class="sg-input" autofocus aria-label="${esc(t('Add Sub-Topic'))}" />
      ${modalButtons(t('Add'))}
    </form>`, t('Add Sub-Topic'));
}

function openSearchModal() {
  openModal(`
    <div class="space-y-4">
      ${modalHeader(t('Global Search'))}
      <input id="globalSearchInput" type="search" data-input="search" placeholder="${esc(t('Search exams, subjects, chapters, notes, goals...'))}" class="sg-input" autofocus aria-label="${esc(t('Global Search'))}" />
      <div id="globalSearchResults" class="space-y-2 max-h-80 overflow-y-auto" aria-live="polite"><p class="text-xs text-slate-400 text-center py-6">${t('Type keywords above to search across your StudyGrid data.')}</p></div>
    </div>`, t('Global Search'));
}

function runGlobalSearch(query) {
  const q = query.trim().toLowerCase();
  const box = document.getElementById('globalSearchResults');
  if (!box) return;
  if (!q) { box.innerHTML = `<p class="text-xs text-slate-400 text-center py-6">${t('Type keywords above to search across your StudyGrid data.')}</p>`; return; }
  const has = v => (v || '').toLowerCase().includes(q);
  const results = [];
  db.exams.filter(e => has(e.name) || has(e.description)).forEach(e => results.push({ type: t('Exam'), title: e.name, sub: e.description, attrs: `data-act="openExam" data-id="${e.id}"` }));
  db.subjects.filter(s => has(s.name)).forEach(s => results.push({ type: t('Subject'), title: s.name, sub: '', attrs: `data-act="openSubject" data-id="${s.id}"` }));
  db.chapters.filter(c => has(c.title) || has(c.description) || (c.subTopics || []).some(st => has(st.title))).forEach(c => {
    const sub = db.subjects.find(s => s.id === c.subjectId);
    results.push({ type: t('Chapter'), title: c.title, sub: sub ? sub.name : '', attrs: `data-act="openChapter" data-id="${c.id}"` });
  });
  db.notes.filter(x => has(x.content) || has(x.highlights) || has(x.revisionSummary)).forEach(x => {
    const ch = db.chapters.find(c => c.id === x.chapterId);
    results.push({ type: t('Note'), title: ch ? ch.title : t('Chapter Note'), sub: (x.highlights || x.content || x.revisionSummary).slice(0, 80), attrs: `data-act="openNotesModal" data-id="${x.chapterId}"` });
  });
  db.dailyGoals.filter(g => has(g.title)).forEach(g => results.push({ type: t('Goal'), title: g.title, sub: fmtDate(g.date, { day: 'numeric', month: 'short' }), attrs: `data-act="openGoalDay" data-day="${g.date}"` }));
  if (!results.length) { box.innerHTML = `<p class="text-xs text-slate-400 text-center py-6">${t('No matching results found for "{q}".', { q: esc(query) })}</p>`; return; }
  box.innerHTML = results.slice(0, 60).map(r => `
    <button ${r.attrs} class="w-full text-left p-3 rounded-xl bg-slate-900/50 hover:bg-blue-500/15 border border-slate-800 flex items-center justify-between gap-2">
      <span class="min-w-0"><span class="block text-sm font-semibold truncate">${esc(r.title)}</span>${r.sub ? `<span class="block text-[11px] text-slate-400 truncate">${esc(r.sub)}</span>` : ''}</span>
      <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-[#3B82F6] shrink-0">${r.type}</span>
    </button>`).join('');
}

/* ---------- Form handlers ---------- */
function val(id) { const el = document.getElementById(id); return el ? el.value.trim() : ''; }

const SUBMITS = {
  saveExamForm(form) {
    const name = val('examNameInput').slice(0, 160);
    const date = new Date(val('examDateInput'));
    if (!name || Number.isNaN(date.getTime())) return;
    const fields = { name, date: date.toISOString(), priority: ['High', 'Medium', 'Low'].includes(val('examPriorityInput')) ? val('examPriorityInput') : 'High', description: val('examDescInput').slice(0, 4000) };
    const exam = form.dataset.id && db.exams.find(e => e.id === form.dataset.id);
    if (exam) Object.assign(exam, fields); else db.exams.push({ id: uid('exam'), ...fields, createdAt: new Date().toISOString() });
    saveDB(); closeModal(); renderCurrentRoute();
    showToast(exam ? t('Exam updated!') : t('Exam created!'), 'success');
  },
  saveSubjectForm(form) {
    const examId = val('subExamSelect') || form.dataset.exam;
    const name = val('subNameInput').slice(0, 160);
    const chosen = document.querySelector('input[name="subColor"]:checked');
    const color = chosen && COLORS.includes(chosen.value) ? chosen.value : COLORS[0];
    if (!name || !db.exams.some(e => e.id === examId)) return;
    const sub = form.dataset.id && db.subjects.find(s => s.id === form.dataset.id);
    if (sub) Object.assign(sub, { name, color }); else db.subjects.push({ id: uid('sub'), examId, name, color, lastAccessed: new Date().toISOString() });
    saveDB(); closeModal(); renderCurrentRoute();
    showToast(sub ? t('Subject updated!') : t('Subject added!'), 'success');
  },
  saveChapterForm(form) {
    const subjectId = val('chSubjectSelect') || form.dataset.subject;
    const title = val('chTitleInput').slice(0, 300);
    if (!title || !db.subjects.some(s => s.id === subjectId)) return;
    const fields = {
      title, description: val('chDescInput').slice(0, 4000),
      priority: ['High', 'Medium', 'Low'].includes(val('chPrioInput')) ? val('chPrioInput') : 'Medium',
      estimatedMinutes: Math.min(10000, Math.max(5, Math.round(Number(val('chEstInput'))) || 60)),
      revisionStatus: ['Not Started', 'Revised', 'Mastered'].includes(val('chRevInput')) ? val('chRevInput') : 'Not Started'
    };
    const ch = form.dataset.id && db.chapters.find(c => c.id === form.dataset.id);
    if (ch) Object.assign(ch, fields); else db.chapters.push({ id: uid('ch'), subjectId, ...fields, completed: false, actualMinutes: 0, subTopics: [] });
    saveDB(); closeModal(); renderCurrentRoute();
    showToast(ch ? t('Chapter updated!') : t('Chapter added!'), 'success');
  },
  saveChapterNotes(form) {
    const chapterId = form.dataset.id;
    if (!db.chapters.some(c => c.id === chapterId)) return;
    const fields = {
      content: val('noteContentInput').slice(0, 12000), highlights: val('noteHighlightsInput').slice(0, 4000), revisionSummary: val('noteRevisionInput').slice(0, 4000),
      links: val('noteLinksInput').split(/[,\s]+/).map(safeLink).filter(Boolean).slice(0, LIMITS.links),
      imageData: tempNoteImage, updatedAt: new Date().toISOString()
    };
    let note = db.notes.find(x => x.chapterId === chapterId);
    const before = note ? { ...note } : null;
    const empty = !fields.content && !fields.highlights && !fields.revisionSummary && !fields.links.length && !fields.imageData;
    if (empty) db.notes = db.notes.filter(x => x.chapterId !== chapterId);
    else if (note) Object.assign(note, fields);
    else db.notes.push(note = { id: uid('note'), chapterId, ...fields });
    if (!saveDB()) { // Storage full: undo so the in-memory data matches what is saved.
      if (before) Object.assign(db.notes.find(x => x.chapterId === chapterId) || {}, before); else db.notes = db.notes.filter(x => x.chapterId !== chapterId);
      return;
    }
    closeModal(); renderCurrentRoute();
    showToast(t('Notes saved on this phone!'), 'success');
  },
  saveGoalForm() {
    const title = val('goalTitleInput').slice(0, 300);
    if (!title) return;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(val('goalDateInput')) ? val('goalDateInput') : todayISO();
    const subjectId = db.subjects.some(s => s.id === val('goalSubjectInput')) ? val('goalSubjectInput') : null;
    const repeat = document.getElementById('goalRepeatInput').checked;
    db.dailyGoals.push({ id: uid('goal'), title, examId: null, subjectId, chapterId: null, date, targetMinutes: Math.min(1440, Math.max(5, Math.round(Number(val('goalDurationInput'))) || 30)), repeatDaily: repeat, completed: false, ...(repeat ? { doneDates: [] } : {}) });
    saveDB(); closeModal(); renderCurrentRoute();
    showToast(t('Study goal added!'), 'success');
  },
  saveManualForm() {
    const minutes = Math.round(Number(val('manualMinutes')));
    if (!(minutes >= 1 && minutes <= 720)) return;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(val('manualDate')) && val('manualDate') <= todayISO() ? val('manualDate') : todayISO();
    const ch = db.chapters.find(c => c.id === val('manualChapter'));
    if (ch) ch.actualMinutes += minutes;
    db.studySessions.push({ id: uid('ses'), date: day, minutes, subjectName: '', subjectId: ch ? ch.subjectId : null, chapterId: ch ? ch.id : null, type: 'Manual' });
    saveDB(); closeModal(); renderCurrentRoute();
    showToast(t('{m} added to your study time.', { m: formatMinutes(minutes) }), 'success');
  },
  addSubTopicSubmit(form) {
    const title = val('subTopicTitleInput').slice(0, 300);
    const ch = db.chapters.find(c => c.id === form.dataset.id);
    if (ch && title && ch.subTopics.length < LIMITS.subTopics) { ch.subTopics.push({ id: uid('st'), title, done: false }); saveDB(); }
    closeModal(); renderCurrentRoute();
  },
  saveHscSetup() {
    const ids = [...document.querySelectorAll('input[name="hscSubject"]:checked:not(:disabled)')].map(x => x.value);
    const dateValue = new Date(val('hscDate'));
    const exists = db.exams.some(e => e.hscKey === window.SG_HSC.exam.key);
    if (!ids.length && exists) {
      const exam = db.exams.find(e => e.hscKey === window.SG_HSC.exam.key);
      if (!Number.isNaN(dateValue.getTime())) { exam.date = dateValue.toISOString(); saveDB(); }
      closeModal(); renderCurrentRoute(); return;
    }
    if (!ids.length) { showToast(t('Choose at least one subject.'), 'error'); return; }
    const added = setupHSC(db, window.SG_HSC, ids, lang(), Number.isNaN(dateValue.getTime()) ? null : dateValue.toISOString());
    if (!saveDB()) return;
    closeModal();
    const exam = db.exams.find(e => e.hscKey === window.SG_HSC.exam.key);
    navigateTo('examDetail', { examId: exam.id });
    showToast(t('{s} subjects and {c} chapters added.', { s: added.subjects, c: added.chapters }), 'success');
  }
};

/* ---------- Actions (tap handlers; no inline onclick, so the page runs under a strict CSP) ---------- */
const ACTIONS = {
  navigate: el => navigateTo(el.dataset.route),
  openExam: el => { closeModal(); navigateTo('examDetail', { examId: el.dataset.id }); },
  openSubject: el => { closeModal(); const s = db.subjects.find(x => x.id === el.dataset.id); if (s) navigateTo('subjectDetail', { examId: s.examId, subjectId: s.id }); },
  openChapter: el => {
    closeModal();
    const c = db.chapters.find(x => x.id === el.dataset.id);
    const s = c && db.subjects.find(x => x.id === c.subjectId);
    if (!s) return;
    navigateTo('subjectDetail', { examId: s.examId, subjectId: s.id });
    const card = document.getElementById('chapter-' + c.id);
    if (card) card.scrollIntoView({ block: 'center' });
  },
  openGoalDay: el => { closeModal(); state.plannerDate = el.dataset.day; navigateTo('planner'); },
  closeModal: () => closeModal(),
  openQuickAdd: () => openQuickAddModal(),
  openSearch: () => openSearchModal(),
  openHscSetup: () => openHscSetup(),
  openExamModal: el => openExamModal(el.dataset.id),
  openSubjectModal: el => openSubjectModal(el.dataset.exam, el.dataset.id),
  openChapterModal: el => openChapterModal(el.dataset.subject, el.dataset.id),
  openNotesModal: el => openNotesModal(el.dataset.id),
  openGoalModal: () => openGoalModal(),
  openManualModal: () => openManualModal(),
  promptAddSubTopic: el => promptAddSubTopic(el.dataset.id),
  confirmDeleteExam: el => confirmModal(t('Delete Exam?'), t('This will permanently remove the exam along with all its subjects, chapters, and notes.'), `data-act="deleteExam" data-id="${el.dataset.id}"`, t('Yes, Delete')),
  confirmDeleteSubject: el => confirmModal(t('Delete Subject?'), t('All chapters and notes inside this subject will also be deleted.'), `data-act="deleteSubject" data-id="${el.dataset.id}"`, t('Delete')),
  confirmDeleteChapter: el => confirmModal(t('Delete Chapter?'), t('Are you sure you want to delete this chapter and its notes?'), `data-act="deleteChapter" data-id="${el.dataset.id}"`, t('Delete')),
  confirmDeleteSession: el => confirmModal(t('Delete this study session?'), t('Its minutes will be removed from your statistics.'), `data-act="deleteSession" data-id="${el.dataset.id}"`, t('Delete')),
  confirmResetAllData: () => confirmModal(t('Reset All Application Data?'), t('This will erase all exams, subjects, chapters, notes, goals, and study history from this device. Export a backup first if needed.'), 'data-act="resetAllData"', t('Erase Everything')),
  deleteExam: el => {
    const id = el.dataset.id;
    const subIds = new Set(db.subjects.filter(s => s.examId === id).map(s => s.id));
    const chIds = new Set(db.chapters.filter(c => subIds.has(c.subjectId)).map(c => c.id));
    db.exams = db.exams.filter(e => e.id !== id);
    db.subjects = db.subjects.filter(s => s.examId !== id);
    db.chapters = db.chapters.filter(c => !subIds.has(c.subjectId));
    db.notes = db.notes.filter(x => !chIds.has(x.chapterId));
    saveDB(); closeModal(); showToast(t('Exam deleted'), 'info'); navigateTo('exams');
  },
  deleteSubject: el => {
    const id = el.dataset.id;
    const chIds = new Set(db.chapters.filter(c => c.subjectId === id).map(c => c.id));
    const examId = (db.subjects.find(s => s.id === id) || {}).examId;
    db.subjects = db.subjects.filter(s => s.id !== id);
    db.chapters = db.chapters.filter(c => c.subjectId !== id);
    db.notes = db.notes.filter(x => !chIds.has(x.chapterId));
    saveDB(); closeModal(); showToast(t('Subject deleted'), 'info');
    if (state.route === 'subjectDetail') navigateTo('examDetail', { examId }); else renderCurrentRoute();
  },
  deleteChapter: el => {
    db.chapters = db.chapters.filter(c => c.id !== el.dataset.id);
    db.notes = db.notes.filter(x => x.chapterId !== el.dataset.id);
    if (pomodoro.chapterId === el.dataset.id) { pomodoro.chapterId = ''; persistTimer(); }
    saveDB(); closeModal(); showToast(t('Chapter deleted'), 'info'); renderCurrentRoute();
  },
  deleteSession: el => {
    const s = db.studySessions.find(x => x.id === el.dataset.id);
    if (s && s.chapterId) { const ch = db.chapters.find(c => c.id === s.chapterId); if (ch) ch.actualMinutes = Math.max(0, ch.actualMinutes - s.minutes); }
    db.studySessions = db.studySessions.filter(x => x.id !== el.dataset.id);
    saveDB(); closeModal(); renderCurrentRoute();
  },
  deleteGoal: el => { db.dailyGoals = db.dailyGoals.filter(g => g.id !== el.dataset.id); saveDB(); renderCurrentRoute(); },
  deleteSubTopic: el => {
    const ch = db.chapters.find(c => c.id === el.dataset.id);
    if (ch) { ch.subTopics = ch.subTopics.filter(st => st.id !== el.dataset.sub); saveDB(); renderCurrentRoute(); }
  },
  moveChapter: el => {
    const id = el.dataset.id, dir = Number(el.dataset.dir);
    const idx = db.chapters.findIndex(c => c.id === id);
    if (idx < 0) return;
    const same = db.chapters.filter(c => c.subjectId === db.chapters[idx].subjectId);
    const target = same[same.findIndex(c => c.id === id) + dir];
    if (!target) return;
    const tIdx = db.chapters.indexOf(target);
    [db.chapters[idx], db.chapters[tIdx]] = [db.chapters[tIdx], db.chapters[idx]];
    saveDB(); renderCurrentRoute();
    const btn = document.querySelector(`#chapter-${id} [data-act="moveChapter"][data-dir="${dir}"]`);
    if (btn && !btn.disabled) btn.focus({ preventScroll: false });
  },
  startTimerFor: el => {
    if (pomodoro.running && pomodoro.mode === 'focus') { showToast(t('A focus session is already running.'), 'info'); navigateTo('planner'); return; }
    pomodoro.chapterId = el.dataset.id;
    if (pomodoro.mode !== 'focus') setPomodoroMode('focus'); else persistTimer();
    navigateTo('planner');
  },
  setMode: el => setPomodoroMode(el.dataset.mode),
  startTimer: () => { requestNotificationsOnce(); startPomodoro(); },
  pauseTimer: () => pausePomodoro(),
  resetTimer: () => resetPomodoro(),
  skipTimer: () => { skipPomodoro(); },
  setPlannerFilter: el => { state.plannerFilter = el.dataset.filter; renderCurrentRoute(); },
  setLang: el => { db.preferences.lang = el.dataset.lang === 'en' ? 'en' : 'bn'; saveDB(); applyLanguage(); renderCurrentRoute(); syncReminder(); },
  toggleTheme: () => { db.preferences.theme = db.preferences.theme === 'dark' ? 'light' : 'dark'; saveDB(); applyTheme(); renderCurrentRoute(); },
  removeNoteImage: () => { tempNoteImage = ''; document.getElementById('noteImgPreview').classList.add('hidden'); },
  exportBackup: () => exportBackupJSON(),
  pickBackup: () => document.getElementById('backupFileInput').click(),
  confirmImport: () => {
    if (!pendingImport) return;
    db = pendingImport;
    pendingImport = null;
    if (!saveDB()) return;
    applyTheme(); applyLanguage(); closeModal(); restoreTimer(); syncReminder();
    navigateTo('home');
    showToast(t('Backup restored successfully!'), 'success');
  },
  resetAllData: () => {
    const keep = { lang: db.preferences.lang, theme: db.preferences.theme };
    db = blankDB();
    Object.assign(db.preferences, keep);
    saveDB(); setPomodoroMode('focus', false); syncReminder(); closeModal();
    showToast(t('All application data cleared.'), 'info');
    navigateTo('home');
  }
};

const CHANGES = {
  toggleGoal: el => {
    const g = db.dailyGoals.find(x => x.id === el.dataset.id);
    if (g) { setGoalDone(g, el.dataset.day, el.checked); saveDB(); renderCurrentRoute(); }
  },
  toggleChapter: el => {
    const ch = db.chapters.find(c => c.id === el.dataset.id);
    if (!ch) return;
    ch.completed = el.checked;
    if (ch.completed && ch.revisionStatus === 'Not Started') ch.revisionStatus = 'Revised';
    saveDB(); renderCurrentRoute();
    showToast(ch.completed ? t('Chapter marked completed! 🎉') : t('Chapter marked incomplete'), 'success');
  },
  toggleSubTopic: el => {
    const ch = db.chapters.find(c => c.id === el.dataset.id);
    const st = ch && ch.subTopics.find(x => x.id === el.dataset.sub);
    if (st) { st.done = el.checked; saveDB(); renderCurrentRoute(); }
  },
  setTimerChapter: el => { pomodoro.chapterId = db.chapters.some(c => c.id === el.value) ? el.value : ''; persistTimer(); },
  setPlannerDate: el => { if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) { state.plannerDate = el.value; renderCurrentRoute(); } },
  updatePref: el => { db.preferences[el.dataset.key] = el.value.trim().slice(0, 60); saveDB(); showToast(t('Preference saved'), 'success'); },
  updateNumberPref: el => {
    const v = Math.min(Number(el.dataset.max), Math.max(Number(el.dataset.min), Math.round(Number(el.value)) || Number(el.dataset.min)));
    el.value = v;
    db.preferences[el.dataset.key] = v;
    saveDB();
    // A changed length applies to the current period only if it has not started yet.
    if (!pomodoro.running && pomodoro.remaining === pomodoro.planned) setPomodoroMode(pomodoro.mode);
    showToast(t('Preference saved'), 'success');
  },
  toggleReminder: el => {
    db.preferences.remindersEnabled = el.checked;
    saveDB();
    if (el.checked) requestNotificationsOnce(true);
    syncReminder(true);
  },
  setReminderTime: el => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(el.value)) return;
    db.preferences.dailyReminderTime = el.value; saveDB(); syncReminder(true);
  },
  pickHscGroup: el => {
    document.querySelectorAll('[data-hsc-group]').forEach(fs => {
      const g = fs.dataset.hscGroup;
      if (g === 'common') return;
      fs.hidden = g !== el.value;
      fs.querySelectorAll('input[name="hscSubject"]:not(:disabled)').forEach(box => { box.checked = g === el.value; });
    });
  },
  noteImage: el => handleNoteImageUpload(el),
  importFile: el => handleImportFile(el)
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.act];
  if (!fn) return;
  if (el.tagName === 'A') e.preventDefault();
  fn(el, e);
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-change]');
  if (el && CHANGES[el.dataset.change]) CHANGES[el.dataset.change](el, e);
});
document.addEventListener('input', e => {
  if (e.target.dataset && e.target.dataset.input === 'search') runGlobalSearch(e.target.value);
});
document.addEventListener('submit', e => {
  const form = e.target.closest('form[data-submit]');
  if (!form) return;
  e.preventDefault();
  const fn = SUBMITS[form.dataset.submit];
  if (fn) fn(form, e);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

/* ---------- Note photos: shrunk before saving so the phone's storage lasts ---------- */
function handleNoteImageUpload(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file || !/^image\//.test(file.type)) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    let data = canvas.toDataURL('image/jpeg', 0.8);
    if (data.length > LIMITS.image) data = canvas.toDataURL('image/jpeg', 0.55);
    if (data.length > LIMITS.image) { showToast(t('This photo is too large.'), 'error'); return; }
    tempNoteImage = data;
    const preview = document.getElementById('noteImgPreview');
    if (preview) { preview.classList.remove('hidden'); document.getElementById('noteImg').src = data; }
  };
  img.onerror = () => { URL.revokeObjectURL(url); showToast(t('This photo could not be opened.'), 'error'); };
  img.src = url;
}

/* ---------- Backup ---------- */
let pendingImport = null;
function exportBackupJSON() {
  const payload = { app: 'StudyGrid', version: '1.0.0', schema: 2, exportedAt: new Date().toISOString(), data: db };
  const json = JSON.stringify(payload, null, 2);
  const name = `StudyGrid_Backup_${todayISO()}.json`;
  if (android && android.saveFile) {
    android.saveFile(name, json); // Android asks where to save and calls sgFileSaved().
    return;
  }
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  showToast(t('Backup file saved.'), 'success');
}
window.sgFileSaved = ok => showToast(ok ? t('Backup file saved.') : t('Backup was not saved.'), ok ? 'success' : 'error');

function handleImportFile(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  if (file.size > 30 * 1024 * 1024) { showToast(t('Invalid backup file format!'), 'error'); return; }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      pendingImport = parseBackup(String(reader.result));
    } catch (e) {
      pendingImport = null;
      showToast(t('Invalid backup file format!'), 'error');
      return;
    }
    const d = pendingImport;
    openModal(`
      <div class="space-y-4">
        <h3 class="text-lg font-extrabold">${t('Restore this backup?')}</h3>
        <p class="text-xs text-slate-300">${t('It has {e} exams, {s} subjects, {c} chapters, {nt} notes, {g} goals and {ss} study sessions.', { e: d.exams.length, s: d.subjects.length, c: d.chapters.length, nt: d.notes.length, g: d.dailyGoals.length, ss: d.studySessions.length })}</p>
        <p class="text-xs text-rose-300">${t('Everything now on this phone will be replaced by the backup.')}</p>
        <div class="flex justify-end gap-2">
          <button data-act="closeModal" class="px-4 py-2.5 rounded-xl bg-slate-800 text-xs font-semibold">${t('Cancel')}</button>
          <button data-act="confirmImport" class="px-4 py-2.5 rounded-xl gradient-brand text-white text-xs font-semibold">${t('Restore')}</button>
        </div>
      </div>`, t('Restore this backup?'));
  };
  reader.onerror = () => showToast(t('Invalid backup file format!'), 'error');
  reader.readAsText(file);
}

/* ---------- Sound, notifications and reminders ---------- */
function playChimeSound() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.12, ctx.currentTime + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.16 + 0.5);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.16); osc.stop(ctx.currentTime + i * 0.16 + 0.52);
    });
    setTimeout(() => ctx.close && ctx.close(), 1500);
  } catch (e) { /* no audio */ }
  if (android && android.vibrate) try { android.vibrate(); } catch (e) { /* ignore */ }
}

let askedNotifications = false;
function requestNotificationsOnce(force) {
  if (!android || !android.requestNotifications || (askedNotifications && !force)) return;
  askedNotifications = true;
  try { android.requestNotifications(!!force); } catch (e) { /* ignore */ }
}
window.sgNotificationPermission = granted => {
  if (!granted) showToast(t('Notifications are off. Turn them on in phone Settings to get timer and reminder alerts.'), 'info');
};

function scheduleAlarm() {
  if (!android || !android.scheduleTimerAlarm) return;
  const focus = pomodoro.mode === 'focus';
  try {
    android.scheduleTimerAlarm(pomodoro.endsAt, focus ? t('Focus session complete! 🎉') : t('Break finished ⏰'),
      focus ? t('Open StudyGrid to log your study time and start a break.') : t('Ready for your next focus session?'));
  } catch (e) { /* ignore */ }
}
function cancelAlarm() {
  if (android && android.cancelTimerAlarm) try { android.cancelTimerAlarm(); } catch (e) { /* ignore */ }
}
function syncReminder(announce) {
  if (!android || !android.setDailyReminder) return;
  const p = db.preferences;
  try {
    android.setDailyReminder(p.remindersEnabled, p.dailyReminderTime, t('Time to study 📚'), t("Open StudyGrid and check today's goals."));
    if (announce) showToast(p.remindersEnabled ? t('Reminder set for {time} every day.', { time: n(p.dailyReminderTime) }) : t('Daily reminder turned off.'), 'success');
  } catch (e) { /* ignore */ }
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  const accent = type === 'success' ? 'border-emerald-500/50 text-emerald-300' : type === 'error' ? 'border-rose-500/50 text-rose-300' : 'border-blue-500/50 text-blue-200';
  el.className = `pointer-events-auto app-card px-4 py-3 text-xs font-semibold border ${accent} shadow-xl transition-all duration-300`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.textContent = message;
  container.appendChild(el);
  while (container.children.length > 3) container.firstElementChild.remove();
  setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, type === 'error' ? 4500 : 2800);
}

/* ---------- Back button (Android calls this; false means "close the app") ---------- */
window.sgBack = () => {
  if (closeModal()) return true;
  if (state.route === 'subjectDetail') { const s = db.subjects.find(x => x.id === state.selectedSubjectId); navigateTo(s ? 'examDetail' : 'exams', s ? { examId: s.examId } : {}); return true; }
  if (state.route === 'examDetail') { navigateTo('exams'); return true; }
  if (state.route !== 'home') { navigateTo('home'); return true; }
  return false;
};
/** Android calls this when the app comes back to the screen, e.g. after a timer notification. */
window.sgResume = () => {
  if (pomodoro.running && Date.now() >= pomodoro.endsAt) completePomodoroSession(pomodoro.endsAt);
  if (state.plannerDate < todayISO() && state.route !== 'planner') state.plannerDate = todayISO();
  if (!document.getElementById('modalBackdrop').classList.contains('flex')) renderCurrentRoute();
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') window.sgResume(); });

/* ---------- Live countdown ---------- */
setInterval(() => {
  const hero = document.getElementById('heroCountdown');
  if (!hero) return;
  const cd = getCountdownParts(hero.dataset.target);
  const set = (k, v) => { const el = hero.querySelector(`[data-cd="${k}"]`); if (el && el.textContent !== v) el.textContent = v; };
  set('days', n(cd.days)); set('hours', pad2(cd.hours)); set('minutes', pad2(cd.minutes)); set('seconds', pad2(cd.seconds));
}, 1000);

/* ---------- Start ---------- */
function boot() {
  applyTheme();
  applyLanguage();
  restoreTimer();
  updateNavActiveState();
  renderCurrentRoute();
  updatePomodoroUI();
  syncReminder(false);
  const bar = document.getElementById('splashBar');
  const splash = document.getElementById('splashScreen');
  setTimeout(() => { if (bar) bar.style.width = '100%'; }, 60);
  setTimeout(() => { if (splash) { splash.style.opacity = '0'; setTimeout(() => splash.remove(), 400); } }, 450);
  window.__sgReady = true;
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
