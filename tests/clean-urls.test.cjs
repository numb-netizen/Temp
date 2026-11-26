const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const site = path.join(__dirname, '..', 'site');
const read = name => fs.readFileSync(path.join(site, name), 'utf8');
const pages = fs.readdirSync(site).filter(n => n.endsWith('.html') && !/^google[a-f0-9]+\.html$/.test(n));

test('public addresses (canonical, share, breadcrumb data, sitemap) never end in .html', () => {
  for (const file of pages) {
    const html = read(file);
    assert.doesNotMatch(html, /https:\/\/hsc2027\.de5\.net\/[^"'\s<]*\.html/, `${file}: public URL with .html`);
    const canonical = /<link rel="canonical" href="([^"]+)">/.exec(html)?.[1];
    if (canonical) assert.equal(canonical, 'https://hsc2027.de5.net/' + (file === 'index.html' ? '' : file.slice(0, -5)), file);
  }
  assert.doesNotMatch(read('sitemap.xml'), /\.html/);
});

test('files and in-page links keep .html so the offline Android/desktop apps still find the files', () => {
  assert.match(read('index.html'), /href="tracker\.html"/);
  for (const file of ['android/app/src/main/java/bd/edu/hsc2027/LocalSiteStore.java', 'desktop/main.cjs']) {
    assert.match(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), /index\.html/);
  }
});

// Run the clean-address block of app.js in a tiny fake browser.
function run({href, userAgent = 'Mozilla/5.0', canonical = 'https://hsc2027.de5.net/tracker', links = []}) {
  const js = read('assets/app.js');
  const start = js.indexOf('(function cleanAddresses(){');
  const end = js.indexOf('})();', start) + 5;
  assert.ok(start > 0 && end > start, 'clean-address block present');
  const location = new URL(href);
  const replaced = [];
  const anchors = links.map(raw => ({raw, getAttribute: () => raw, setAttribute(_, v) { this.raw = v; }}));
  const document = {
    querySelector: s => s === 'link[rel="canonical"]' && canonical ? {href: canonical} : null,
    querySelectorAll: () => anchors,
  };
  const history = {state: null, replaceState: (_s, _t, url) => replaced.push(url)};
  vm.runInNewContext(js.slice(start, end), {document, history, window: {history}, location, navigator: {userAgent}, URL});
  return {replaced, links: anchors.map(a => a.raw)};
}

test('on the public site the address bar and links drop .html, keeping query and hash', () => {
  const r = run({href: 'https://hsc2027.de5.net/tracker.html?x=1#physics', links: ['physics.html#ch1', 'index.html', 'teachers.html?a=b', '#top', 'https://example.com/a.html', 'assets/notice.pdf']});
  assert.deepEqual(r.replaced, ['/tracker?x=1#physics']);
  assert.deepEqual(r.links, ['/physics#ch1', '/', '/teachers?a=b', '#top', 'https://example.com/a.html', 'assets/notice.pdf']);
  assert.deepEqual(run({href: 'https://hsc2027.de5.net/index.html', canonical: 'https://hsc2027.de5.net/'}).replaced, ['/']);
  assert.deepEqual(run({href: 'https://hsc2027.de5.net/tracker'}).replaced, [], 'already clean');
});

test('apps, local previews and other hosts are left untouched', () => {
  for (const opts of [
    {href: 'https://hsc2027.de5.net/tracker.html', userAgent: 'Mozilla/5.0 HSC2027App/1'},
    {href: 'hscapp://site/tracker.html'},
    {href: 'http://127.0.0.1:8765/tracker.html'},
    {href: 'https://mirror.example/tracker.html'},
    {href: 'https://hsc2027.de5.net/tracker.html', canonical: null},
  ]) {
    const r = run({...opts, links: ['physics.html']});
    assert.deepEqual(r, {replaced: [], links: ['physics.html']}, opts.href);
  }
});

test('college page carries the dated archive notes and the stipend-scam warning', () => {
  const html = read('college-info.html').normalize('NFC');
  const block = /<!-- COLLEGE ARCHIVE:START -->([\s\S]*?)<!-- COLLEGE ARCHIVE:END -->/.exec(html)[1];
  for (const text of ['১৪ এপ্রিল ২০২৬', '৩১ ডিসেম্বর ২০২৩', '৩ ফেব্রুয়ারি ২০২৬', 'চালু নোটিশ নয়', 'ব্যক্তিগত নম্বরে টাকা পাঠাবে না', 'পরীক্ষার ফলাফল',
    'https://web.archive.org/web/20260118170916/https://chugc.edu.bd/?p=984']) assert.ok(block.includes(text.normalize('NFC')), text);
  assert.ok(html.includes('id="college-contact"') && html.includes('href="#college-contact"'));
  assert.doesNotMatch(html, /আগের অনলাইন পরিচিতির সূত্র/, 'the results page is not described as the college profile');
  for (const a of block.match(/<a [^>]*target="_blank"[^>]*>/g)) assert.match(a, /rel="noopener noreferrer"/);
});
