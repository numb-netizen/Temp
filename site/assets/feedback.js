(function () {
  var form = document.getElementById('feedback-form');
  var status = document.getElementById('feedback-status');
  if (!form || !status) return;
  var button = form.querySelector('button[type="submit"]');
  button.disabled = false;
  // Google Apps Script web app owned by the site maintainer. It e-mails each message to
  // the owner's own inbox; the address itself lives only inside that Google account.
  var endpoint = 'https://script.google.com/macros/s/AKfycbw3tHCOgdv2brR87JVGsVRZuXZJgn1IpvnbTUnnEBWFLz_t72gqwdGFbe3HLa-LOe22/exec';
  var RATE = 'এখন অনেক মতামত এসেছে। এক ঘণ্টা পরে আবার চেষ্টা করো।';
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    var title = form.elements.title.value.trim(), body = form.elements.body.value.trim();
    if (!title || !body) { status.textContent = 'বিষয় ও মতামত দুটোই লিখো।'; return; }
    var name = form.elements.name ? form.elements.name.value.trim() : '', email = form.elements.email ? form.elements.email.value.trim() : '';
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { status.textContent = 'ইমেইল ঠিকানাটি ঠিক নেই। ঠিক করে লেখো অথবা ঘরটি খালি রাখো।'; return; }
    button.disabled = true;
    status.textContent = 'পাঠানো হচ্ছে…';
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 20000);
    try {
      // text/plain keeps this a "simple" CORS request (Apps Script cannot answer preflights).
      var payload = {title:title, body:body, name:name, email:email, site:'Temp', page:location.pathname, website:form.elements.website ? form.elements.website.value : ''};
      var response = await fetch(endpoint, {method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body:JSON.stringify(payload), signal:controller.signal, redirect:'follow', credentials:'omit'});
      var result = await response.json();
      if (result && result.error === 'rate_limit') throw new Error(RATE);
      if (!response.ok || !result || result.accepted !== true) throw new Error('failed');
      if (form.elements.title.value.trim() === title && form.elements.body.value.trim() === body) form.reset();
      status.textContent = 'তোমার মতামত সাইট পরিচালকের কাছে পৌঁছেছে। ধন্যবাদ!';
    } catch (error) {
      status.textContent = error.message === RATE ? RATE : 'মতামত পৌঁছেছে কি না নিশ্চিত হওয়া যায়নি। লেখা রয়ে গেছে; আবার পাঠালে একই মতামত দুবার যেতে পারে।';
    } finally { clearTimeout(timer); button.disabled = false; }
  });
}());
