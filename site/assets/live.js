// Live home-page content (notices, scrolling text, quick links) managed by the site admins.
// Items are read from the "mcq exam" Supabase project with the public (publishable) key.
// Row-level security only returns published items inside their start/end window.
// The last good copy is kept in localStorage so the app still shows it offline.
// Everything is built with textContent — admin text is never parsed as HTML.
(function (root) {
  'use strict';
  var SB = 'https://jwzznffykcxghigkwzab.supabase.co';
  var KEY = 'sb_publishable_RpGFHEBdwg1-7a47ZFy07w_RYh_iZby';
  var API = SB + '/rest/v1/site_items?select=id,kind,title,body,url,image_path,icon,starts_at,ends_at,sort,created_at' +
    '&order=sort.asc,created_at.desc&limit=60';
  var CACHE = 'hsc-live-items-v1';

  function safeUrl(u) {
    u = String(u || '').trim();
    if (/^https:\/\/[^\s"<>]+$/.test(u) && u.length <= 500) return u;
    if (/^[a-z0-9-]+\.html(#[a-z0-9-]+)?$/.test(u)) return u;
    return '';
  }
  function imageUrl(p) {
    return /^notices\/[a-z0-9-]+\.(webp|jpg|png)$/.test(String(p || '')) ? SB + '/storage/v1/object/public/site-media/' + p : '';
  }
  function isLive(item, now) {
    var s = item.starts_at ? Date.parse(item.starts_at) : NaN, e = item.ends_at ? Date.parse(item.ends_at) : NaN;
    return !(s > now) && !(e <= now);
  }
  function clean(items, now) {
    if (!Array.isArray(items)) return [];
    return items.filter(function (it) {
      return it && typeof it.title === 'string' && it.title.trim() && ['notice', 'marquee', 'link'].indexOf(it.kind) >= 0 && isLive(it, now);
    });
  }
  function bnDate(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    try { return d.toLocaleDateString('bn-BD', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka'}); }
    catch (e) { return d.toISOString().slice(0, 10); }
  }
  function el(doc, tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  // Paragraphs split on blank lines; single line breaks are kept with <br>.
  function paragraphs(doc, text) {
    var out = [];
    String(text || '').split(/\n\s*\n/).forEach(function (block) {
      block = block.trim();
      if (!block) return;
      var p = el(doc, 'p');
      block.split('\n').forEach(function (line, i) {
        if (i) p.appendChild(doc.createElement('br'));
        p.appendChild(doc.createTextNode(line));
      });
      out.push(p);
    });
    return out;
  }
  function linkAttrs(a, url) {
    a.setAttribute('href', url);
    if (/^https:/.test(url)) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); }
  }

  function renderNotices(doc, box, list) {
    var holder = box.querySelector('[data-live-list]');
    holder.textContent = '';
    list.forEach(function (it) {
      var card = el(doc, 'article', 'live-notice');
      var text = el(doc, 'div', 'live-notice-text');
      text.appendChild(el(doc, 'div', 'eyebrow', 'নোটিশ' + (bnDate(it.starts_at || it.created_at) ? ' · ' + bnDate(it.starts_at || it.created_at) : '')));
      text.appendChild(el(doc, 'h3', null, it.title.trim()));
      paragraphs(doc, it.body).forEach(function (p) { text.appendChild(p); });
      var url = safeUrl(it.url);
      if (url) { var a = el(doc, 'a', 'exam-notice-link', 'বিস্তারিত দেখো ↗'); linkAttrs(a, url); text.appendChild(a); }
      card.appendChild(text);
      var img = imageUrl(it.image_path);
      if (img) {
        var fig = el(doc, 'figure', 'live-notice-figure'), link = el(doc, 'a'), pic = el(doc, 'img');
        linkAttrs(link, img);
        pic.setAttribute('src', img); pic.setAttribute('loading', 'lazy'); pic.setAttribute('decoding', 'async');
        pic.setAttribute('alt', it.title.trim() + ' — নোটিশের ছবি');
        link.appendChild(pic); fig.appendChild(link);
        fig.appendChild(el(doc, 'figcaption', null, 'বড় করে দেখতে ছবিতে চাপো'));
        card.appendChild(fig);
        card.className += ' has-figure';
      }
      holder.appendChild(card);
    });
    box.hidden = !list.length;
  }
  function renderLinks(doc, box, list) {
    box.textContent = '';
    list.forEach(function (it) {
      var url = safeUrl(it.url);
      if (!url) return;
      var wrap = el(doc, 'div', 'wrap'), a = el(doc, 'a', 'dabi-teaser');
      a.setAttribute('data-motion', 'pulse');
      linkAttrs(a, url);
      a.appendChild(el(doc, 'span', 'dabi-teaser-icon', (it.icon || '🔗').trim() || '🔗')).setAttribute('aria-hidden', 'true');
      var copy = el(doc, 'span');
      copy.appendChild(el(doc, 'strong', null, it.title.trim()));
      if (it.body && it.body.trim()) copy.appendChild(el(doc, 'small', null, it.body.trim().split('\n')[0]));
      a.appendChild(copy);
      a.appendChild(el(doc, 'span', null, /^https:/.test(url) ? '↗' : '→')).setAttribute('aria-hidden', 'true');
      wrap.appendChild(a);
      box.appendChild(wrap);
    });
    box.hidden = !box.firstChild;
  }
  function render(doc, items, setMarquee) {
    var notices = items.filter(function (i) { return i.kind === 'notice'; });
    var links = items.filter(function (i) { return i.kind === 'link'; });
    var words = items.filter(function (i) { return i.kind === 'marquee'; }).map(function (i) { return i.title.trim(); });
    var nBox = doc.getElementById('liveNotices'), lBox = doc.getElementById('liveLinks');
    if (nBox) renderNotices(doc, nBox, notices);
    if (lBox) renderLinks(doc, lBox, links);
    // Admin scrolling lines replace the default words; with none, the defaults come back.
    if (typeof setMarquee === 'function') setMarquee(words);
  }

  var api = {safeUrl: safeUrl, imageUrl: imageUrl, isLive: isLive, clean: clean, render: render, paragraphs: paragraphs};
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }

  var doc = root.document;
  function show(items) { render(doc, clean(items, Date.now()), root.hscSetMarquee); }
  var cached = null;
  try { cached = JSON.parse(root.localStorage.getItem(CACHE) || 'null'); } catch (e) { cached = null; }
  if (cached && Array.isArray(cached.items)) show(cached.items);
  if (!root.fetch) return;
  var ctrl = root.AbortController ? new root.AbortController() : null;
  var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 9000);
  root.fetch(API, {headers: {apikey: KEY}, cache: 'no-store', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined})
    .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
    .then(function (items) {
      if (!Array.isArray(items)) return;
      try { root.localStorage.setItem(CACHE, JSON.stringify({saved: Date.now(), items: items})); } catch (e) { /* storage optional */ }
      show(items);
    })
    .catch(function () { /* offline or blocked: keep the cached copy or the static page */ })
    .then(function () { clearTimeout(timer); });
}(typeof window !== 'undefined' ? window : this));
