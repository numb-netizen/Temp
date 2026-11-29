const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
test('home marquee runs faster (18s loop, visitor feedback) and still pauses on hover / reduced motion', () => {
  const css = fs.readFileSync(path.join(__dirname, '../site/assets/style.css'), 'utf8');
  assert.match(css, /\.marquee-track\{[^}]*animation:scroll 18s linear infinite/);
  const motion = fs.readFileSync(path.join(__dirname, '../site/assets/motion.css'), 'utf8');
  assert.match(motion, /\.marquee:hover \.marquee-track\{animation-play-state:paused\}/);
  assert.match(motion, /\.marquee-track\{animation:none!important\}|\.marquee-track\{animation:none!important/);
});
