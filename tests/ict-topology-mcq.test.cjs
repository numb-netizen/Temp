// ICT "কমিউনিকেশন সিস্টেম ও নেটওয়ার্কিং" → network topologies and the cables they use:
// 24 tagged AI-draft MCQs with explanations, and a live test page that loads only that tag.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const mcq = require('../scripts/mcq.cjs');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const TAG = 'network-topology-cable';
const page = read('site/ict-mcq-test.html');
const js = read('site/assets/mcq-test.js');
const migration = read('supabase/migrations/20261124090000_mcq_topic_tags.sql');
const tagged = mcq.loadQuestions().filter(q => q.topic === TAG);

test('24 tagged questions in ICT chapter "কমিউনিকেশন সিস্টেম ও নেটওয়ার্কিং", each with an explanation', () => {
  assert.equal(tagged.length, 24);
  assert.equal(mcq.chapters().find(c => c.subject === 'ict' && c.chapter_no === 1).name_bn, 'কমিউনিকেশন সিস্টেম ও নেটওয়ার্কিং');
  assert.deepEqual(tagged.map(q => q.code), Array.from({length: 24}, (_, i) => `ict-001-${String(i + 6).padStart(3, '0')}`),
    'continues after the five older ICT chapter-1 drafts without moving their codes');
  for (const q of tagged) {
    assert.equal(q.subject, 'ict'); assert.equal(q.chapter_no, 1); assert.equal(q.status, 'draft');
    assert.ok(q.explanation && q.explanation.length >= 60, `${q.code} explains the answer`);
    assert.match(q.source_note, /ট্যাগ: network-topology-cable/);
  }
  assert.deepEqual(mcq.validate(mcq.loadQuestions()), []);
  // Every topology from the note is covered.
  const text = tagged.map(q => q.stem + q.options.join(' ')).join(' ');
  for (const t of ['বাস', 'স্টার', 'রিং', 'মেশ', 'ট্রি', 'হাইব্রিড']) assert.match(text, new RegExp(`${t} টপোলজি`), t);
  for (const c of ['কো-এক্সিয়াল', 'টুইস্টেড পেয়ার', 'অপটিক্যাল ফাইবার', 'UTP', 'FDDI', 'টার্মিনেটর']) assert.match(text, new RegExp(c), c);
});

test('key facts are marked correct', () => {
  const answer = stem => { const q = tagged.find(x => x.stem.startsWith(stem)); return q.options['abcd'.indexOf(q.correct)]; };
  assert.equal(answer('বাস টপোলজিতে প্রধানত'), 'কো-এক্সিয়াল কেবল');
  assert.equal(answer('বাস টপোলজির মূল লাইনের'), 'টার্মিনেটর');
  assert.equal(answer('সাধারণ অফিস বা কম্পিউটার ল্যাবের স্টার'), 'টুইস্টেড পেয়ার (UTP) কেবল');
  assert.equal(answer('FDDI ও SONET'), 'অপটিক্যাল ফাইবার কেবল');
  assert.equal(answer('একাধিক স্টার নেটওয়ার্ককে'), 'ট্রি টপোলজি');
  assert.equal(answer('ইথারনেট নেটওয়ার্কে UTP'), 'RJ-45');
  assert.equal(answer('অপটিক্যাল ফাইবার ব্যবহৃত হয় —'), 'i ও ii');
});

test('migration adds an optional tag and opens only this tag\'s drafts for reading', () => {
  assert.match(migration, /ADD COLUMN topic text CHECK \(topic IS NULL OR topic ~ '\^\[a-z0-9-\]\{2,40\}\$'\)/);
  assert.match(migration, /GRANT SELECT \(topic\) ON public\.mcq_questions TO anon, authenticated;/);
  assert.match(migration, /CREATE POLICY mcq_questions_public_read_ict_topology_drafts ON public\.mcq_questions FOR SELECT TO anon, authenticated\s+USING \(subject = 'ict' AND topic = 'network-topology-cable' AND status = 'draft'\);/);
  const sql = migration.replace(/--.*$/gm, '');
  assert.doesNotMatch(sql, /rejected|source_note|verified_by|\bINSERT\b|\bUPDATE\b|\bDELETE\b|\bDROP\b/i);
  assert.doesNotMatch(sql, /GRANT (INSERT|UPDATE|DELETE|ALL)/i);
});

test('the ICT page loads only the tagged questions through the shared test script', () => {
  assert.match(page, /<form class="mcq-setup" id="mcqSetup" data-subject="ict" data-topic="network-topology-cable">/);
  const decl = /var SLUG = [\s\S]*?var API = [\s\S]*?;\n/.exec(js)[0];
  const setup = {getAttribute: n => ({'data-subject': 'ict', 'data-topic': TAG})[n] ?? null};
  const url = new URL(vm.runInNewContext(decl + 'API', {setup}));
  assert.equal(url.searchParams.get('subject'), 'eq.ict');
  assert.equal(url.searchParams.get('topic'), `eq.${TAG}`);
  assert.deepEqual(url.searchParams.get('select').split(','), ['code', 'chapter_no', 'stem', 'option_a', 'option_b', 'option_c', 'option_d', 'correct', 'explanation', 'difficulty']);
  const select = /<select id="mcqChapter"[\s\S]*?<\/select>/.exec(page)[0];
  assert.deepEqual([...select.matchAll(/<option value="(\d+)">/g)].map(m => m[1]), ['1']);
  const counts = [.../<select id="mcqCount"[\s\S]*?<\/select>/.exec(page)[0].matchAll(/<option value="(\d+)"/g)].map(m => Number(m[1]));
  assert.deepEqual(counts, [10, 20, 24], 'never offers more questions than exist');
  assert.match(page, /AI-লিখিত খসড়া প্রশ্ন/); assert.match(page, /শিক্ষক এখনো এগুলো যাচাই করেননি/);
  assert.match(page, /#নেটওয়ার্ক-টপোলজি-ও-কেবল/);
  assert.match(page, /প্রতি প্রশ্নে ৪০ সেকেন্ড/); assert.match(page, /৩য় বার বাছাই করলেই সেই প্রশ্নের উত্তর লক হয়ে যাবে/);
  assert.match(read('site/assets/mcq-test.css'), /\.mcq-stem\{white-space:pre-line\}/, 'i/ii/iii lines stay on separate lines');
});

test('the summary table covers all six topologies and the page sits under ICT in the tree', () => {
  const notes = /<details class="mcq-notes"[\s\S]*?<\/details>/.exec(page)[0];
  for (const t of ['বাস (Bus)', 'স্টার (Star)', 'রিং (Ring)', 'মেশ (Mesh)', 'ট্রি (Tree)', 'হাইব্রিড (Hybrid)']) assert.ok(notes.includes(`<th scope="row">${t}</th>`), t);
  assert.match(page, /<div class="crumbs"><a href="index\.html">হোম<\/a><span class="sep">›<\/span><a href="ict\.html">তথ্য ও যোগাযোগ প্রযুক্তি \(ICT\)<\/a><span class="sep">›<\/span><span class="cur">MCQ টেস্ট: টপোলজি ও কেবল<\/span><\/div>/);
  assert.match(read('site/ict.html'), /<a class="btn btn-p" href="ict-mcq-test\.html">🌐 টপোলজি ও কেবল — MCQ টেস্ট দাও<\/a>/);
  for (const f of fs.readdirSync(path.join(root, 'site')).filter(n => n.endsWith('.html') && !['ict.html', 'ict-mcq-test.html'].includes(n))) {
    assert.doesNotMatch(read('site/' + f), /href="ict-mcq-test\.html"/, `${f}: linked only from the ICT page`);
  }
  assert.match(read('site/sitemap.xml'), /<loc>https:\/\/hsc2027\.de5\.net\/ict-mcq-test\.html<\/loc>/);
  assert.match(page, /<link rel="canonical" href="https:\/\/hsc2027\.de5\.net\/ict-mcq-test\.html">/);
});
