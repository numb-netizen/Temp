const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const site = path.join(__dirname, '../site');
const read = p => fs.readFileSync(path.join(site,p), 'utf8');
test('feedback stays out of navigation, with a prominent in-flow home invitation and footer links', () => {
  const files = fs.readdirSync(site).filter(n => n.endsWith('.html') && n !== 'googleb7da7b15e33059e0.html' && n !== 'admin.html');
  for (const file of files) {
    const html = read(file), nav = html.match(/<nav>[\s\S]*?<\/nav>/)[0], footer = html.match(/<footer>[\s\S]*?<\/footer>/)[0];
    assert.doesNotMatch(nav, /feedback\.html|feedback-cta/, file);
    assert.match(footer, /href="feedback\.html"/, file);
    assert.match(nav, /href="tracker\.html"/, file);
  }
  const home = read('index.html');
  assert.match(home, /<section class="feedback-invite"/);
  assert.match(home, /class="btn btn-p feedback-banner-link" href="feedback\.html"/);
  assert.ok(home.indexOf('feedback-invite') > home.indexOf('</header>'));
  assert.doesNotMatch(read('assets/feedback.css'), /position\s*:\s*(fixed|sticky|absolute)/);
});
test('feedback allows direct submission with a clear private-delivery notice and no-JavaScript note', () => {
  const html = read('feedback.html');
  assert.match(html, /<form[^>]*id="feedback-form"/);
  assert.match(html, /name="title"[^>]*required[^>]*maxlength="120"/);
  assert.match(html, /name="body"[^>]*required[^>]*maxlength="500"/);
  assert.match(html, /type="submit" disabled/);
  for (const text of ['শুধু সাইট পরিচালকের কাছে যায়','প্রকাশ্যে দেখানো হয় না','কোনো অ্যাকাউন্ট বা লগইন লাগে না','security/advisories/new','<noscript>']) assert.ok(html.includes(text),text);
  assert.doesNotMatch(html, /GitHub Issue|প্রকাশ্য Issue|issues\/new|Temp\/issues"/);
  assert.match(html, /name="website"[^>]*tabindex="-1"/, 'hidden honeypot field');
  assert.match(html, /<div hidden aria-hidden="true"><label for="feedback-website">/);
  // Separate, optional name and e-mail boxes so the owner can reply if the visitor wants.
  const name = html.match(/<input id="feedback-name"[^>]*>/)[0], email = html.match(/<input id="feedback-email"[^>]*>/)[0];
  assert.match(name, /name="name"/); assert.match(name, /autocomplete="name"/); assert.doesNotMatch(name, /required/);
  assert.match(email, /type="email"/); assert.match(email, /autocomplete="email"/); assert.doesNotMatch(email, /required/);
  assert.match(html, /<label for="feedback-name">[^<]*<span class="feedback-optional">\(ঐচ্ছিক\)<\/span>/);
  assert.match(html, /<label for="feedback-email">[^<]*<span class="feedback-optional">\(ঐচ্ছিক\)<\/span>/);
  assert.ok(html.includes('যোগাযোগ চাইলে'));
  assert.doesNotMatch(html, /ব্যক্তিগত তথ্য লিখো না|উত্তর দেওয়া সম্ভব নয়/);
  const manifest = require('../scripts/offline-manifest.cjs').makeManifest(site).files;
  for (const asset of ['feedback.html','assets/feedback.css','assets/feedback.js']) assert.ok(manifest.some(x => x.path === asset), asset);
});
test('security policy routes sensitive reports privately and ordinary reports publicly', () => {
  const policy = fs.readFileSync(path.join(__dirname,'../SECURITY.md'),'utf8');
  assert.match(policy, /security\/advisories\/new/);
  assert.match(policy, /feedback\.html/);
  assert.match(policy, /unsigned/);
  assert.match(policy, /debug build/);
  assert.match(policy, /সবার জন্য দৃশ্যমান/);
});
test('feedback is e-mailed through the owner\'s Apps Script and never exposes an address', async () => {
  const js = read('assets/feedback.js');
  assert.match(js, /https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/);
  assert.doesNotMatch(js, /supabase|Issue/i);
  assert.match(js, /'Content-Type':'text\/plain;charset=utf-8'/, 'simple CORS request, no preflight');
  const gs = fs.readFileSync(path.join(__dirname,'../apps-script/feedback-mailer.gs'),'utf8');
  assert.match(gs, /Session\.getEffectiveUser\(\)\.getEmail\(\)/);
  assert.match(gs, /if \(emailOk\) mail\.replyTo = email;/);
  const email = /[\w.+-]+@(gmail|googlemail|yahoo|outlook|hotmail)\.com/i;
  for (const f of ['assets/feedback.js','feedback.html']) assert.doesNotMatch(read(f), email, f);
  assert.doesNotMatch(gs, email);
  assert.ok(!fs.existsSync(path.join(__dirname,'../supabase/functions/feedback')), 'old Supabase queue function removed');
  // Behaviour: run the script against a fake form and fetch.
  const handlers = {}, status = {textContent:''}, button = {disabled:true};
  const field = v => ({value:v});
  const form = {elements:{title:field(' ভুল '), body:field('একটি সমস্যা'), name:field(' রাহিম '), email:field('rahim@example.org'), website:field('')}, querySelector:()=>button,
    addEventListener:(t,f)=>{handlers[t]=f;}, reset(){ this.elements.title.value=''; this.elements.body.value=''; }};
  let sent, reply = {accepted:true};
  const ctx = {document:{getElementById:id=>id==='feedback-form'?form:status}, location:{pathname:'/feedback'}, AbortController, setTimeout, clearTimeout,
    fetch: async (url,opts)=>{ sent={url,opts}; return {ok:true, json:async()=>reply}; }};
  vm.runInNewContext(js, ctx);
  assert.equal(button.disabled,false);
  await handlers.submit({preventDefault(){}});
  assert.deepEqual(JSON.parse(sent.opts.body), {title:'ভুল', body:'একটি সমস্যা', name:'রাহিম', email:'rahim@example.org', site:'Temp', page:'/feedback', website:''});
  assert.equal(sent.opts.credentials,'omit');
  assert.match(status.textContent, /সাইট পরিচালকের কাছে পৌঁছেছে/); assert.equal(form.elements.title.value,'');
  form.elements.title.value='x'; form.elements.body.value='y'; reply={accepted:false,error:'rate_limit'};
  await handlers.submit({preventDefault(){}});
  assert.match(status.textContent, /এক ঘণ্টা পরে/); assert.equal(form.elements.title.value,'x', 'text kept on failure');
  sent=null; form.elements.email.value='not-an-email'; await handlers.submit({preventDefault(){}});
  assert.equal(sent, null, 'invalid e-mail is caught before sending'); assert.match(status.textContent, /ইমেইল ঠিকানাটি ঠিক নেই/);
  form.elements.email.value=''; form.elements.name.value='';
  reply={accepted:false,error:'bad_request'}; await handlers.submit({preventDefault(){}});
  assert.equal(JSON.parse(sent.opts.body).email, '', 'contact details stay optional');
  assert.match(status.textContent, /নিশ্চিত হওয়া যায়নি/);
});
