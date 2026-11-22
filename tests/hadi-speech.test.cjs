// The uploaded speech video: safe file name, a page that streams it online only, and a home-page link.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const site = path.join(__dirname, '..', 'site');
const read = f => fs.readFileSync(path.join(site, f), 'utf8');

test('the speech video is a real MP4 with a safe name, streamed online and left out of the offline app', () => {
  const video = fs.readFileSync(path.join(site, 'assets/hadis-special-speech.mp4'));
  assert.ok(video.length > 1_000_000, 'not an empty or failed upload');
  assert.equal(video.subarray(4, 8).toString('latin1'), 'ftyp', 'MP4 container');
  for (const f of fs.readdirSync(path.join(site, 'assets'))) assert.match(f, /^[A-Za-z0-9_.-]+$/, `${f}: safe file name`);
  const manifest = JSON.parse(read('offline-manifest.json')).files.map(f => f.path);
  assert.ok(!manifest.some(p => p.endsWith('.mp4')), 'the 9 MB video is not copied into the offline app');
  assert.ok(manifest.includes('hadi-speech.html') && manifest.includes('assets/hadis-special-speech-poster.webp'));
});

test('the page plays the video only when asked and does not publish an unchecked transcript', () => {
  const page = read('hadi-speech.html');
  assert.match(page, /<video controls playsinline preload="none" width="720" height="720" poster="assets\/hadis-special-speech-poster\.webp"/);
  assert.match(page, /<source src="assets\/hadis-special-speech\.mp4" type="video\/mp4">/);
  assert.match(page, /অফলাইন অ্যাপে এটি সংরক্ষিত থাকে না/);
  assert.match(page, /<div class="crumbs"><a href="index\.html">হোম<\/a><span class="sep">›<\/span><span class="cur">হাদির বিশেষ বক্তব্য<\/span><\/div>/);
  assert.match(page, /লিখিত রূপ যাচাই করে শিগগিরই এখানে যোগ করা হবে/);
  assert.match(read('index.html'), /<a class="dabi-teaser" data-motion="bob" href="hadi-speech\.html">.*<strong>হাদির বিশেষ বক্তব্য<\/strong>/);
});
