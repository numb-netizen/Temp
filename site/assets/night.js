// Admin panel for the home page's live notices, scrolling text and links.
// Sign-in uses Supabase Auth (email + password) of the "mcq exam" project; public signup is off,
// accounts are created only with a one-time setup code (edge function "admin-setup").
// Row-level security decides everything: only people in site_admins can write.
// No library is loaded; all calls are plain fetch() to the Supabase REST endpoints.
(function () {
  'use strict';
  var SB = 'https://jwzznffykcxghigkwzab.supabase.co';
  var KEY = 'sb_publishable_RpGFHEBdwg1-7a47ZFy07w_RYh_iZby';
  var STORE = 'hsc-admin-session';
  var $ = function (id) { return document.getElementById(id); };
  var status = $('adminStatus');
  var session = null, me = null, kind = 'notice', items = [], editing = null;
  var form = $('itemForm');

  var KINDS = {
    notice: {title: 'নোটিশ', one: 'নোটিশ', hint: 'হোমপেজের মার্কির ঠিক নিচে "নোটিশ ও ঘোষণা" অংশে দেখাবে। ছবি আর লিংক দেওয়া যায়।',
      labels: {title: 'শিরোনাম', body: 'বিস্তারিত', url: 'লিংক (ঐচ্ছিক)'}, fields: ['body', 'url', 'image']},
    marquee: {title: 'স্ক্রলিং লেখা', one: 'স্ক্রলিং লেখা', hint: 'হোমপেজের চলন্ত লাইনে দেখাবে। একটাও চালু না থাকলে আগের লেখাগুলো (বিজ্ঞান, মানবিক…) দেখায়; চালু থাকলে শুধু এগুলো দেখায়।',
      labels: {title: 'লেখা'}, fields: []},
    link: {title: 'লিংক', one: 'লিংক', hint: 'হোমপেজে মতামতের ঘরের নিচে বোতামের মতো কার্ড হয়ে দেখাবে।',
      labels: {title: 'লিংকের নাম', body: 'ছোট বর্ণনা (ঐচ্ছিক)', url: 'লিংক'}, fields: ['body', 'url', 'icon']}
  };
  var ERR = {
    invalid_code: 'সেটআপ কোডটি ভুল, আগেই ব্যবহার হয়ে গেছে বা মেয়াদ শেষ।',
    email_exists: 'এই ইমেইলে আগেই অ্যাকাউন্ট আছে — লগইন করো।',
    weak_password: 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের দাও।',
    invalid_email: 'ইমেইলটি ঠিক করে লেখো।',
    invalid_name: 'নাম লেখো (৪০ অক্ষরের মধ্যে)।',
    invalid_credentials: 'ইমেইল বা পাসওয়ার্ড ভুল।'
  };

  function say(text, tone) {
    status.textContent = text || '';
    status.className = 'admin-msg' + (tone ? ' is-' + tone : '');
    status.hidden = !text;
  }
  function bn(n) { return String(n).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'[d]; }); }
  function fmt(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    try { return d.toLocaleString('bn-BD', {day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dhaka'}); }
    catch (e) { return d.toISOString().slice(0, 16).replace('T', ' '); }
  }
  function toLocalInput(iso) {
    if (!iso) return '';
    var d = new Date(iso), p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function fromLocalInput(v) { return v ? new Date(v).toISOString() : null; }
  function safeUrl(u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (/^https:\/\/[^\s"<>]+$/.test(u) && u.length <= 500) return u;
    if (/^[a-z0-9-]+\.html(#[a-z0-9-]+)?$/.test(u)) return u;
    return null;
  }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  /* ---------- session ---------- */
  function save(s) {
    session = s;
    try { s ? localStorage.setItem(STORE, JSON.stringify(s)) : localStorage.removeItem(STORE); } catch (e) { /* private mode */ }
  }
  function fromToken(t) {
    return {access_token: t.access_token, refresh_token: t.refresh_token,
      expires_at: t.expires_at || Math.floor(Date.now() / 1000) + (t.expires_in || 3600), user: {id: t.user.id, email: t.user.email}};
  }
  async function authCall(path, body) {
    var r = await fetch(SB + '/auth/v1/' + path, {method: 'POST', headers: {apikey: KEY, 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    var data = await r.json().catch(function () { return {}; });
    if (!r.ok) { var e = new Error(data.error_code || data.error || 'auth'); e.code = data.error_code || data.error; throw e; }
    return data;
  }
  async function token() {
    if (!session) throw new Error('signed_out');
    if (session.expires_at * 1000 - 60000 > Date.now()) return session.access_token;
    try { save(fromToken(await authCall('token?grant_type=refresh_token', {refresh_token: session.refresh_token}))); }
    catch (e) { signOut(true); throw new Error('signed_out'); }
    return session.access_token;
  }
  async function api(path, opts) {
    opts = opts || {};
    var headers = {apikey: KEY, Authorization: 'Bearer ' + await token()};
    if (opts.body !== undefined && !(opts.body instanceof Blob)) headers['Content-Type'] = 'application/json';
    Object.assign(headers, opts.headers || {});
    var r = await fetch(SB + path, {method: opts.method || 'GET', headers: headers, cache: 'no-store',
      body: opts.body === undefined ? undefined : (opts.body instanceof Blob ? opts.body : JSON.stringify(opts.body))});
    if (r.status === 401) { signOut(true); throw new Error('signed_out'); }
    var text = await r.text(), data = text ? JSON.parse(text) : null;
    if (!r.ok) { var e = new Error((data && (data.message || data.error)) || ('HTTP ' + r.status)); e.status = r.status; throw e; }
    return data;
  }
  function signOut(expired) {
    var old = session;
    save(null); me = null;
    if (old && !expired) fetch(SB + '/auth/v1/logout', {method: 'POST', headers: {apikey: KEY, Authorization: 'Bearer ' + old.access_token}}).catch(function () {});
    $('appView').hidden = true; $('authView').hidden = false;
    say(expired ? 'সেশন শেষ হয়েছে, আবার লগইন করো।' : 'লগআউট হয়েছে।', expired ? 'error' : 'ok');
  }
  async function enter() {
    var rows = await api('/rest/v1/site_admins?select=display_name&user_id=eq.' + encodeURIComponent(session.user.id));
    if (!rows || !rows.length) { save(null); $('authView').hidden = false; $('appView').hidden = true; say('এই অ্যাকাউন্টটি অ্যাডমিন নয়।', 'error'); return; }
    me = {id: session.user.id, name: rows[0].display_name};
    $('meName').textContent = me.name;
    $('nameForm').elements.name.value = me.name;
    $('authView').hidden = true; $('appView').hidden = false;
    say('');
    showTab(kind);
  }

  /* ---------- sign in / setup ---------- */
  function authTab(setup) {
    $('tabLogin').setAttribute('aria-selected', String(!setup));
    $('tabSetup').setAttribute('aria-selected', String(setup));
    $('loginForm').hidden = setup; $('setupForm').hidden = !setup;
  }
  $('tabLogin').addEventListener('click', function () { authTab(false); });
  $('tabSetup').addEventListener('click', function () { authTab(true); });

  async function login(email, password) {
    save(fromToken(await authCall('token?grant_type=password', {email: email, password: password})));
    await enter();
  }
  $('loginForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var f = ev.target, btn = f.querySelector('button');
    btn.disabled = true; say('লগইন হচ্ছে…');
    try { await login(f.elements.email.value.trim(), f.elements.password.value); f.reset(); }
    catch (e) { say(ERR[e.code] || 'লগইন হয়নি। ইমেইল, পাসওয়ার্ড ও ইন্টারনেট দেখো।', 'error'); }
    finally { btn.disabled = false; }
  });
  $('setupForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var f = ev.target, btn = f.querySelector('button'), v = function (n) { return f.elements[n].value; };
    if (v('password') !== v('password2')) { say('দুটো পাসওয়ার্ড মেলেনি।', 'error'); return; }
    btn.disabled = true; say('অ্যাকাউন্ট খোলা হচ্ছে…');
    try {
      var r = await fetch(SB + '/functions/v1/admin-setup', {method: 'POST', headers: {apikey: KEY, 'Content-Type': 'application/json'},
        body: JSON.stringify({code: v('code'), name: v('name').trim(), email: v('email').trim(), password: v('password')})});
      var data = await r.json().catch(function () { return {}; });
      if (!r.ok || !data.ok) { say(ERR[data.error] || 'অ্যাকাউন্ট খোলা যায়নি। পরে আবার চেষ্টা করো।', 'error'); return; }
      await login(v('email').trim(), v('password'));
      f.reset();
      say('অ্যাকাউন্ট খোলা হয়েছে, স্বাগতম!', 'ok');
    } catch (e) { say('ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করো।', 'error'); }
    finally { btn.disabled = false; }
  });
  $('logoutBtn').addEventListener('click', function () { signOut(false); });

  /* ---------- tabs ---------- */
  var tabs = document.querySelectorAll('.admin-sections [data-tab]');
  function showTab(name) {
    Array.prototype.forEach.call(tabs, function (t) { t.setAttribute('aria-selected', String(t.dataset.tab === name)); });
    var admins = name === 'admins';
    $('itemsView').hidden = admins; $('adminsView').hidden = !admins;
    closeEditor();
    if (admins) { loadAdmins(); return; }
    kind = name;
    $('listTitle').textContent = KINDS[kind].title;
    $('newItemBtn').textContent = '+ নতুন ' + KINDS[kind].one + ' যোগ করো';
    $('kindHint').textContent = KINDS[kind].hint;
    loadItems();
  }
  Array.prototype.forEach.call(tabs, function (t) { t.addEventListener('click', function () { showTab(t.dataset.tab); }); });

  /* ---------- items ---------- */
  function state(it) {
    var now = Date.now();
    if (!it.published) return ['লুকানো', 'off'];
    if (it.starts_at && Date.parse(it.starts_at) > now) return ['নির্ধারিত', 'later'];
    if (it.ends_at && Date.parse(it.ends_at) <= now) return ['মেয়াদ শেষ', 'off'];
    return ['চালু', 'on'];
  }
  async function loadItems() {
    var list = $('itemList');
    list.textContent = '';
    list.appendChild(el('li', 'admin-empty', 'লোড হচ্ছে…'));
    try {
      items = await api('/rest/v1/site_items?select=*&kind=eq.' + kind + '&order=sort.asc,created_at.desc');
      drawItems();
    } catch (e) { if (e.message !== 'signed_out') { list.textContent = ''; list.appendChild(el('li', 'admin-empty', 'লোড করা যায়নি — ইন্টারনেট দেখো।')); } }
  }
  function drawItems() {
    var list = $('itemList');
    list.textContent = '';
    if (!items.length) {
      var empty = el('li', 'admin-empty-card');
      empty.appendChild(el('p', null, 'এখনো কোনো ' + KINDS[kind].one + ' নেই।'));
      var first = el('button', 'btn btn-p admin-new', '+ প্রথম ' + KINDS[kind].one + ' যোগ করো'); first.type = 'button';
      first.addEventListener('click', function () { openEditor(null); });
      empty.appendChild(first);
      list.appendChild(empty);
      return;
    }
    items.forEach(function (it) {
      var li = el('li', 'admin-item'), s = state(it);
      var head = el('div', 'admin-item-head');
      head.appendChild(el('span', 'admin-badge is-' + s[1], s[0]));
      head.appendChild(el('strong', null, it.title));
      li.appendChild(head);
      var meta = [];
      if (it.starts_at) meta.push('শুরু: ' + fmt(it.starts_at));
      meta.push('⏰ মেয়াদ: ' + expiryText(it.ends_at));
      meta.push('ক্রম ' + bn(it.sort));
      meta.push('শেষ বদল: ' + fmt(it.updated_at) + (it.updated_by ? ' · ' + it.updated_by : ''));
      li.appendChild(el('p', 'admin-meta', meta.join(' · ')));
      var row = el('div', 'admin-item-actions');
      var edit = el('button', 'admin-small', 'সম্পাদনা'); edit.type = 'button';
      edit.addEventListener('click', function () { openEditor(it); });
      var toggle = el('button', 'admin-small', it.published ? 'লুকাও' : 'দেখাও'); toggle.type = 'button';
      toggle.addEventListener('click', function () { patchItem(it, {published: !it.published}, it.published ? 'লুকানো হয়েছে।' : 'আবার দেখানো হচ্ছে।'); });
      var del = el('button', 'admin-small is-danger', 'মুছো'); del.type = 'button';
      del.addEventListener('click', function () { removeItem(it); });
      row.appendChild(edit); row.appendChild(toggle); row.appendChild(del);
      li.appendChild(row);
      list.appendChild(li);
    });
  }
  async function patchItem(it, change, msg) {
    try { await api('/rest/v1/site_items?id=eq.' + it.id, {method: 'PATCH', body: change}); say(msg, 'ok'); loadItems(); }
    catch (e) { if (e.message !== 'signed_out') say('বদলানো যায়নি: ' + e.message, 'error'); }
  }
  async function removeItem(it) {
    if (!confirm('"' + it.title + '" মুছে ফেলবে? এটা আর ফেরত আনা যাবে না।')) return;
    try {
      await api('/rest/v1/site_items?id=eq.' + it.id, {method: 'DELETE'});
      if (it.image_path) await deleteImage(it.image_path);
      say('মুছে ফেলা হয়েছে।', 'ok'); loadItems();
    } catch (e) { if (e.message !== 'signed_out') say('মুছতে পারিনি: ' + e.message, 'error'); }
  }

  /* ---------- expiry (মেয়াদ) ---------- */
  function daysLeft(iso) { return Math.floor((Date.parse(iso) - Date.now()) / 86400000); }
  function expiryText(iso) {
    if (!iso) return 'সবসময় (না লুকানো পর্যন্ত)';
    var left = daysLeft(iso);
    if (Date.parse(iso) <= Date.now()) return fmt(iso) + ' — শেষ হয়ে গেছে';
    return fmt(iso) + ' পর্যন্ত · ' + (left < 1 ? '২৪ ঘণ্টার কম বাকি' : 'আর ' + bn(left) + ' দিন');
  }
  // "N days" = until 11:59 pm on the Nth day from today (phone's clock, which is Bangladesh time here).
  function endOfDayAfter(days) {
    var d = new Date(); d.setDate(d.getDate() + days); d.setHours(23, 59, 0, 0); return d;
  }
  var chips = $('expiryChips').querySelectorAll('button');
  function syncExpiry() {
    var v = form.elements.ends_at.value, match = 'custom';
    if (!v) match = 'forever';
    else Array.prototype.forEach.call(chips, function (c) {
      if (c.dataset.days !== 'forever' && toLocalInput(endOfDayAfter(+c.dataset.days).toISOString()) === v) match = c.dataset.days;
    });
    Array.prototype.forEach.call(chips, function (c) { c.setAttribute('aria-pressed', String(c.dataset.days === match)); });
    var start = form.elements.starts_at.value;
    var from = start ? fmt(fromLocalInput(start)) + ' থেকে' : 'এখন থেকে';
    $('expirySummary').textContent = v ? 'দেখাবে: ' + from + ' ' + expiryText(fromLocalInput(v)) : 'দেখাবে: ' + from + ' সবসময় — যতদিন না তুমি লুকাও বা মুছে দাও';
    if (match === 'custom') $('customTime').open = true;
  }
  Array.prototype.forEach.call(chips, function (c) {
    c.addEventListener('click', function () {
      form.elements.ends_at.value = c.dataset.days === 'forever' ? '' : toLocalInput(endOfDayAfter(+c.dataset.days).toISOString());
      syncExpiry();
    });
  });

  /* ---------- editor ---------- */
  var preview = $('imagePreview');
  function imageUrl(p) { return SB + '/storage/v1/object/public/site-media/' + p; }
  function openEditor(it) {
    editing = it || null;
    var k = KINDS[kind];
    form.reset();
    $('formTitle').textContent = (it ? 'সম্পাদনা: ' : 'নতুন ') + k.one;
    ['title', 'body', 'url'].forEach(function (n) { var s = form.querySelector('[data-label="' + n + '"]'); if (s && k.labels[n]) s.textContent = k.labels[n]; });
    Array.prototype.forEach.call(form.querySelectorAll('[data-field]'), function (box) { box.hidden = k.fields.indexOf(box.dataset.field) < 0; });
    form.elements.url.required = kind === 'link';
    form.elements.title.maxLength = kind === 'marquee' ? 80 : 200;
    form.elements.title.value = it ? it.title : '';
    form.elements.body.value = it && it.body ? it.body : '';
    form.elements.url.value = it && it.url ? it.url : '';
    form.elements.icon.value = it && it.icon ? it.icon : '';
    form.elements.starts_at.value = toLocalInput(it && it.starts_at);
    form.elements.ends_at.value = toLocalInput(it && it.ends_at);
    $('customTime').open = !!(it && it.starts_at);
    syncExpiry();
    form.elements.published.checked = it ? it.published : true;
    form.elements.sort.value = it ? it.sort : 0;
    var has = !!(it && it.image_path);
    preview.hidden = !has; if (has) preview.src = imageUrl(it.image_path); else preview.removeAttribute('src');
    $('removeImageRow').hidden = !has;
    form.hidden = false; $('newItemBtn').hidden = true;
    form.elements.title.focus();
  }
  function closeEditor() { form.hidden = true; editing = null; $('newItemBtn').hidden = false; }
  $('newItemBtn').addEventListener('click', function () { openEditor(null); });
  form.elements.ends_at.addEventListener('change', syncExpiry);
  form.elements.starts_at.addEventListener('change', syncExpiry);
  $('cancelEdit').addEventListener('click', closeEditor);
  form.elements.image.addEventListener('change', function () {
    var file = form.elements.image.files[0];
    if (!file) return;
    preview.src = URL.createObjectURL(file); preview.hidden = false;
  });

  // Shrink photos (max 1400 px) to WebP — or JPEG where WebP encoding is missing — before upload.
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var scale = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) {
          if (b && b.type === 'image/webp') return resolve(b);
          c.toBlob(function (j) { j ? resolve(j) : reject(new Error('image')); }, 'image/jpeg', 0.85);
        }, 'image/webp', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image')); };
      img.src = url;
    });
  }
  function randomId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var a = new Uint8Array(16); crypto.getRandomValues(a);
    return Array.from(a, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  async function uploadImage(file) {
    var blob = await shrink(file);
    if (blob.size > 3 * 1024 * 1024) throw new Error('ছবিটি অনেক বড় (৩ MB-এর বেশি)');
    var path = 'notices/' + randomId() + (blob.type === 'image/webp' ? '.webp' : '.jpg');
    await api('/storage/v1/object/site-media/' + path, {method: 'POST', body: blob, headers: {'Content-Type': blob.type, 'Cache-Control': '31536000', 'x-upsert': 'false'}});
    return path;
  }
  async function deleteImage(path) {
    try { await api('/storage/v1/object/site-media/' + path, {method: 'DELETE'}); } catch (e) { /* the item is gone either way */ }
  }

  form.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var k = KINDS[kind], f = form.elements, btn = form.querySelector('button[type="submit"]');
    var url = k.fields.indexOf('url') >= 0 ? safeUrl(f.url.value) : '';
    if (url === null) { say('লিংক https:// দিয়ে শুরু করো, অথবা সাইটের পেজের নাম দাও (যেমন teachers.html)।', 'error'); return; }
    if (kind === 'link' && !url) { say('লিংক দিতে হবে।', 'error'); return; }
    var starts = fromLocalInput(f.starts_at.value), ends = fromLocalInput(f.ends_at.value);
    if (starts && ends && Date.parse(ends) <= Date.parse(starts)) { say('"কখন পর্যন্ত" সময়টি "কখন থেকে"-এর পরে হতে হবে।', 'error'); return; }
    var row = {
      kind: kind, title: f.title.value.trim(),
      body: k.fields.indexOf('body') >= 0 && f.body.value.trim() ? f.body.value.trim() : null,
      url: url || null,
      icon: k.fields.indexOf('icon') >= 0 && f.icon.value.trim() ? f.icon.value.trim() : null,
      starts_at: starts, ends_at: ends, published: f.published.checked,
      sort: Math.max(-999, Math.min(999, parseInt(f.sort.value, 10) || 0))
    };
    if (!row.title) { say('শিরোনাম লেখো।', 'error'); return; }
    btn.disabled = true; say('সেভ হচ্ছে…');
    var oldImage = editing && editing.image_path, newImage = null;
    try {
      if (k.fields.indexOf('image') >= 0) {
        var file = f.image.files[0];
        if (file) { say('ছবি আপলোড হচ্ছে…'); newImage = await uploadImage(file); row.image_path = newImage; }
        else if (f.removeImage.checked) row.image_path = null;
      }
      if (editing) await api('/rest/v1/site_items?id=eq.' + editing.id, {method: 'PATCH', body: row});
      else await api('/rest/v1/site_items', {method: 'POST', body: row});
      if (oldImage && (newImage || row.image_path === null)) await deleteImage(oldImage);
      closeEditor();
      say('সেভ হয়েছে। হোমপেজ রিফ্রেশ করলেই দেখা যাবে।', 'ok');
      loadItems();
    } catch (e) {
      if (newImage) await deleteImage(newImage);
      if (e.message !== 'signed_out') say('সেভ হয়নি: ' + e.message, 'error');
    } finally { btn.disabled = false; }
  });

  /* ---------- admins ---------- */
  async function loadAdmins() {
    var list = $('adminList'), codes = $('codeList');
    list.textContent = ''; codes.textContent = '';
    try {
      var rows = await api('/rest/v1/rpc/list_site_admins', {method: 'POST', body: {}});
      rows.forEach(function (a) {
        var li = el('li', 'admin-item');
        var head = el('div', 'admin-item-head');
        head.appendChild(el('strong', null, a.display_name + (a.is_me ? ' (তুমি)' : '')));
        li.appendChild(head);
        li.appendChild(el('p', 'admin-meta', a.email + ' · যোগ হয়েছে ' + fmt(a.created_at)));
        if (!a.is_me) {
          var rm = el('button', 'admin-small is-danger', 'অ্যাডমিন থেকে সরাও'); rm.type = 'button';
          rm.addEventListener('click', async function () {
            if (!confirm(a.display_name + '-কে অ্যাডমিন থেকে সরাবে?')) return;
            try { await api('/rest/v1/site_admins?user_id=eq.' + a.user_id, {method: 'DELETE'}); say('সরানো হয়েছে।', 'ok'); loadAdmins(); }
            catch (e) { if (e.message !== 'signed_out') say('সরানো যায়নি: ' + e.message, 'error'); }
          });
          var actions = el('div', 'admin-item-actions'); actions.appendChild(rm); li.appendChild(actions);
        }
        list.appendChild(li);
      });
      var recent = await api('/rest/v1/rpc/list_admin_setup_codes', {method: 'POST', body: {}});
      if (recent.length) codes.appendChild(el('li', 'admin-meta', 'সাম্প্রতিক সেটআপ কোড:'));
      recent.forEach(function (c) {
        var used = c.used_at ? 'ব্যবহার হয়েছে ' + fmt(c.used_at) : (Date.parse(c.expires_at) < Date.now() ? 'মেয়াদ শেষ' : 'অপেক্ষায় · শেষ ' + fmt(c.expires_at));
        codes.appendChild(el('li', 'admin-meta', '• ' + (c.note || 'নাম ছাড়া') + ' — ' + used));
      });
    } catch (e) { if (e.message !== 'signed_out') say('অ্যাডমিন তালিকা লোড হয়নি।', 'error'); }
  }
  $('codeForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var f = ev.target;
    try {
      var code = await api('/rest/v1/rpc/make_admin_setup_code', {method: 'POST', body: {p_note: f.elements.note.value.trim() || null}});
      $('newCodeText').textContent = code; $('newCode').hidden = false; f.reset();
      say('নতুন সেটআপ কোড তৈরি হয়েছে।', 'ok'); loadAdmins();
    } catch (e) { if (e.message !== 'signed_out') say('কোড বানানো যায়নি: ' + e.message, 'error'); }
  });
  $('copyCode').addEventListener('click', function () {
    var text = $('newCodeText').textContent;
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { say('কপি হয়েছে।', 'ok'); }, function () { say('কপি হয়নি — হাতে লিখে নাও।', 'error'); });
  });
  $('nameForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var name = ev.target.elements.name.value.trim().replace(/\s+/g, ' ');
    if (!name) return;
    try { await api('/rest/v1/site_admins?user_id=eq.' + me.id, {method: 'PATCH', body: {display_name: name}}); me.name = name; $('meName').textContent = name; say('নাম বদলানো হয়েছে।', 'ok'); loadAdmins(); }
    catch (e) { if (e.message !== 'signed_out') say('নাম বদলানো যায়নি।', 'error'); }
  });
  $('pwForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var f = ev.target;
    if (f.elements.password.value !== f.elements.password2.value) { say('দুটো পাসওয়ার্ড মেলেনি।', 'error'); return; }
    try { await api('/auth/v1/user', {method: 'PUT', body: {password: f.elements.password.value}}); f.reset(); say('পাসওয়ার্ড বদলানো হয়েছে।', 'ok'); }
    catch (e) { if (e.message !== 'signed_out') say('পাসওয়ার্ড বদলানো যায়নি: ' + e.message, 'error'); }
  });

  /* ---------- start ---------- */
  $('year').textContent = bn(new Date().getFullYear());
  try { session = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { session = null; }
  if (session && session.access_token && session.user) {
    say('লোড হচ্ছে…');
    enter().catch(function (e) { if (e.message !== 'signed_out') { $('authView').hidden = false; say('সংযোগ হয়নি — ইন্টারনেট দেখে পেজটি রিফ্রেশ করো।', 'error'); } });
  } else { $('authView').hidden = false; }
}());
