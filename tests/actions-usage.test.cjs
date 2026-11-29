const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dir = path.join(__dirname, '..', '.github', 'workflows');
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const files = fs.readdirSync(dir).filter(f => /\.ya?ml$/.test(f));

test('no workflow runs on a timer (Actions must not act as an always-on backend)', () => {
  for (const f of files) assert.doesNotMatch(read(f), /^\s*schedule:|cron:/m, f);
  assert.ok(!files.includes('feedback-issues.yml'), 'feedback goes by e-mail now, not through an Actions workflow');
});

test('heavy app builds run only on main when their own files change, and supersede older runs', () => {
  for (const f of ['android.yml', 'android-live-test.yml', 'android-offline-test.yml', 'desktop.yml', 'desktop-lite.yml']) {
    const yml = read(f);
    const push = /\n  push:\n([\s\S]*?)\n  workflow_dispatch:/.exec(yml)[1];
    assert.match(push, /branches: \[main\]/, f);
    assert.doesNotMatch(push, /site\/\*\*/, `${f}: website-only changes must not rebuild apps`);
    assert.match(yml, /concurrency:\n  group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.ref \}\}\n  cancel-in-progress: true/, f);
  }
  assert.match(read('site-tests.yml'), /cancel-in-progress: true/);
});
