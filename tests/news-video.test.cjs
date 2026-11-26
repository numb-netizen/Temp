// A Facebook news video shown for a few days on the home page and the speech page, then hidden automatically.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const site = path.join(__dirname, '..', 'site');
const read = f => fs.readFileSync(path.join(site, f), 'utf8');
const FB = 'https://www.facebook.com/share/v/1ABMVAxpP6/';

test('the news video links open Facebook in a new tab and carry the same expiry', () => {
  for (const f of ['index.html', 'hadi-speech.html']) {
    const html = read(f);
    const m = new RegExp(`data-expires="([^"]+)"[^>]*>[\\s\\S]*?<a [^>]*href="${FB.replace(/[./]/g, '\\$&')}" target="_blank" rel="noopener noreferrer"`).exec(html);
    assert.ok(m, f);
    assert.equal(m[1], '2026-11-27T00:00:00+06:00', `${f}: shown 24–26 November (Bangladesh time)`);
    assert.match(html, /মার্কেট ডিমান্ড নেই, এমন সাবজেক্টের রিপোর্ট নিচ্ছি: শিক্ষামন্ত্রী/);
  }
});

test('app.js hides expired items, and every page loads the updated app.js', () => {
  const js = read('assets/app.js');
  assert.match(js, /document\.querySelectorAll\("\[data-expires\]"\)/);
  assert.match(js, /Date\.now\(\) >= end\) el\.hidden = true/);
  for (const f of fs.readdirSync(site).filter(n => n.endsWith('.html'))) {
    const v = /assets\/app\.js\?v=([^"]+)"/.exec(read(f));
    if (v) assert.equal(v[1], '20261126-clean-url', `${f}: no stale cached app.js without the expiry and clean-address code`);
  }
});
