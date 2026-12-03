/* Progress backup: copy a code before reinstalling the app or changing phone, paste it to restore.
   The code holds chapter ticks and, when present, study-timer minutes, chapter notes and today's tasks.
   Ticks-only codes keep the original list format, so older copies of the site can still read them. */
(function(){
  var PREFIX = 'hsc2027:', TAG = 'HSC27-';
  var box = document.getElementById('backupCode');
  var status = document.getElementById('backupStatus');
  var make = document.getElementById('backupMake');
  var restore = document.getElementById('backupRestore');
  if(!box || !make || !restore) return;
  var study = typeof HSCStudy !== 'undefined' ? HSCStudy : null;
  var KEY_RE = /^[a-z0-9-]{1,40}:[0-9a-z-]{1,40}$/i;
  function say(text){ if(status) status.textContent = text; }
  function keys(){
    var out = [];
    for(var i = 0; i < localStorage.length; i++){
      var k = localStorage.key(i);
      if(k && k.indexOf(PREFIX) === 0 && localStorage.getItem(k) === '1') out.push(k.slice(PREFIX.length));
    }
    return out.sort();
  }
  function checkTicks(list){
    if(!Array.isArray(list) || list.length > 5000) throw new Error('shape');
    list.forEach(function(k){ if(typeof k !== 'string' || !KEY_RE.test(k)) throw new Error('key'); });
    return list;
  }
  function encode(value){ return TAG + btoa(unescape(encodeURIComponent(JSON.stringify(value)))); }
  function decode(code){
    code = String(code || '').replace(/\s+/g, '');
    if(code.indexOf(TAG) !== 0) throw new Error('tag');
    var value = JSON.parse(decodeURIComponent(escape(atob(code.slice(TAG.length)))));
    if(Array.isArray(value)) return {ticks: checkTicks(value), data: null};
    if(!value || value.v !== 2 || !value.s || typeof value.s !== 'object') throw new Error('shape');
    return {ticks: checkTicks(value.t || []), data: value.s};
  }
  function summary(ticks, data, owner){
    var parts = ticks.length || !data ? [ticks.length + 'টি টিক'] : [];
    if(data){
      if(data.sessions.length) parts.push(data.sessions.length + 'টি পড়ার সেশন');
      var notes = Object.keys(data.notes).length;
      if(notes) parts.push(notes + 'টি নোট');
      if(data.tasks.length) parts.push(data.tasks.length + 'টি কাজ');
    }
    var list = parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' ও ' + parts[parts.length - 1];
    return owner ? list + 'ের' : list;   // every item ends in a consonant: টিকের, সেশনের, নোটের, কাজের
  }
  make.addEventListener('click', function(){
    var list, data = null;
    try { list = keys(); if(study){ data = study.load(); if(study.isEmpty(data)) data = null; } }
    catch(_) { say('এই অ্যাপ/ব্রাউজারে স্টোরেজ পড়া যাচ্ছে না।'); return; }
    if(!list.length && !data){ say('এখনো কোনো অধ্যায়ে টিক, পড়ার সময় বা নোট নেই, তাই ব্যাকআপের কিছু নেই।'); return; }
    box.value = data ? encode({v: 2, t: list, s: data}) : encode(list);
    box.focus(); box.select();
    var text = summary(list, data, true) + ' কোড কপি হয়েছে। এটি নিজের WhatsApp বা নোটে রেখে দাও।';
    var done = function(){ say(text); };
    var manual = function(){
      var ok = false; try { ok = document.execCommand('copy'); } catch(_) {}
      say(ok ? text : 'কোডটি বাক্সে আছে; চেপে ধরে কপি করে নাও।');
    };
    if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(box.value).then(done, manual);
    else manual();
  });
  restore.addEventListener('click', function(){
    var got, data = null;
    try { got = decode(box.value); if(got.data){ if(!study) throw new Error('old page'); data = study.clean(got.data); if(study.isEmpty(data)) data = null; } }
    catch(e) {
      say(e && e.message === 'old page' ? 'এই কোডে পড়ার সময়/নোটও আছে। পেজটি রিফ্রেশ করে আবার চেষ্টা করো।' : 'কোডটি ঠিক নয়। পুরো কোডটি (HSC27- দিয়ে শুরু) বাক্সে বসাও।');
      return;
    }
    try {
      got.ticks.forEach(function(k){ localStorage.setItem(PREFIX + k, '1'); });
      if(data && !study.save(study.merge(study.load(), data))) throw new Error('save');
    }
    catch(_) { say('এই অ্যাপ/ব্রাউজারে স্টোরেজে লেখা যাচ্ছে না।'); return; }
    say(summary(got.ticks, data) + ' ফিরিয়ে আনা হয়েছে। পেজ আবার লোড হচ্ছে…');
    setTimeout(function(){ location.reload(); }, 600);
  });
})();
