const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const site = path.join(__dirname, '..', 'site');
const read = f => fs.readFileSync(path.join(site, f), 'utf8');

function storage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {get length() { return data.size; }, key: i => [...data.keys()][i] ?? null,
    getItem: k => data.has(k) ? data.get(k) : null, setItem: (k, v) => data.set(k, String(v)), data};
}
function page(localStorage) {
  const els = {}, handlers = {};
  for (const id of ['backupCode', 'backupStatus', 'backupMake', 'backupRestore'])
    els[id] = {id, value: '', textContent: '', focus() {}, select() {}, addEventListener: (t, f) => { handlers[id] = f; }};
  let reloaded = false;
  const ctx = {document: {getElementById: id => els[id], execCommand: () => true}, navigator: {}, localStorage,
    location: {reload: () => { reloaded = true; }}, setTimeout: f => f(), btoa: s => Buffer.from(s, 'binary').toString('base64'),
    atob: s => Buffer.from(s, 'base64').toString('binary'), unescape, escape, encodeURIComponent, decodeURIComponent, JSON};
  vm.runInNewContext(read('assets/progress-backup.js'), ctx);
  return {els, handlers, reloaded: () => reloaded};
}

test('tracker progress survives an app reinstall through a backup code', () => {
  const oldApp = page(storage({'hsc2027:physics:0': '1', 'hsc2027:bangla-2:3': '1', 'site:theme': 'dark', 'hsc2027:ict:1': '0'}));
  oldApp.handlers.backupMake();
  const code = oldApp.els.backupCode.value;
  assert.match(code, /^HSC27-[A-Za-z0-9+/=]+$/);
  assert.match(oldApp.els.backupStatus.textContent, /^2টি টিকের কোড কপি হয়েছে/);

  const fresh = storage();
  const newApp = page(fresh);
  newApp.els.backupCode.value = '  ' + code + '\n';
  newApp.handlers.backupRestore();
  assert.deepEqual([...fresh.data.entries()].sort(), [['hsc2027:bangla-2:3', '1'], ['hsc2027:physics:0', '1']]);
  assert.ok(newApp.reloaded());

  const bad = page(storage());
  for (const value of ['', 'hello', 'HSC27-' + Buffer.from('["x:<script>"]').toString('base64'), 'HSC27-' + Buffer.from('{"a":1}').toString('base64')]) {
    bad.els.backupCode.value = value; bad.handlers.backupRestore();
    assert.match(bad.els.backupStatus.textContent, /কোডটি ঠিক নয়/, value);
  }
});

test('backup box sits on the tracker page and the app page points to it before uninstalling', () => {
  const tracker = read('tracker.html');
  assert.match(tracker, /id="progress-backup"/);
  assert.match(tracker, /<script src="assets\/study-store\.js\?v=1"><\/script>\n<script src="assets\/progress-backup\.js\?v=2"><\/script>/);
  assert.match(read('android-app.html'), /href="tracker\.html#progress-backup"/);
});

test('Android releases are signed with the pinned persistent key, never a throwaway debug key', () => {
  const wf = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/android-release.yml'), 'utf8');
  assert.match(wf, /SIGNING_CERT_SHA256: b272f92a219ddaa5e9e3b9fc25a5a3d8544080e4bb381e0c7bbe858d301a8fc8/);
  assert.match(wf, /environment: android-signing/);
  assert.match(wf, /if: github\.ref == 'refs\/heads\/main'/);
  assert.match(wf, /grep -F "Signer #1 certificate SHA-256 digest: \$SIGNING_CERT_SHA256"/);
  assert.doesNotMatch(wf, /^\s*(push|pull_request|schedule):/m, 'manual only');
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', '.github/workflows/android.yml'), 'utf8'), /gh release create/, 'debug builds are never published');
  const gradle = fs.readFileSync(path.join(__dirname, '..', 'android/app/build.gradle'), 'utf8');
  assert.match(gradle, /versionCode 7\n\s+versionName '1\.6'/);
  assert.match(gradle, /targetSdk 36/);
  assert.match(gradle, /ignoreAssetsPattern '[^']*!\*\.mp4/);
  assert.match(wf, /VERSION_CODE: '7'/);
  // Google Play bundle signed with the same key, and the same files mirrored to GitHub Packages.
  assert.match(wf, /bundleRelease/);
  assert.match(wf, /jarsigner -keystore/);
  assert.match(wf, /\[ "\$aab_cert" = "\$SIGNING_CERT_SHA256" \]/);
  assert.match(wf, /packages: write/);
  assert.match(wf, /oras push "\$repo:\$RELEASE_TAG,latest"/);
});
