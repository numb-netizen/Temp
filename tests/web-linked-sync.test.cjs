// Selected improvements brought over from numb-netizen/Web-Linked-Structure (the formal, web-linked copy
// of this site). Temp keeps its classic tree design: no related-page network, galaxy/motion controls,
// SVG icon sprite or new domain were imported.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const site = path.join(__dirname, '..', 'site');
const read = f => fs.readFileSync(path.join(site, f), 'utf8');
const pages = fs.readdirSync(site).filter(n => n.endsWith('.html') && read(n).includes('<main'));

test('লালসালু is labelled a novel and সিরাজউদ্দৌলা a play, on the subject page and the tracker', () => {
  for (const f of ['bangla.html', 'tracker.html']) {
    const html = read(f);
    assert.match(html, /<span class="nm">লালসালু<\/span> <span class="badge"[^>]*>উপন্যাস<\/span>/, f);
    assert.match(html, /<span class="nm">সিরাজউদ্দৌলা<\/span> <span class="badge"[^>]*>নাটক<\/span>/, f);
  }
});

test('the tracker keeps working when browser storage is blocked', () => {
  const src = read('assets/app.js');
  assert.doesNotMatch(src.replace(/try \{[^}]*\}/g, ''), /localStorage\.(getItem|setItem|removeItem)\(/, 'every storage call is guarded');
  const helpers = src.slice(src.indexOf('let trackerStorageWarned'), src.indexOf('function refreshCard'));
  const inserted = [];
  const container = {insertBefore: el => inserted.push(el)};
  const ctx = {
    localStorage: {getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('QuotaExceeded'); }, removeItem() {}},
    $: () => ({closest: () => container}),
    document: {createElement: () => ({setAttribute() {}})},
  };
  vm.runInNewContext(helpers + ';this.readProgress=readProgress;this.saveProgress=saveProgress;', ctx);
  assert.equal(ctx.readProgress('hsc2027:physics:0'), null);
  ctx.saveProgress('hsc2027:physics:0', true);
  assert.equal(inserted.length, 1, 'one notice, not one per failure');
  assert.match(inserted[0].textContent, /সংরক্ষণ করা যাচ্ছে না/);
});

test('every page has a keyboard skip link to the single main landmark', () => {
  for (const f of pages) {
    const html = read(f);
    assert.match(html, /<body[^>]*>\n<a class="skip-link" href="#main">মূল বিষয়বস্তুতে যান<\/a>/, f);
    assert.equal((html.match(/id="main"/g) || []).length, 1, f);
    assert.match(html, /<main id="main" tabindex="-1"/, f);
  }
  assert.match(read('assets/style.css'), /\.skip-link:focus\{top:12px/);
});

test('college info lists the closed main website and the eShiksa student portal without asking for passwords', () => {
  const html = read('college-info.html');
  const section = html.slice(html.indexOf('id="college-online"'), html.indexOf('</section>', html.indexOf('id="college-online"')));
  assert.match(section, /কলেজের মূল ওয়েবসাইট[\s\S]*এখন বন্ধ|এখন বন্ধ[\s\S]*কলেজের মূল ওয়েবসাইট/);
  assert.match(section, /<a class="btn btn-p portal-btn" href="https:\/\/chugc\.eshiksaems\.com\/" target="_blank" rel="noopener noreferrer">/);
  assert.match(section, /পাসওয়ার্ড নেওয়া বা সংরক্ষণ করা হয় না/);
  assert.doesNotMatch(section, /<form|<input|password=|<iframe/i);
});

test('online classes list both second papers and the civics chapter-one lesson', () => {
  const html = read('classes.html');
  for (const id of ['class-bangla-2', 'class-english-2', 'class-civics']) assert.match(html, new RegExp(`id="${id}"`));
  assert.match(html, /href="https:\/\/youtu\.be\/7PIx8szWEz4" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /href="https:\/\/www\.youtube\.com\/playlist\?list=PLrmBq0y6Fwt9jW2Z0XCyKLtAONto63uG-" target="_blank" rel="noopener noreferrer">সম্পূর্ণ বিষয়ের ওয়ান শট ক্লাস ↗<\/a>/);
});

test('study routine has a separate plan for science, humanities and business studies', () => {
  const html = read('routine.html').normalize('NFC');  // য় may be stored as য + nukta
  for (const [id, name] of [['science', 'বিজ্ঞান বিভাগ'], ['arts', 'মানবিক বিভাগ'], ['commerce', 'ব্যবসায় শিক্ষা']]) {
    assert.match(html, new RegExp(`<a class="routine-choice" id="routine-tab-${id}" href="#${id}"`));
    assert.match(html, new RegExp(`<div class="routine-plan" id="${id}" data-routine-panel`));
    assert.match(html, new RegExp(`<caption>${name.normalize('NFC')} — প্রস্তাবিত সাত দিনের পরিকল্পনা</caption>`));
  }
  assert.match(html, /কলেজের অফিসিয়াল ক্লাস রুটিন নয়/);
  assert.doesNotMatch(html, /icons\.svg|<svg/, 'classic emoji icons, no WLS sprite');
  assert.match(html, /href="college-routine\.html"/);
  assert.ok(fs.existsSync(path.join(site, 'assets/study-routines.js')));
  assert.match(read('assets/study-routines.css'), /\.study-planner \[hidden\]\{display:none!important\}/);
});

test('Bengali digits use the open-১ Noto subset with its licence, only for U+09E6–09EF', () => {
  const css = read('assets/style.css');
  assert.match(css, /@font-face\{font-family:"Bengali Numerals";src:url\("fonts\/bengali-numerals\.woff2"\)[^}]*unicode-range:U\+09E6-09EF\}/);
  assert.match(css, /body\{margin:0;font-family:"Bengali Numerals","Hind Siliguri",sans-serif;/);
  const font = fs.readFileSync(path.join(site, 'assets/fonts/bengali-numerals.woff2'));
  assert.equal(crypto.createHash('sha256').update(font).digest('hex'), '2c46f905155af5bd40a91270d113344978ded8d3f0cfe11209827c10284c4ce8');
  assert.match(read('assets/fonts/OFL-noto-sans-bengali.txt'), /SIL OPEN FONT LICENSE/i);
  assert.ok(JSON.parse(read('offline-manifest.json')).files.some(f => f.path === 'assets/fonts/bengali-numerals.woff2'));
});

test('classic design stays: no web-linked network, galaxy controls or new domain imported', () => {
  for (const f of pages) {
    const html = read(f);
    assert.doesNotMatch(html, /page-connections|galaxy-control|chugc\.cc\.cd|icons\.svg/, f);
  }
});

test('home page points to the college page for the portal instead of adding a second portal block (tree layout)', () => {
  const home = read('index.html');
  assert.match(home, /href="college-info\.html"[^>]*>[\s\S]{0,200}eShiksa পোর্টাল/);
  assert.doesNotMatch(home, /chugc\.eshiksaems\.com/);
});
