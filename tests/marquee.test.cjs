const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
test('home marquee runs a 40s loop, pauses on hover, and keeps scrolling when animations are off', () => {
  const css = fs.readFileSync(path.join(__dirname, '../site/assets/style.css'), 'utf8');
  assert.match(css, /\.marquee-track\{[^}]*animation:scroll 40s linear infinite/);
  const motion = fs.readFileSync(path.join(__dirname, '../site/assets/motion.css'), 'utf8');
  assert.match(motion, /\.marquee:hover \.marquee-track\{animation-play-state:paused/);
  assert.doesNotMatch(motion, /marquee-track\{animation:none/, 'the marquee is never switched off');
  assert.doesNotMatch(motion, /(?:\.motion-paused \.marquee-track|\.dabi-teaser-icon,\.marquee-track)/);
  assert.match(motion, /\.motion-paused \.marquee \.marquee-track\{animation:scroll 40s linear infinite!important\}/);
});
