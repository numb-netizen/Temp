const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const site = path.join(__dirname, '..', 'site');
const read = n => fs.readFileSync(path.join(site, n), 'utf8').normalize('NFC');

test('pre-test result opinion page keeps the key facts, balance and student-opinion label', () => {
  const html = read('pre-test-result.html');
  for (const text of ['প্রি-টেস্টের ফলাফল: <span class="grad">দায় কার?</span>', '৬০০+', '>১৪<', '>৩০<', 'শিক্ষক সংকট', 'শ্রদ্ধেয় শিক্ষকরা',
    'কাঠগড়ায়', 'অতিরিক্ত ক্লাস (Extra Class)', 'শিক্ষার্থীদের পক্ষ থেকে লেখা মতামত, কলেজের অফিসিয়াল বক্তব্য নয়', 'কলেজের প্রকাশিত ফলাফল তালিকা দেখো',
    'href="assets/parents-meeting-notice-2026.jpg"', 'href="feedback.html"']) assert.ok(html.includes(text.normalize('NFC')), text);
  assert.match(html, /<link rel="canonical" href="https:\/\/hsc2027\.de5\.net\/pre-test-result">/);
  assert.match(html, /<meta property="og:type" content="article">/);
  assert.equal((html.match(/<h1>/g) || []).length, 1);
});

test('home page links the opinion page once', () => {
  assert.equal(read('index.html').split('href="pre-test-result.html"').length - 1, 1);
});
