const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

test('the project is all rights reserved, no longer AGPL, and third-party licences are kept', () => {
  const license = read('LICENSE');
  assert.match(license, /All rights reserved/);
  assert.match(license, /সর্বস্বত্ব সংরক্ষিত/);
  assert.match(license, /prior written permission/);
  assert.doesNotMatch(license, /GNU AFFERO GENERAL PUBLIC LICENSE\s+Version 3/, 'full AGPL text removed');
  assert.match(license, /SIL Open Font License/);
  assert.match(license, /Apache License 2\.0/);
  assert.equal(JSON.parse(read('desktop/package.json')).license, 'UNLICENSED');
  assert.equal(JSON.parse(read('desktop/package-lock.json')).packages[''].license, 'UNLICENSED');
  assert.ok(fs.existsSync(path.join(root, 'site/assets/fonts/OFL-noto-sans-bengali.txt')));
  assert.match(read('README.md'), /## লাইসেন্স ও ব্যবহারের অনুমতি/);
});
