const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const site = path.join(__dirname, '..', 'site');
const script = fs.readFileSync(path.join(site, 'assets/credit.js'), 'utf8');
const deadline = id => Date.parse(script.match(new RegExp(`\\['${id}', '([^']+)'\\]`))[1]);
const credit = deadline('temporary-credit');
const ict = deadline('ict-inspiration');

// Runs credit.js with a fake clock; returns the two notes and the scheduled timers.
function run(now) {
  const notes = {'temporary-credit': {hidden: false}, 'ict-inspiration': {hidden: false}};
  const timers = [], events = {};
  class Clock extends Date { static now() { return now.value; } }
  vm.runInNewContext(script, {
    document: {getElementById: id => notes[id], addEventListener: (name, fn) => { (events[name] ||= []).push(fn); }},
    window: {addEventListener: (name, fn) => { (events[name] ||= []).push(fn); }},
    Date: Clock, clearTimeout: () => {}, setTimeout: (fn, ms) => { timers.push([fn, ms]); },
  });
  return {notes, timers, events};
}

test('every page shows both footer notes by default and loads the independent credit script', () => {
  for (const name of fs.readdirSync(site).filter(name => name.endsWith('.html') && name !== 'googleb7da7b15e33059e0.html' && name !== 'night.html')) {
    const html = fs.readFileSync(path.join(site, name), 'utf8');
    assert.equal((html.match(/id="temporary-credit"/g) || []).length, 1, name);
    assert.match(html, /<p class="temporary-credit" id="temporary-credit">Made by <strong><a href="mahadin\.html">Mahadin<\/a> &amp; Morshed<\/strong><\/p>/);
    assert.match(html, /<p class="ict-inspiration" id="ict-inspiration">ICT চতুর্থ অধ্যায় থেকে অনুপ্রাণিত হয়ে বানানো<\/p>/, name);
    assert.match(html, /src="assets\/credit\.js\?v=20261207"/);
  }
});

test('Made by is back for seven months from 7 December 2026 and the ICT line lasts one month', () => {
  assert.equal(new Date(credit).toISOString(), '2027-07-07T17:18:00.000Z');
  const start = new Date('2026-12-07T17:18:00Z'); start.setUTCMonth(start.getUTCMonth() + 7);
  assert.equal(credit, start.getTime());
  assert.equal(new Date(ict).toISOString(), '2026-12-19T12:43:22.000Z');
});

test('each note is visible before its deadline and hides exactly at it', () => {
  assert.ok(ict < credit, 'the ICT line now ends before the returned credit');
  const now = {value: ict - 1000};
  const {notes, timers, events} = run(now);
  assert.equal(notes['temporary-credit'].hidden, false);
  assert.equal(notes['ict-inspiration'].hidden, false);
  now.value = ict;
  for (const fn of events.focus) fn();
  assert.equal(notes['ict-inspiration'].hidden, true);
  assert.equal(notes['temporary-credit'].hidden, false, 'credit outlives the ICT line');
  now.value = credit - 1;
  for (const fn of events.focus) fn();
  assert.equal(notes['temporary-credit'].hidden, false);
  now.value = credit;
  for (const fn of events.visibilitychange) fn();
  assert.equal(notes['temporary-credit'].hidden, true);
  assert.ok(timers.every(([, ms]) => ms <= 2147483647), 'long waits are split into valid timer delays');
});

test('notes are hidden when first opened after their deadlines', () => {
  const {notes, timers} = run({value: Math.max(credit, ict) + 1000});
  assert.equal(notes['temporary-credit'].hidden, true);
  assert.equal(notes['ict-inspiration'].hidden, true);
  assert.equal(timers.length, 0, 'nothing scheduled after expiry');
});

test('Mahadin has his own page with photo, name, contribution, class and group', () => {
  const html = fs.readFileSync(path.join(site, 'mahadin.html'), 'utf8');
  assert.match(html, /<img class="profile-photo" src="assets\/mahadin-v2-480\.webp"[^>]*width="480" height="720" alt="Mahadin-এর ছবি">/);
  const after = html.slice(html.indexOf('profile-photo'));
  assert.ok(after.indexOf('>Mahadin</h1>') > 0, 'name below the photo');
  for (const s of ['অবদান</dt><dd lang="en">Concept &amp; Information', 'শ্রেণি</dt><dd><span lang="en">Class 12</span>', 'বিভাগ</dt><dd>মানবিক']) assert.ok(html.includes(s), s);
  for (const f of ['assets/mahadin-v2-480.webp', 'assets/mahadin-v2-900.webp', 'assets/profile.css']) assert.ok(fs.existsSync(path.join(site, f)), f);
  assert.match(fs.readFileSync(path.join(site, 'sitemap.xml'), 'utf8'), /hsc2027\.de5\.net\/mahadin</);
});
