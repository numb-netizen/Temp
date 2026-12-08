const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const site = path.join(__dirname, '..', 'site');
const read = name => fs.readFileSync(path.join(site, name), 'utf8');
const live = require('../site/assets/live.js');

// A tiny DOM: enough for live.js to build notices and links with createElement/textContent.
function fakeDocument() {
  function node(tag) {
    const n = {tag, children: [], attrs: {}, className: '', hidden: false, _text: '',
      appendChild(c) { this.children.push(c); return c; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      get firstChild() { return this.children[0] || null; },
      set textContent(v) { this._text = String(v); this.children = []; },
      get textContent() { return this._text + this.children.map(c => c.textContent).join(''); },
      querySelector(sel) { return sel === '[data-live-list]' ? list : null; }};
    return n;
  }
  const list = node('div'), notices = node('section'), links = node('div');
  notices.hidden = links.hidden = true;
  const doc = {createElement: node, createTextNode: t => ({textContent: String(t)}),
    getElementById: id => ({liveNotices: notices, liveLinks: links})[id] || null};
  return {doc, notices, list, links};
}
const html = n => JSON.stringify(n, (k, v) => (k === 'children' || k === 'attrs' || k === 'tag' || k === '_text' || k === 'className' || typeof v !== 'function' ? v : undefined));

test('night (admin) page lives at an unlisted address, the old /admin is gone, and it is private: noindex, no analytics, not in the sitemap, and loads only the admin script', () => {
  const page = read('night.html');
  assert.match(page, /<meta name="robots" content="noindex, nofollow">/);
  assert.doesNotMatch(page, /clarity\.ms|app-context\.js/);
  assert.match(page, /<script src="assets\/night\.js\?v=2"><\/script>/);
  assert.doesNotMatch(read('sitemap.xml'), /\/(admin|night)</);
  assert.equal(fs.existsSync(path.join(site, 'admin.html')), false, 'old /admin address removed');
  assert.doesNotMatch(read('robots.txt'), /night|admin/i, 'robots.txt must not reveal the panel address');
  for (const name of fs.readdirSync(site).filter(n => n.endsWith('.html') && n !== 'night.html')) assert.doesNotMatch(read(name), /night\.html|href="\/?night"|admin\.html/, `${name} must not reveal the panel address`);
  assert.doesNotMatch(read('assets/live.js'), /night|admin\.html/, 'public script must not reveal the panel address');
  const listed = require('../scripts/offline-manifest.cjs').makeManifest(site).files.map(f => f.path);
  assert.doesNotMatch(read('offline-manifest.json'), /night|admin/, 'public offline list must not reveal the panel');
  assert.equal(listed.some(f => /night/.test(f)), false);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'android', 'app', 'build.gradle'), 'utf8'), /!night\.html:!night\.js:!night\.css'/, 'panel left out of the public APK');
  assert.match(page, /id="setupForm"/);
  // মেয়াদ: quick expiry chips plus a custom date/time, so admins can set how long an item shows.
  for (const d of ['0', '1', '3', '7', '15', '30', 'forever']) assert.match(page, new RegExp(`data-days="${d}"`));
  assert.match(page, /name="ends_at" type="datetime-local"/);
  assert.match(read('assets/night.js'), /function endOfDayAfter\(days\)/);
  assert.match(page, /id="loginForm"/);
});

test('admin and live scripts only carry the public key, never HTML injection or a private address', () => {
  for (const file of ['assets/night.js', 'assets/live.js']) {
    const js = read(file);
    assert.match(js, /sb_publishable_RpGFHEBdwg1-7a47ZFy07w_RYh_iZby/, file);
    assert.doesNotMatch(js, /service_role|sb_secret_|innerHTML|insertAdjacentHTML|document\.write|eval\(/, file);
    assert.doesNotMatch(js, /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[a-z]{2,}/, `${file}: no email address`);
  }
  assert.match(read('assets/night.js'), /\/functions\/v1\/admin-setup/);
});

test('links from the admin panel must be https or a page of this site', () => {
  assert.equal(live.safeUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(live.safeUrl('teachers.html'), 'teachers.html');
  assert.equal(live.safeUrl('index.html#college-notice'), 'index.html#college-notice');
  for (const bad of ['javascript:alert(1)', 'http://example.com', 'data:text/html,x', 'https://a.com/"onmouseover=x', '//evil.com', '../x.html', 'TEACHERS.HTML'])
    assert.equal(live.safeUrl(bad), '', bad);
  assert.match(live.imageUrl('notices/abc-123.webp'), /\/storage\/v1\/object\/public\/site-media\/notices\/abc-123\.webp$/);
  assert.equal(live.imageUrl('../secret.png'), '');
});

test('only items inside their time window are shown', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const items = [
    {kind: 'notice', title: 'now'},
    {kind: 'notice', title: 'later', starts_at: '2026-12-11T00:00:00Z'},
    {kind: 'notice', title: 'over', ends_at: '2026-12-10T11:59:00Z'},
    {kind: 'notice', title: 'window', starts_at: '2026-12-09T00:00:00Z', ends_at: '2026-12-12T00:00:00Z'},
    {kind: 'other', title: 'unknown kind'},
    {kind: 'link', title: '   '}
  ];
  assert.deepEqual(live.clean(items, now).map(i => i.title), ['now', 'window']);
  assert.deepEqual(live.clean(null, now), []);
});

test('notices and links render as text; scrolling lines replace the default words', () => {
  const {doc, notices, list, links} = fakeDocument();
  let words = null;
  const evil = '<img src=x onerror=alert(1)>';
  live.render(doc, [
    {kind: 'notice', title: evil, body: 'প্রথম লাইন\nদ্বিতীয় লাইন\n\nনতুন অনুচ্ছেদ', url: 'javascript:alert(1)', image_path: 'notices/a1.webp', created_at: '2026-12-08T04:00:00Z'},
    {kind: 'marquee', title: 'ক্লাস শুরু ১০ ডিসেম্বর'},
    {kind: 'link', title: 'ভর্তি', url: 'https://example.com', icon: '🎓'},
    {kind: 'link', title: 'bad link', url: 'javascript:x'}
  ], w => { words = w; });
  assert.equal(notices.hidden, false);
  assert.equal(list.children.length, 1);
  const card = list.children[0];
  assert.match(card.className, /has-figure/);
  assert.ok(card.textContent.includes(evil), 'title kept as plain text');
  assert.doesNotMatch(html(card), /"href":"javascript/, 'unsafe link dropped');
  assert.equal(card.children[0].children.filter(c => c.tag === 'p').length, 2, 'blank line starts a new paragraph');
  assert.deepEqual(words, ['ক্লাস শুরু ১০ ডিসেম্বর']);
  assert.equal(links.hidden, false);
  assert.equal(links.children.length, 1, 'link without a safe URL is skipped');
  const a = links.children[0].children[0];
  assert.equal(a.attrs.href, 'https://example.com');
  assert.equal(a.attrs.rel, 'noopener noreferrer');

  const empty = fakeDocument();
  live.render(empty.doc, [], w => { words = w; });
  assert.equal(empty.notices.hidden, true);
  assert.equal(empty.links.hidden, true);
  assert.deepEqual(words, [], 'no admin lines → page falls back to its default words');
});

test('home page has hidden live slots and builds the marquee without innerHTML', () => {
  const home = read('index.html');
  assert.match(home, /<section class="live-notices" id="liveNotices" aria-labelledby="live-notices-title" hidden>/);
  assert.match(home, /<div id="liveLinks" hidden><\/div>/);
  assert.match(home, /<script src="assets\/live\.js\?v=2" defer><\/script>/);
  assert.match(home, /<link rel="stylesheet" href="assets\/live\.css\?v=2">/);
  assert.match(home, /window\.hscSetMarquee = list => fillMarquee\(Array\.isArray\(list\) && list\.length \? list : words\);/);
  assert.doesNotMatch(home, /mq\.innerHTML/);
  const manifest = require('../scripts/offline-manifest.cjs').makeManifest(site).files.map(f => f.path);
  for (const asset of ['assets/live.js', 'assets/live.css']) assert.ok(manifest.includes(asset), asset);
});
