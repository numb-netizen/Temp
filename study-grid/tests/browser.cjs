#!/usr/bin/env node
// End-to-end check of the offline web app in a real Chromium, with every network request blocked.
// Usage: CHROME=/path/to/chrome node study-grid/tests/browser.cjs [screenshot-dir]
// Needs playwright-core (PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core, default: require resolution).
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');

const pw = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const root = path.join(__dirname, '..', 'web');
const shots = process.argv[2] || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

async function launch() {
  if (process.env.SPARTICUZ) {
    const chromium = require(process.env.SPARTICUZ);
    return pw.chromium.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
  }
  return pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
}

async function openApp(context, problems) {
  const page = await context.newPage();
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  await page.goto('https://appassets.androidplatform.net/index.html');
  await page.waitForFunction(() => window.__sgReady === true);
  await page.waitForSelector('#splashScreen', { state: 'detached' });
  return page;
}

(async () => {
  const browser = await launch();
  const context = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, acceptDownloads: true });
  const external = [];
  const problems = [];
  // Same origin the Android app serves the bundled files from (AssetServer.java). Anything else is a network request and fails the test.
  await context.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.hostname !== 'appassets.androidplatform.net') {
      if (!u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) external.push(u.href);
      return route.abort();
    }
    const file = path.join(root, decodeURIComponent(u.pathname));
    if (!file.startsWith(root) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ path: file, contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
  });
  const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png'), fullPage: false }); };
  let page = await openApp(context, problems);
  const step = async (name, fn) => { await fn(); console.log('ok -', name); };

  await step('first start is Bangla, no horizontal scroll at 360px', async () => {
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'bn');
    await page.getByText('StudyGrid-এ স্বাগতম!').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'page wider than screen');
    await shot(page, '01-home-empty');
  });

  await step('bundled fonts load (Bangla + Latin)', async () => {
    await page.evaluate(() => document.fonts.ready);
    const loaded = await page.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '')));
    assert.ok(loaded.includes('Hind Siliguri'), 'Hind Siliguri not loaded');
  });

  await step('HSC 2027 setup adds group subjects with tracker chapters', async () => {
    await page.getByRole('button', { name: /HSC 2027 সাজিয়ে নাও/ }).first().click();
    await page.locator('label', { hasText: 'ব্যবসায় শিক্ষা' }).click();
    await shot(page, '02-hsc-setup');
    await page.locator('#modalContent button[type=submit]').click();
    await page.getByText(/বিষয় \(৯\)/).waitFor();
    const db = await page.evaluate(() => JSON.parse(localStorage.getItem('studygrid_db_v1')));
    assert.equal(db.exams.length, 1);
    assert.equal(db.exams[0].hscKey, 'hsc2027');
    assert.equal(db.subjects.length, 9);
    assert.deepEqual(db.subjects.map(s => s.hscKey).sort(), ['accounting', 'bangla', 'bangla-2', 'business', 'english', 'english-2', 'finance', 'ict', 'marketing']);
    const expected = await page.evaluate(() => window.SG_HSC.subjects.filter(s => ['accounting', 'bangla', 'bangla-2', 'business', 'english', 'english-2', 'finance', 'ict', 'marketing'].includes(s.id)).reduce((a, s) => a + s.chapters.length, 0));
    assert.equal(db.chapters.length, expected);
    await shot(page, '03-exam');
  });

  await step('running setup again adds nothing twice', async () => {
    await page.getByRole('button', { name: /HSC বিষয় যোগ/ }).click();
    await page.locator('label', { hasText: 'ব্যবসায় শিক্ষা' }).click();
    await page.locator('#modalContent button[type=submit]').click();
    const db = await page.evaluate(() => JSON.parse(localStorage.getItem('studygrid_db_v1')));
    assert.equal(db.subjects.length, 9);
    assert.equal(db.exams.length, 1);
  });

  await step('tick a chapter and a sub-topic, add a note', async () => {
    await page.getByRole('button', { name: /বাংলা ১ম পত্র/ }).first().click();
    await page.getByText('অপরিচিতা').first().waitFor();
    await page.locator('[data-change="toggleChapter"]').first().check();
    await page.locator('[data-act="openNotesModal"]').first().click();
    await page.fill('#noteContentInput', "<img src=x onerror=alert(1)> হৈমন্তী ' \" & নোট");
    await page.fill('#noteLinksInput', 'javascript:alert(1), https://example.com/a');
    await page.locator('#modalContent button[type=submit]').click();
    const db = await page.evaluate(() => JSON.parse(localStorage.getItem('studygrid_db_v1')));
    assert.equal(db.chapters.filter(c => c.completed).length, 1);
    assert.equal(db.notes.length, 1);
    assert.deepEqual(db.notes[0].links, ['https://example.com/a']);
    assert.equal(await page.locator('img[src="x"]').count(), 0);
    await shot(page, '04-subject');
    const english2 = await page.evaluate(() => {
      const d = JSON.parse(localStorage.getItem('studygrid_db_v1'));
      const s = d.subjects.find(x => x.hscKey === 'english-2');
      return d.chapters.filter(c => c.subjectId === s.id).map(c => c.subTopics.length);
    });
    assert.equal(english2.length, 6);
    assert.ok(english2.every(n => n > 0));
  });

  await step('search finds the note text safely', async () => {
    await page.locator('[data-act="openSearch"]').click();
    await page.fill('#globalSearchInput', 'হৈমন্তী');
    await page.locator('#globalSearchResults button').first().waitFor();
    assert.equal(await page.locator('#globalSearchResults img').count(), 0);
    await page.keyboard.press('Escape');
  });

  await step('daily repeating goal is ticked per day', async () => {
    await page.locator('.nav-btn[data-route="planner"]').click();
    await page.locator('[data-act="openGoalModal"]').first().click();
    await page.fill('#goalTitleInput', '৩০টি MCQ');
    await page.check('#goalRepeatInput');
    await page.locator('#modalContent button[type=submit]').click();
    await page.locator('[data-change="toggleGoal"]').first().check();
    const tomorrow = await page.evaluate(() => addDays(todayISO(), 1));
    await page.locator('input[type=date][data-change="setPlannerDate"]').fill(tomorrow);
    await page.locator('input[type=date][data-change="setPlannerDate"]').dispatchEvent('change');
    assert.equal(await page.locator('[data-change="toggleGoal"]').first().isChecked(), false, 'repeat goal should be open tomorrow');
  });

  await step('pomodoro uses timestamps and logs time even when the app was closed', async () => {
    await page.locator('#pomoChapter').selectOption({ index: 1 });
    await page.locator('#pomoStartBtn').click();
    await page.waitForTimeout(1300);
    const shown = await page.textContent('#pomoDisplay');
    assert.match(shown, /^২৪:[০-৯]{2}$/);
    assert.equal(await page.isVisible('#miniTimerPill'), true);
    await shot(page, '05-timer');
    // Pretend the phone slept: move the end time into the past, then reopen the app.
    await page.evaluate(() => {
      const t = JSON.parse(localStorage.getItem('studygrid_timer_v1'));
      t.endsAt = Date.now() - 5 * 60 * 1000;
      localStorage.setItem('studygrid_timer_v1', JSON.stringify(t));
    });
    await page.close();
    page = await openApp(context, problems);
    const db = await page.evaluate(() => JSON.parse(localStorage.getItem('studygrid_db_v1')));
    assert.equal(db.studySessions.length, 1);
    assert.equal(db.studySessions[0].minutes, 25);
    assert.ok(db.studySessions[0].chapterId, 'session linked to chapter');
    const timer = await page.evaluate(() => JSON.parse(localStorage.getItem('studygrid_timer_v1')));
    assert.equal(timer.mode, 'short');
    assert.equal(timer.running, false);
  });

  await step('manual minutes and statistics with charts', async () => {
    await page.locator('[data-act="openQuickAdd"]').click();
    await page.locator('#modalContent [data-act="openManualModal"]').click();
    await page.fill('#manualMinutes', '40');
    await page.locator('#modalContent button[type=submit]').click();
    await page.locator('.nav-btn[data-route="stats"]').click();
    await page.waitForTimeout(300);
    await page.getByText('১ ঘ. ৫ মি.').first().waitFor();
    const painted = () => page.evaluate(() => ['syllabusPieCanvas', 'weeklyBarCanvas', 'activityLineCanvas'].map(id => {
      const c = document.getElementById(id);
      if (!c || !c.width) return 0;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
      return n;
    }));
    let counts = [];
    for (let i = 0; i < 25 && !(counts.length && counts.every(n => n > 200)); i++) { await page.waitForTimeout(200); counts = await painted(); }
    assert.ok(counts.every(n => n > 200), 'charts drawn: ' + counts + ' ' + problems.join('; '));
    await shot(page, '06-stats');
  });

  await step('switch to English and light theme', async () => {
    await page.locator('.nav-btn[data-route="settings"]').click();
    await page.locator('[data-act="setLang"][data-lang="en"]').click();
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
    await page.getByText('Settings & Data Vault').waitFor();
    await page.locator('[data-act="toggleTheme"]').click();
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains('light-theme')));
    await shot(page, '07-settings-en-light');
    await page.locator('.nav-btn[data-route="home"]').click();
    await page.getByText('Overall Syllabus').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await shot(page, '08-home-en-light');
  });

  let backupPath;
  await step('export backup file', async () => {
    await page.locator('.nav-btn[data-route="settings"]').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-act="exportBackup"]').click()]);
    backupPath = path.join(require('os').tmpdir(), 'sg-backup-test.json');
    await download.saveAs(backupPath);
    const json = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert.equal(json.app, 'StudyGrid');
    assert.equal(json.data.subjects.length, 9);
  });

  await step('reset, then restore from backup', async () => {
    await page.locator('[data-act="confirmResetAllData"]').click();
    await page.locator('[data-act="resetAllData"]').click();
    let db = await page.evaluate(() => JSON.parse(localStorage.getItem('studygrid_db_v1')));
    assert.equal(db.subjects.length, 0);
    assert.equal(db.preferences.lang, 'en', 'language survives reset');
    await page.locator('.nav-btn[data-route="settings"]').click();
    await page.setInputFiles('#backupFileInput', backupPath);
    await page.locator('[data-act="confirmImport"]').click();
    db = await page.evaluate(() => JSON.parse(localStorage.getItem('studygrid_db_v1')));
    assert.equal(db.subjects.length, 9);
    assert.equal(db.studySessions.length, 2);
  });

  await step('old Study-Grid Pro backup imports; bad file is refused', async () => {
    const old = { app: 'StudyGrid', version: '1.0.0', data: {
      exams: [{ id: 'exam_1', name: 'Test <b>exam</b>', date: '2026-12-20T10:00:00.000Z', description: '', priority: 'High', createdAt: '2026-11-01T00:00:00.000Z' }],
      subjects: [{ id: 'sub_1', examId: 'exam_1', name: 'Physics', color: 'red;background:url(x)', lastAccessed: '' }, { id: 'bad id"', examId: 'exam_1', name: 'x', color: '#FFFFFF' }],
      chapters: [{ id: 'ch_1', subjectId: 'sub_1', title: 'Vectors', completed: true, priority: 'High', estimatedMinutes: 60, actualMinutes: 10, revisionStatus: 'Mastered', subTopics: [{ id: 'st_1', title: 'Dot', done: true }] }],
      notes: [{ id: 'n1', chapterId: 'ch_1', content: 'hi', links: ['javascript:alert(1)'], imageData: 'data:text/html;base64,PHNjcmlwdD4=' }],
      dailyGoals: [{ id: 'g1', title: 'Daily', date: '2026-11-01', targetMinutes: 30, completed: true, repeatDaily: true }],
      studySessions: [{ id: 's1', date: '2026-11-02', minutes: 25, subjectName: 'Physics', type: 'Pomodoro' }],
      preferences: { studentName: 'Rafi', theme: 'dark' }
    } };
    const file = path.join(require('os').tmpdir(), 'sg-old.json');
    fs.writeFileSync(file, JSON.stringify(old));
    await page.setInputFiles('#backupFileInput', file);
    await page.locator('[data-act="confirmImport"]').click();
    const db = await page.evaluate(() => JSON.parse(localStorage.getItem('studygrid_db_v1')));
    assert.equal(db.subjects.length, 1);
    assert.equal(db.subjects[0].color, '#3B82F6');
    assert.deepEqual(db.notes[0].links, []);
    assert.equal(db.notes[0].imageData, '');
    assert.deepEqual(db.dailyGoals[0].doneDates, ['2026-11-01']);
    assert.equal(db.preferences.lang, 'bn', 'old backups have no language: Bangla');
    assert.equal(await page.locator('b', { hasText: 'exam' }).count(), 0);
    fs.writeFileSync(file, '{"hello": 1}');
    await page.setInputFiles('#backupFileInput', file);
    await page.locator('#toastContainer [role=alert]').waitFor();
    assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('studygrid_db_v1')))).subjects.length, 1);
  });

  await step('Android back button walks back to home, then lets the app close', async () => {
    await page.locator('.nav-btn[data-route="exams"]').click();
    await page.locator('[data-act="openExam"]').first().click();
    await page.locator('[data-act="openSubject"]').first().click();
    const steps = [];
    for (let i = 0; i < 4; i++) steps.push(await page.evaluate(() => window.sgBack()));
    assert.deepEqual(steps, [true, true, true, false]);
  });

  await step('Android bridge: timer alarm, reminder, theme and backup go through StudyGridAndroid', async () => {
    const bridged = await browser.newContext({ viewport: { width: 360, height: 760 } });
    await bridged.route('**/*', async route => {
      const u = new URL(route.request().url());
      if (u.hostname !== 'appassets.androidplatform.net') { external.push(u.href); return route.abort(); }
      const file = path.join(root, decodeURIComponent(u.pathname));
      if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ path: file, contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
    });
    // Same method names and argument types as AndroidBridge.java.
    await bridged.addInitScript(() => {
      window.__calls = [];
      const log = name => (...args) => { window.__calls.push([name, ...args]); };
      window.StudyGridAndroid = {
        version: () => '1.0.0-test', saveFile: log('saveFile'), vibrate: log('vibrate'), requestNotifications: log('requestNotifications'),
        scheduleTimerAlarm: log('scheduleTimerAlarm'), cancelTimerAlarm: log('cancelTimerAlarm'), setDailyReminder: log('setDailyReminder'), setDarkTheme: log('setDarkTheme')
      };
    });
    const p = await openApp(bridged, problems);
    await p.locator('.nav-btn[data-route="planner"]').click();
    await p.locator('#pomoStartBtn').click();
    await p.locator('#pomoPauseBtn').click();
    await p.locator('.nav-btn[data-route="settings"]').click();
    await p.getByText('১.০.০-test').waitFor();
    await p.locator('#prefReminder').check();
    await p.locator('[data-act="toggleTheme"]').click();
    await p.locator('[data-act="exportBackup"]').click();
    const calls = await p.evaluate(() => window.__calls);
    const names = calls.map(c => c[0]);
    for (const n of ['setDarkTheme', 'setDailyReminder', 'requestNotifications', 'scheduleTimerAlarm', 'cancelTimerAlarm', 'saveFile']) assert.ok(names.includes(n), 'missing bridge call ' + n);
    const alarm = calls.find(c => c[0] === 'scheduleTimerAlarm');
    assert.equal(typeof alarm[1], 'number');
    assert.ok(alarm[1] > Date.now() + 20 * 60 * 1000);
    const reminder = calls.filter(c => c[0] === 'setDailyReminder').pop();
    assert.deepEqual(reminder.slice(1, 3), [true, '19:00']);
    assert.ok(calls.every(c => c.slice(1).every(a => ['string', 'number', 'boolean'].includes(typeof a))), 'only simple types cross the bridge');
    const save = calls.find(c => c[0] === 'saveFile');
    assert.match(save[1], /^StudyGrid_Backup_\d{4}-\d{2}-\d{2}\.json$/);
    assert.equal(JSON.parse(save[2]).app, 'StudyGrid');
    assert.deepEqual(calls.filter(c => c[0] === 'setDarkTheme').map(c => c[1]).slice(-1), [false]);
    // The context closes with the browser (closing it early kills single-process test Chromium builds).
  });

  await browser.close();
  assert.deepEqual(external, [], 'network requests were made');
  assert.deepEqual(problems, [], 'page errors');
  console.log('All browser checks passed, 0 network requests.');
})().catch(err => { console.error(err); process.exit(1); });
