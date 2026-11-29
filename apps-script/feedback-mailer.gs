// HSC 2027 সাইটের মতামত → সাইট পরিচালকের নিজের Gmail-এ।
// এটি পরিচালকের Google অ্যাকাউন্টে Apps Script web app হিসেবে চলে
// (Deploy → Web app, Execute as: Me, Who has access: Anyone)।
// প্রাপকের ইমেইল ঠিকানা কোথাও লেখা নেই: Session.getEffectiveUser() স্ক্রিপ্টের মালিককেই বোঝায়।
// এখানে কিছু বদলালে Apps Script-এ কোড বসিয়ে Deploy → Manage deployments → Edit → New version করতে হবে।
var MAX_PER_HOUR = 20;

function doPost(e) {
  try {
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (data.website) return reply({accepted: true});            // বটের ফাঁদ
    var title = String(data.title || '').trim().slice(0, 120);
    var body  = String(data.body  || '').trim().slice(0, 500);
    var site  = String(data.site  || '').trim().slice(0, 60);
    var page  = String(data.page  || '').trim().slice(0, 200);
    var name  = String(data.name  || '').trim().slice(0, 60);
    var email = String(data.email || '').trim().slice(0, 100);
    var emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!title || !body) return reply({accepted: false, error: 'empty'});

    var lock = LockService.getScriptLock(); lock.waitLock(10000);
    try {
      var cache = CacheService.getScriptCache();
      var key = 'n' + Utilities.formatDate(new Date(), 'Asia/Dhaka', 'yyyyMMddHH');
      var n = Number(cache.get(key) || 0);
      if (n >= MAX_PER_HOUR) return reply({accepted: false, error: 'rate_limit'});
      cache.put(key, String(n + 1), 3700);
    } finally { lock.releaseLock(); }

    var mail = {
      to: Session.getEffectiveUser().getEmail(),
      name: 'HSC 2027 সাইটের মতামত',
      subject: '[মতামত] ' + title + (name ? ' — ' + name : ''),
      body: 'বিষয়: ' + title + '\n\nমতামত:\n' + body +
            '\n\nনাম: ' + (name || 'দেওয়া হয়নি') + '\nইমেইল: ' + (email || 'দেওয়া হয়নি') +
            '\n\nসাইট: ' + (site || 'অজানা') + '\nপেজ: ' + (page || 'অজানা') +
            '\nসময়: ' + Utilities.formatDate(new Date(), 'Asia/Dhaka', 'd MMM yyyy, h:mm a') +
            '\n\n(সাইটের মতামত ফর্ম থেকে স্বয়ংক্রিয়ভাবে এসেছে। ' +
            (emailOk ? 'Reply করলে উত্তর ওপরের ইমেইলে যাবে।)' : 'পাঠানোর ইমেইল দেওয়া হয়নি, Reply করলে কেউ পাবে না।)')
    };
    if (emailOk) mail.replyTo = email;
    MailApp.sendEmail(mail);
    return reply({accepted: true});
  } catch (err) {
    return reply({accepted: false, error: 'bad_request'});
  }
}

function doGet() { return reply({ok: true, v: 2}); }

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// প্রথমবার অনুমতি দিতে ও পরীক্ষা করতে এটি একবার Run করো
function testEmail() {
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[মতামত] পরীক্ষা সফল',
    'সাইটের মতামত এখন থেকে এই ইমেইলে আসবে।');
}
