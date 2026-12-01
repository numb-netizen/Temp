const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const site = path.join(__dirname, '..', 'site');
const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(site, 'assets/app.js'), 'utf8');
const script = app.slice(app.indexOf('/* ---------- COLLEGE NOTICE'));

// Runs the notice block against the row parsed from the real markup, with a fake clock.
function setup(time) {
  const [, start, end] = html.match(/<div class="meet-row notice-row" data-start="([^"]+)" data-end="([^"]+)">/);
  const status = {textContent: ''};
  const row = {dataset: {start, end}, querySelector: sel => sel === '.meet-status' ? status : null};
  let now = Date.parse(time), tick;
  class Clock extends Date { static now() { return now; } }
  vm.runInNewContext(script, {
    document: {querySelector: sel => sel === '#college-notice' ? {querySelector: s => s === '.notice-row' ? row : null} : null},
    Date: Clock, bn: String, setInterval: fn => { tick = fn; },
  });
  return {row, status, at: t => { now = Date.parse(t); tick(); }};
}

test('the finished parents meeting notice is replaced by the class closure notice in the same place', () => {
  assert.doesNotMatch(html, /parents-meeting|অভিভাবক সমাবেশ-২০২৬|meet-done|০২ নং হলরুম/);
  for (const f of ['routine.html', 'college-routine.html']) {
    const page = fs.readFileSync(path.join(site, f), 'utf8');
    assert.doesNotMatch(page, /parents-meeting|অভিভাবক সমাবেশ-২০২৬/, f);
    assert.ok(page.includes('href="index.html#college-notice"'), f);
  }
  assert.doesNotMatch(app, /PARENTS' MEETING|updateMeeting/);
  assert.ok(!fs.existsSync(path.join(site, 'assets/parents-meeting-notice-2026-800.webp')));
  const structure = html.indexOf('<!-- TREE STRUCTURE -->'), notice = html.indexOf('id="college-notice"');
  assert.ok(notice > html.indexOf('href="hadi-speech.html"') && notice < structure, 'same place as the old notice');
  for (const text of ['কলেজ বিজ্ঞপ্তি · ৩০ নভেম্বর ২০২৬', 'পাঠদান ও শ্রেণি কার্যক্রম <span class="grad">বন্ধ</span>',
    'উচ্চ মাধ্যমিক সার্টিফিকেট (সাপ্লিমেন্টারি) পরীক্ষা', '০১/১২/২০২৬ইং হতে ০৮/১২/২০২৬ইং',
    'সরকারি ছুটির দিন ছাড়া অফিসের সব কাজ যথারীতি চালু থাকবে', 'প্রফেসর মোঃ আব্দুল মান্নান চৌধুরী', '১ থেকে ১৫ ডিসেম্বর'])
    assert.ok(html.includes(text), text);
});

test('the notice hides itself when classes resume on 9 December (Bangladesh time)', () => {
  assert.match(html, /id="college-notice"[^>]*data-expires="2026-12-09T00:00:00\+06:00"/);
  assert.match(app, /function hideExpired\(\)/);
  assert.equal(new Date('2026-12-09T00:00:00+06:00').toISOString(), '2026-12-08T18:00:00.000Z');
});

test('the original notice image is shown with a source label and is available offline', () => {
  assert.match(html, /<a href="assets\/class-closure-notice-2026-12\.jpg" target="_blank" rel="noopener"><img src="assets\/class-closure-notice-2026-12-600\.webp" srcset="assets\/class-closure-notice-2026-12-600\.webp 600w, assets\/class-closure-notice-2026-12\.jpg 998w" sizes="[^"]+" width="998" height="1422" loading="lazy" decoding="async" alt="[^"]*১ থেকে ৮ ডিসেম্বর[^"]*">/);
  assert.ok(fs.statSync(path.join(site, 'assets/class-closure-notice-2026-12-600.webp')).size < 60 * 1024);
  assert.ok(fs.statSync(path.join(site, 'assets/class-closure-notice-2026-12.jpg')).size < 200 * 1024, 'light for phones');
  assert.match(html, /<figcaption>📖 এখান থেকে নেওয়া — কলেজের মূল বিজ্ঞপ্তি/);
  const manifest = JSON.parse(fs.readFileSync(path.join(site, 'offline-manifest.json'), 'utf8'));
  assert.ok(manifest.files.some(x => x.path === 'assets/class-closure-notice-2026-12.jpg'));
  assert.ok(!manifest.files.some(x => x.path === 'assets/parents-meeting-notice-2026-800.webp'));
});

test('the status counts down to the closure, counts the closed days, then says classes are back', () => {
  const page = setup('2026-11-30T20:00:00+06:00');
  assert.equal(page.status.textContent, 'আর 1 দিন পর শুরু');
  assert.equal(page.row.dataset.state, 'soon');
  page.at('2026-12-01T09:00:00+06:00');
  assert.equal(page.status.textContent, 'চলছে · আজসহ আর 8 দিন');
  assert.equal(page.row.dataset.state, 'today');
  page.at('2026-12-07T23:59:00+06:00');
  assert.equal(page.status.textContent, 'চলছে · আজসহ আর 2 দিন');
  page.at('2026-12-08T00:01:00+06:00');
  assert.equal(page.status.textContent, 'আজ শেষ দিন · কাল থেকে ক্লাস');
  page.at('2026-12-09T00:00:00+06:00');
  assert.equal(page.status.textContent, '✓ বন্ধ শেষ, ক্লাস যথারীতি চলবে');
  assert.equal(page.row.dataset.state, 'done');
});
