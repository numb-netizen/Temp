/* Chapter-tracker backup: copy a code before reinstalling the app or changing phone, paste it to restore. */
(function(){
  var PREFIX = 'hsc2027:', TAG = 'HSC27-';
  var box = document.getElementById('backupCode');
  var status = document.getElementById('backupStatus');
  var make = document.getElementById('backupMake');
  var restore = document.getElementById('backupRestore');
  if(!box || !make || !restore) return;
  function say(text){ if(status) status.textContent = text; }
  function keys(){
    var out = [];
    for(var i = 0; i < localStorage.length; i++){
      var k = localStorage.key(i);
      if(k && k.indexOf(PREFIX) === 0 && localStorage.getItem(k) === '1') out.push(k.slice(PREFIX.length));
    }
    return out.sort();
  }
  function encode(list){ return TAG + btoa(unescape(encodeURIComponent(JSON.stringify(list)))); }
  function decode(code){
    code = String(code || '').replace(/\s+/g, '');
    if(code.indexOf(TAG) !== 0) throw new Error('tag');
    var list = JSON.parse(decodeURIComponent(escape(atob(code.slice(TAG.length)))));
    if(!Array.isArray(list) || list.length > 5000) throw new Error('shape');
    list.forEach(function(k){ if(typeof k !== 'string' || !/^[a-z0-9-]{1,40}:[0-9a-z-]{1,40}$/i.test(k)) throw new Error('key'); });
    return list;
  }
  make.addEventListener('click', function(){
    var list;
    try { list = keys(); } catch(_) { say('এই অ্যাপ/ব্রাউজারে স্টোরেজ পড়া যাচ্ছে না।'); return; }
    if(!list.length){ say('এখনো কোনো অধ্যায়ে টিক দেওয়া নেই, তাই ব্যাকআপের কিছু নেই।'); return; }
    box.value = encode(list);
    box.focus(); box.select();
    var done = function(){ say(list.length + 'টি টিকের কোড কপি হয়েছে। এটি নিজের WhatsApp বা নোটে রেখে দাও।'); };
    var manual = function(){
      var ok = false; try { ok = document.execCommand('copy'); } catch(_) {}
      say(ok ? list.length + 'টি টিকের কোড কপি হয়েছে। এটি নিজের WhatsApp বা নোটে রেখে দাও।' : 'কোডটি বাক্সে আছে; চেপে ধরে কপি করে নাও।');
    };
    if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(box.value).then(done, manual);
    else manual();
  });
  restore.addEventListener('click', function(){
    var list;
    try { list = decode(box.value); } catch(_) { say('কোডটি ঠিক নয়। পুরো কোডটি (HSC27- দিয়ে শুরু) বাক্সে বসাও।'); return; }
    try { list.forEach(function(k){ localStorage.setItem(PREFIX + k, '1'); }); }
    catch(_) { say('এই অ্যাপ/ব্রাউজারে স্টোরেজে লেখা যাচ্ছে না।'); return; }
    say(list.length + 'টি টিক ফিরিয়ে আনা হয়েছে। পেজ আবার লোড হচ্ছে…');
    setTimeout(function(){ location.reload(); }, 600);
  });
})();
