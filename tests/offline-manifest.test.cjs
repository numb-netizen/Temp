const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const {makeManifest} = require('../scripts/offline-manifest.cjs');

test('offline manifest covers actual site resources and is deterministic', () => {
  const root = path.join(__dirname, '..', 'site');
  const a = makeManifest(root), b = makeManifest(root);
  assert.deepEqual(a, b); assert.equal(a.version, 1);
  for (const p of ['index.html', 'dabi.html', 'routine.html', 'tracker.html', 'assets/style.css', 'assets/app.js', 'assets/study-logo-192.webp']) {
    const item = a.files.find(f => f.path === p); assert.ok(item, p);
    const content = fs.readFileSync(path.join(root, p));
    assert.equal(item.size, content.length); assert.equal(item.sha256, crypto.createHash('sha256').update(content).digest('hex'));
  }
  assert.ok(!a.files.some(f => f.path === 'CNAME' || f.path === 'offline-manifest.json'));
  assert.ok(!a.files.some(f => f.path === 'assets/study-logo.png'), 'web-only share image stays out of the app');
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'android/app/build.gradle'), 'utf8'), /!study-logo\.png/);
});

test('unsafe paths and symlinks are rejected', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-manifest-'));
  try {
    fs.writeFileSync(path.join(root, '.hidden'), 'x');
    assert.throws(() => makeManifest(root), /Unsafe path/);
    fs.unlinkSync(path.join(root, '.hidden'));
    fs.symlinkSync('/etc/passwd', path.join(root, 'link.js'));
    assert.throws(() => makeManifest(root), /symlink/);
  } finally { fs.rmSync(root, {recursive:true, force:true}); }
});

test('a file uploaded with spaces or an apostrophe in its name fails with a ready-to-use safe name', () => {
  const {makeManifest, suggestName} = require('../scripts/offline-manifest.cjs');
  assert.equal(suggestName("assets/Hadi's special speech.mp4"), 'assets/hadis-special-speech.mp4');
  assert.equal(suggestName('assets/WhatsApp Video 2026-11-22 at 8.38.59 PM.mp4'), 'assets/whatsapp-video-2026-11-22-at-8.38.59-pm.mp4');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest-name-'));
  try {
    fs.mkdirSync(path.join(root, 'assets'));
    fs.writeFileSync(path.join(root, 'assets', "Hadi's special speech.mp4"), '\r\n');
    assert.throws(() => makeManifest(root), /Unsafe path: assets\/Hadi's special speech\.mp4 .*e\.g\. assets\/hadis-special-speech\.mp4/);
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
  // Videos are streamed online only and never copied into the offline app.
  const vroot = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest-video-'));
  try {
    fs.writeFileSync(path.join(vroot, 'hadis-special-speech.mp4'), 'x');
    assert.deepEqual(makeManifest(vroot).files, []);
  } finally { fs.rmSync(vroot, {recursive: true, force: true}); }
});
