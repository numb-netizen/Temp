const assert = require('node:assert/strict');
const {chromium} = require('playwright-core');

(async () => {
  const browser = await chromium.launch({headless: true, executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox']});
  try {
    {
      const page = await browser.newPage();
      const response = await page.goto('http://127.0.0.1:8765/googleb7da7b15e33059e0.html');
      assert.equal(response.status(), 200);
      assert.equal(await response.text(), 'google-site-verification: googleb7da7b15e33059e0.html');
      const bing = await page.goto('http://127.0.0.1:8765/BingSiteAuth.xml');
      assert.equal(bing.status(), 200);
      assert.equal(await bing.text(), '<?xml version="1.0"?>\n<users>\n\t<user>76A0C77A1435B5695135852A5F05F622</user>\n</users>');
      await page.close();
    }
    for (const width of [360, 1440]) {
      const page = await browser.newPage({viewport:{width,height:800}});
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      for (const name of ['science','arts','commerce','tracker','bangla','mcq-test','bangla-2','english','english-2','ict','physics','chemistry','math','biology','economics','sociology','civics','history','accounting','business','finance','marketing']) {
        await page.goto('http://127.0.0.1:8765/' + name + '.html');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `syllabus overflow ${name} ${width}`);
      }
      assert.deepEqual(errors, [], `syllabus script errors at ${width}`);
      await page.close();
    }
    // Existing chapter keys remain usable across the tracker and subject page.
    {
      const page = await browser.newPage({viewport:{width:360,height:720}});
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      await page.goto('http://127.0.0.1:8765/physics.html');
      await page.evaluate(() => localStorage.setItem('hsc2027:physics:0', '1'));
      await page.reload();
      let item = page.locator('.chap[data-subject="physics"][data-chapter="0"]');
      assert.equal(await item.getAttribute('role'), 'checkbox');
      assert.equal(await item.getAttribute('aria-checked'), 'true');
      await item.focus();
      await page.keyboard.press('Space');
      assert.equal(await item.getAttribute('aria-checked'), 'false');
      await page.keyboard.press('Enter');
      assert.equal(await item.getAttribute('aria-checked'), 'true');
      await page.goto('http://127.0.0.1:8765/tracker.html');
      item = page.locator('.chap[data-subject="physics"][data-chapter="0"]');
      assert.equal(await item.getAttribute('aria-checked'), 'true');
      assert.equal(await page.evaluate(() => localStorage.getItem('hsc2027:physics:0')), '1');
      await page.goto('http://127.0.0.1:8765/english-2.html');
      assert.ok(await page.getByText('তালিকা এখনো প্রকাশের জন্য যাচাই করা হয়নি।').count());
      assert.equal(await page.locator('.chap').count(), 0);
      await page.goto('http://127.0.0.1:8765/bangla-2.html');
      assert.equal(await page.locator('.chap[data-subject="bangla-2"]').count(), 9);
      assert.ok(await page.getByText('পূর্ণ সরকারি পাঠ্যসূচি নয়', {exact:false}).count());
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.evaluate(() => localStorage.setItem('hsc2027:bangla:0', '1'));
      let banglaItem = page.locator('.chap[data-subject="bangla-2"][data-chapter="0"]');
      await banglaItem.focus(); await page.keyboard.press('Space');
      assert.equal(await banglaItem.getAttribute('aria-checked'), 'true');
      assert.equal(await page.evaluate(() => localStorage.getItem('hsc2027:bangla-2:0')), '1');
      await page.goto('http://127.0.0.1:8765/tracker.html');
      banglaItem = page.locator('.chap[data-subject="bangla-2"][data-chapter="0"]');
      assert.equal(await banglaItem.getAttribute('aria-checked'), 'true');
      assert.equal(await page.evaluate(() => localStorage.getItem('hsc2027:bangla:0')), '1');
      await page.goto('http://127.0.0.1:8765/bangla-2.html');
      assert.equal(await page.locator('.chap[data-subject="bangla-2"][data-chapter="0"]').getAttribute('aria-checked'), 'true');
      await page.locator('.bangla2-image summary').first().click();
      assert.equal(await page.locator('.bangla2-image img').first().isVisible(), true);
      await page.close();
    }
    // Study timer, notes and today's tasks: real clicks in Chrome with a fake clock, both widths and themes.
    for (const width of [360, 1440]) {
      const page = await browser.newPage({viewport:{width, height:800}});
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.clock.install({time: new Date('2026-12-03T20:00:00+06:00')});
      await page.goto('http://127.0.0.1:8765/study-timer.html');
      assert.equal(await page.locator('#timerDisplay').textContent(), '২৫:০০');
      await page.locator('#timerChapter').selectOption('physics:1');
      await page.locator('#timerStart').click();
      await page.clock.runFor(25 * 60 * 1000 + 1000);
      await page.locator('#timerMessage').getByText('২৫ মিনিট পড়া যোগ হলো', {exact:false}).waitFor();
      assert.equal(await page.locator('#study-timer').getAttribute('data-mode'), 'short');
      assert.equal(await page.locator('#statToday').textContent(), '২৫ মিনিট');
      assert.equal(await page.locator('#weekChart li').count(), 7);
      await page.locator('#timerTick').click();
      assert.equal(await page.evaluate(() => localStorage.getItem('hsc2027:physics:1')), '1');
      await page.locator('#noteChapter').selectOption('physics:1');
      await page.locator('#noteText').fill('ডট গুণফল: A·B = AB cosθ');
      await page.locator('#noteSave').click();
      assert.equal(await page.locator('#noteList li').count(), 1);
      await page.reload();
      assert.equal(await page.locator('#statToday').textContent(), '২৫ মিনিট', 'kept after reload');
      assert.equal(await page.locator('#noteList li p').textContent(), 'ডট গুণফল: A·B = AB cosθ');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `study timer overflow ${width}`);
      await page.locator('.theme-toggle').click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.locator('#progress-backup summary').click();
      await page.locator('#backupMake').click();
      assert.match(await page.locator('#backupCode').inputValue(), /^HSC27-/);
      await page.goto('http://127.0.0.1:8765/routine.html');
      await page.locator('#taskInput').fill('ICT MCQ ২০টা');
      await page.locator('#taskForm button[type="submit"]').click();
      await page.locator('#taskList li input[type="checkbox"]').check();
      assert.equal(await page.locator('#taskSummary').textContent(), '১টি কাজের মধ্যে ১টি শেষ — দারুণ! 🎉');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `routine overflow ${width}`);
      assert.deepEqual(errors, [], `study tools script errors at ${width}`);
      await page.close();
    }
    // Feedback is in normal page flow, not the navigation or a floating overlay.
    // Intercept submissions so tests never create an issue.
    for (const width of [320, 360, 768, 1201, 1440]) {
      const page = await browser.newPage({viewport:{width, height:720}});
      let feedbackOk = false;
      await page.context().route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === 'http://127.0.0.1:8765') return route.continue();
        if (url.origin === 'https://script.google.com' && /^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname)) return route.fulfill({status:200, contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body:feedbackOk ? '{"accepted":true}' : '{"accepted":false,"error":"rate_limit"}'});
        return route.abort();
      });
      await page.goto('http://127.0.0.1:8765/index.html');
      assert.equal(await page.locator('nav a[href="feedback.html"]').count(), 0);
      assert.equal(await page.locator('footer a[href="feedback.html"]').count(), 1);
      const invite = page.locator('.feedback-invite');
      assert.equal(await invite.isVisible(), true);
      const layout = await page.evaluate(() => {
        const box = document.querySelector('.feedback-invite').getBoundingClientRect();
        const before = document.querySelector('.marquee').getBoundingClientRect();
        // Skip items hidden by the page (e.g. an expired [data-expires] news card) when finding the next block.
        let next = document.querySelector('.feedback-invite').nextElementSibling;
        while (next && next.getClientRects().length === 0) next = next.nextElementSibling;
        const after = next.getBoundingClientRect();
        return {normal: getComputedStyle(document.querySelector('.feedback-invite')).position === 'static',
          noOverlap: before.bottom <= box.top && box.bottom <= after.top,
          scrollFits: document.documentElement.scrollWidth <= innerWidth};
      });
      assert.ok(layout.normal && layout.noOverlap && layout.scrollFits, `feedback layout ${width}: ${JSON.stringify(layout)}`);
      await page.locator('.feedback-banner-link').click();
      assert.match(page.url(), /feedback\.html$/);
      await page.locator('.feedback-form button').waitFor({state:'visible'});
      await page.locator('#feedback-title-input').fill('ট্র্যাকারের সমস্যা');
      await page.locator('#feedback-body').fill('পেজটি খোলে না & আমি সাহায্য চাই।');
      await page.locator('.feedback-form button').click();
      await page.getByRole('status').getByText('এক ঘণ্টা পরে আবার চেষ্টা করো', {exact:false}).waitFor();
      assert.equal(await page.locator('#feedback-body').inputValue(), 'পেজটি খোলে না & আমি সাহায্য চাই।');
      feedbackOk = true;
      const [request] = await Promise.all([
        page.waitForRequest(req => req.url().startsWith('https://script.google.com/macros/s/') && req.method() === 'POST'),
        page.locator('.feedback-form button').click()
      ]);
      assert.deepEqual(JSON.parse(request.postData()), {title:'ট্র্যাকারের সমস্যা', body:'পেজটি খোলে না & আমি সাহায্য চাই।', name:'', email:'', site:'Temp', page:'/feedback.html', website:''});
      assert.match(request.headers()['content-type'], /^text\/plain/);
      await page.getByRole('status').getByText('সাইট পরিচালকের কাছে পৌঁছেছে', {exact:false}).waitFor();
      assert.equal(await page.locator('#feedback-body').inputValue(), '');
      await page.locator('.theme-toggle').click();
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.close();
    }
    // Without JavaScript, the button is disabled rather than claiming success.
    {
      const page = await browser.newPage({javaScriptEnabled:false, viewport:{width:360,height:720}});
      await page.goto('http://127.0.0.1:8765/feedback.html');
      assert.equal(await page.locator('.feedback-form button').isDisabled(), true);
      assert.match(await page.locator('noscript').innerText(), /JavaScript চালু করতে হবে/);
      await page.close();
    }
    // Search crawlers and users without scripting must see the content, not opacity-zero sections.
    {
      const page = await browser.newPage({javaScriptEnabled:false, viewport:{width:360,height:720}});
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      for (const name of ['index.html','physics.html']) {
        await page.goto('http://127.0.0.1:8765/'+name);
        const opacities = await page.locator('.reveal').evaluateAll(els => els.map(el => getComputedStyle(el).opacity));
        assert.ok(opacities.length && opacities.every(value => value === '1'), name);
      }
      await page.close();
    }
    // The rest of the page still initializes when the observer API is unavailable.
    {
      const page = await browser.newPage();
      await page.addInitScript(() => { delete window.IntersectionObserver; });
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      const errors=[]; page.on('pageerror', error=>errors.push(error.message));
      await page.goto('http://127.0.0.1:8765/physics.html');
      assert.notEqual(await page.locator('#year').textContent(), '');
      assert.equal(await page.locator('.reveal').first().evaluate(el => getComputedStyle(el).opacity), '1');
      assert.deepEqual(errors, []);
      await page.close();
    }
    // Theme stays usable beside the menu on narrow screens and across pages.
    for (const width of [320, 360, 1201, 1440]) {
      const page = await browser.newPage({viewport:{width, height:720}});
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      await page.goto('http://127.0.0.1:8765/index.html');
      const toggle = page.locator('.theme-toggle');
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
      assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
      await toggle.focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
      assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(244, 249, 246)');
      if (width <= 1200) {
        await page.locator('#burger').click();
        assert.equal(await page.locator('#burger').getAttribute('aria-expanded'), 'true');
        await page.locator('#navLinks a[href="science.html"]').click();
        await page.locator('.theme-toggle').waitFor({state:'visible'});
        assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
      }
      await page.goto('http://127.0.0.1:8765/teachers.html');
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
      await page.reload();
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
      for (const name of ['student-group.html', 'android-app.html', 'tracker.html', 'college-info.html', 'index.html']) {
        await page.goto('http://127.0.0.1:8765/' + name);
        assert.equal(await page.locator('html').getAttribute('data-theme'), 'light', name);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `theme overflow ${name} ${width}`);
      }
      await page.locator('.theme-toggle').click();
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
      await page.reload();
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
      await page.close();
    }
    {
      const page = await browser.newPage();
      await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {get() {throw new Error('blocked');}}));
      await page.goto('http://127.0.0.1:8765/index.html');
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
      await page.locator('.theme-toggle').click();
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
      await page.close();
    }
    for (const width of [320, 360]) {
      const page = await browser.newPage({viewport:{width, height:568}});
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      await page.goto('http://127.0.0.1:8765/index.html');
      await page.locator('#burger').click();
      assert.equal(await page.locator('#burger').getAttribute('aria-expanded'), 'true');
      await page.locator('#navLinks a[href="android-app.html"]').click();
      assert.match(page.url(), /android-app\.html$/);
      assert.equal(await page.locator('a.android-download').getAttribute('href'), 'https://github.com/numb-netizen/Temp/releases/download/android-v1.6-beta/HSC-2027-v1.6-beta.apk');
      assert.ok(await page.locator('text=স্থায়ী key দিয়ে sign করা পরীক্ষামূলক APK').count());
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `horizontal overflow at ${width}`);
      await page.close();
    }
    const webView = 'Mozilla/5.0 (Linux; Android 13; Pixel; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36';
    for (const [userAgent, isOurApp] of [[webView, false], [webView + ' HSC2027App', true]]) {
      const page = await browser.newPage({viewport:{width:360, height:640}, userAgent});
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      for (const name of ['index.html', 'dabi.html', 'science.html', 'tracker.html', 'android-app.html', 'student-group.html', 'teachers.html']) {
        await page.goto('http://127.0.0.1:8765/' + name);
        await page.locator('#burger').click();
        assert.equal(await page.locator('#navLinks a[href="android-app.html"]').isVisible(), !isOurApp, `nav ${name}: ${userAgent}`);
        assert.equal(await page.locator('footer a[href="android-app.html"]').isVisible(), !isOurApp, `footer ${name}: ${userAgent}`);
        assert.equal(await page.locator('#navLinks a[href="dabi.html"]').count(), 0);
      }
      await page.close();
    }
    {
      const page = await browser.newPage();
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      await page.goto('http://127.0.0.1:8765/dabi.html');
      assert.match(await page.title(), /পেজটি সরানো হয়েছে/);
      assert.equal(await page.locator('#support-form').count(), 0);
      await page.close();
    }
    for (const width of [320, 360, 1201]) {
      const page = await browser.newPage({viewport:{width, height:720}});
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      await page.goto('http://127.0.0.1:8765/index.html');
      await page.locator('a[href="student-group.html"]').click();
      await page.locator('#student-step').waitFor({state:'visible'});
      assert.equal(await page.locator('#student-step').isVisible(), true);
      assert.equal(await page.locator('#choice-step').isVisible(), false);
      assert.equal(await page.locator('#group-join').getAttribute('href'), null);
      assert.equal(await page.locator('#group-join-old').getAttribute('href'), null);
      await page.locator('#student-no').click();
      assert.equal(await page.locator('#not-student-step').isVisible(), true);
      assert.equal(await page.locator('#group-join').isVisible(), false);
      await page.locator('#not-student-step .group-back').click();
      await page.locator('#student-yes').click();
      assert.equal(await page.locator('#choice-step').isVisible(), true);
      assert.equal(await page.locator('#channel-join').isVisible(), true);
      assert.equal(await page.locator('#channel-join').getAttribute('href'), 'https://whatsapp.com/channel/0029VbEUympG8l5Eh3ZoBJ2E');
      await page.locator('#choose-girl').click();
      assert.equal(await page.locator('#girl-step').isVisible(), true);
      assert.equal(await page.locator('#group-join-all').isVisible(), true);
      assert.equal(await page.locator('#group-join-all').getAttribute('href'), 'https://chat.whatsapp.com/Kj4T6Y3BpDJD3j3K7kB0Yu');
      assert.equal(await page.locator('#group-join-old').getAttribute('href'), null);
      await page.locator('#girl-step .group-back').click();
      await page.locator('#choose-boy').click();
      assert.equal(await page.locator('#group-join').isVisible(), true);
      assert.equal(await page.locator('#group-join-old').isVisible(), true);
      assert.equal(await page.locator('#group-join-old').getAttribute('href'), 'https://chat.whatsapp.com/KPdaTIjQNo93DEeFTldweN?s=sw&p=a&iam=2');
      assert.equal(await page.locator('#group-join').getAttribute('href'), 'https://chat.whatsapp.com/Kj4T6Y3BpDJD3j3K7kB0Yu');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `group page overflow at ${width}`);
      await page.locator('#boy-step .group-back').click();
      assert.equal(await page.locator('#group-join').getAttribute('href'), null);
      assert.equal(await page.locator('#group-join-old').getAttribute('href'), null);
      await page.close();
    }
    for (const width of [320, 360, 1201]) {
      const page = await browser.newPage({viewport:{width, height:720}});
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      await page.goto('http://127.0.0.1:8765/index.html');
      await page.locator('a[href="teachers.html"]').click();
      await page.locator('#teacher-principal').waitFor({state:'visible'});
      const card = page.locator('#teacher-principal');
      const number = card.locator('a[href="tel:01712612992"]');
      assert.equal(await number.isVisible(), false);
      await card.locator('summary').click();
      assert.equal(await number.isVisible(), true);
      await card.locator('summary').click();
      assert.equal(await number.isVisible(), false);
      const council = page.locator('.council-card').first();
      assert.equal(await council.locator('a').isVisible(), false);
      await council.locator('summary').click();
      assert.equal(await council.locator('a').isVisible(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `teachers overflow at ${width}`);
      await page.close();
    }
    for (const width of [320, 360, 1201]) {
      const page = await browser.newPage({viewport:{width, height:720}});
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      for (const name of ['college-info.html', 'college-routine.html', 'honours-info.html', 'hsc-2027-routine.html']) {
        await page.goto('http://127.0.0.1:8765/index.html');
        await page.locator(`a[href="${name}"]`).first().click();
        assert.match(page.url(), new RegExp(name.replace('.', '\.') + '$'));
        for (const details of await page.locator('.booklet-source').all()) {
          await details.locator('summary').click();
          const image = details.locator('img');
          await image.scrollIntoViewIfNeeded();
          await page.waitForFunction(img => img.complete && img.naturalWidth > 0, await image.elementHandle());
          assert.equal(await image.isVisible(), true);
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${name} overflow at ${width}`);
      }
      await page.close();
    }
    for (const width of [320, 360, 1201]) {
      for (const reducedMotion of ['reduce', 'no-preference']) {
        const page = await browser.newPage({viewport:{width, height:720}, reducedMotion});
        await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
        await page.goto('http://127.0.0.1:8765/index.html');
        assert.equal(await page.locator('.hero-spark').count(), reducedMotion === 'reduce' ? 0 : (width < 600 ? 7 : 12));
        assert.equal(await page.locator('.hero-sparkles').getAttribute('aria-hidden'), 'true');
        assert.equal(await page.locator('.hero-sparkles').evaluate(el => getComputedStyle(el).pointerEvents), 'none');
        assert.equal(await page.locator('.hero-orbits').getAttribute('aria-hidden'), 'true');
        assert.equal(await page.locator('.hero-orbits').evaluate(el => getComputedStyle(el).pointerEvents), 'none');
        assert.equal(await page.locator('.hero-ambient').getAttribute('aria-hidden'), 'true');
        assert.equal(await page.locator('.hero-ambient').evaluate(el => getComputedStyle(el).pointerEvents), 'none');
        const ambientSelectors = ['.aurora-one', '.ambient-trace', '.comet-one'];
        const ambientNames = () => Promise.all(ambientSelectors.map(selector => page.locator(selector).evaluate(el => getComputedStyle(el).animationName)));
        const effectSelectors = ['.orbit-one', '.hero .grad', '.cd-card', '.dabi-teaser[data-motion="bob"] .dabi-teaser-icon', '.dabi-teaser[data-motion="pulse"] .dabi-teaser-icon'];
        const effectNames = () => Promise.all(effectSelectors.map(selector => page.locator(selector).first().evaluate(el => getComputedStyle(el).animationName)));
        if (reducedMotion === 'reduce') {
          assert.equal(await page.locator('.hero-ambient').isVisible(), false);
          assert.deepEqual(await ambientNames(), ambientSelectors.map(() => 'none'));
          assert.deepEqual(await effectNames(), effectSelectors.map(() => 'none'));
          assert.equal(await page.locator('.hero-orbits').isVisible(), false);
          assert.equal(await page.locator('h2.title').first().evaluate(el => getComputedStyle(el).animationName), 'none');
          assert.equal(await page.locator('.motion-toggle').isVisible(), false);
          assert.deepEqual(await page.locator('.marquee-track').evaluate(el => { const c = getComputedStyle(el); const speed = (el.scrollWidth / 2) / parseFloat(c.animationDuration); return [c.animationName, c.animationIterationCount, Math.abs(speed - 60) < 1]; }), ['scroll', 'infinite', true], 'marquee keeps scrolling at 60 px/s when animations are off');
          assert.equal(await page.locator('.reveal').first().evaluate(el => getComputedStyle(el).opacity), '1');
        } else {
          assert.equal(await page.locator('.hero-ambient').isVisible(), true);
          assert.deepEqual(await ambientNames(), ['aurora-drift', 'trace-flow', 'comet-pass']);
          assert.deepEqual(await effectNames(), ['orbit-spin', 'color-flow', 'card-glow', 'icon-bob', 'icon-pulse']);
          await page.locator('.motion-toggle').click();
          assert.equal(await page.locator('.hero-ambient').isVisible(), false);
          assert.deepEqual(await ambientNames(), ambientSelectors.map(() => 'none'));
          assert.deepEqual(await effectNames(), effectSelectors.map(() => 'none'));
          assert.equal(await page.locator('.hero-orbits').isVisible(), false);
          assert.equal(await page.locator('.motion-toggle').textContent(), 'অ্যানিমেশন চালু');
          assert.deepEqual(await page.locator('.marquee-track').evaluate(el => { const c = getComputedStyle(el); const speed = (el.scrollWidth / 2) / parseFloat(c.animationDuration); return [c.animationName, c.animationIterationCount, Math.abs(speed - 60) < 1]; }), ['scroll', 'infinite', true], 'marquee keeps scrolling at 60 px/s when animations are off');
          assert.equal(await page.locator('h2.title').first().evaluate(el => getComputedStyle(el).animationName), 'none');
          await page.goto('http://127.0.0.1:8765/commerce.html');
          assert.equal(await page.locator('h1').evaluate(el => getComputedStyle(el).animationName), 'none');
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `commerce overflow at ${width}`);
          await page.goto('http://127.0.0.1:8765/index.html');
          await page.reload();
          assert.equal(await page.locator('.motion-toggle').textContent(), 'অ্যানিমেশন চালু');
          await page.locator('.motion-toggle').click();
          assert.equal(await page.locator('.motion-toggle').textContent(), 'অ্যানিমেশন বন্ধ');
          assert.deepEqual(await effectNames(), ['orbit-spin', 'color-flow', 'card-glow', 'icon-bob', 'icon-pulse']);
          assert.equal(await page.locator('.hero-ambient').isVisible(), true);
          assert.deepEqual(await ambientNames(), ['aurora-drift', 'trace-flow', 'comet-pass']);
          assert.equal(await page.locator('h2.title').first().evaluate(el => getComputedStyle(el).animationName), 'heading-color-flow');
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `motion home overflow at ${width}`);
        await page.locator('a[href="student-group.html"]').click();
        assert.match(page.url(), /student-group\.html$/);
        await page.close();
      }
    }
    // Live MCQ test: a mocked Supabase reply drives a full attempt; an aborted request shows a retry.
    for (const width of [320, 360, 1440]) {
      const page = await browser.newPage({viewport:{width, height:800}});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      let online = false, requested = '';
      const rows = [0, 6, 29].flatMap(ch => [1, 2, 3].map(i => ({code:`bangla-${String(ch).padStart(3, '0')}-00${i}`, chapter_no:ch,
        stem:`<b>প্রশ্ন ${ch}-${i}</b>`, option_a:'ক উত্তর', option_b:'খ উত্তর', option_c:'গ উত্তর', option_d:'ঘ উত্তর', correct:'b', explanation:'নমুনা ব্যাখ্যা', difficulty:'easy'})));
      await page.context().route('**/*', route => {
        const url = route.request().url();
        if (url.startsWith('http://127.0.0.1:8765/')) return route.continue();
        if (online && url.startsWith('https://jwzznffykcxghigkwzab.supabase.co/rest/v1/mcq_questions?')) {
          requested = url;
          return route.fulfill({status:200, contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body:JSON.stringify(rows)});
        }
        return route.abort();
      });
      await page.goto('http://127.0.0.1:8765/mcq-test.html');
      await page.locator('#mcqRetry').waitFor({state:'visible'});
      assert.match(await page.locator('#mcqStatus').textContent(), /লোড করা যায়নি/);
      assert.equal(await page.locator('#mcqStart').isDisabled(), true);
      online = true;
      assert.equal(await page.locator('#mcqAgain').isVisible(), false, 'hidden buttons stay hidden despite .btn display');
      await page.locator('#mcqRetry').click();
      await page.waitForFunction(() => !document.getElementById('mcqStart').disabled);
      assert.equal(await page.locator('#mcqRetry').isVisible(), false);
      assert.doesNotMatch(requested, /source_note/);
      assert.match(await page.locator('#mcqStatus').textContent(), /৯টি প্রশ্ন/);
      await page.selectOption('#mcqChapter', '6');
      assert.match(await page.locator('#mcqStatus').textContent(), /৩টি প্রশ্ন/);
      await page.selectOption('#mcqChapter', '1');
      assert.equal(await page.locator('#mcqStart').isDisabled(), true, 'chapter without questions cannot start');
      await page.selectOption('#mcqChapter', 'all');
      await page.locator('#mcqStart').click();
      assert.equal(await page.locator('.mcq-q').count(), 9);
      assert.equal(await page.locator('.mcq-q legend b').count(), 0, 'stems are plain text');
      const legends = await page.locator('.mcq-q legend').allTextContents();
      await page.locator('.mcq-q').nth(0).locator('input[value="b"]').check();
      await page.locator('.mcq-q').nth(1).locator('input[value="a"]').check();
      // The third choice on a question locks it.
      const q2 = page.locator('.mcq-q').nth(2);
      await q2.locator('input[value="a"]').check();
      await q2.locator('input[value="b"]').check();
      assert.match(await q2.locator('.mcq-picks').textContent(), /আর ১ বার/);
      assert.equal(await q2.locator('input[value="c"]').isDisabled(), false);
      await q2.locator('input[value="c"]').check();
      assert.match(await q2.locator('.mcq-picks').textContent(), /লক/);
      assert.equal(await q2.locator('input:disabled').count(), 4, 'locked after the 3rd choice');
      assert.equal(await q2.locator('input[value="c"]').isChecked(), true);
      assert.match(await page.locator('#mcqTimeLeft').textContent(), /^০[৫৬]:[০-৫][০-৯]$/, '9 questions × 40 s = 6 minutes');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `mcq quiz overflow at ${width}`);
      await page.locator('#mcqSubmit').click();
      assert.match(await page.locator('#mcqScore').textContent(), /১ \/ ৯/);
      assert.match(await page.locator('#mcqScore').textContent(), /উত্তর দাওনি ৬টি/);
      assert.doesNotMatch(await page.locator('#mcqScore').textContent(), /সময় শেষ/);
      assert.equal(await page.locator('.mcq-opt.is-right').count(), 9);
      assert.equal(await page.locator('.mcq-opt.is-wrong').count(), 2);
      assert.equal(await page.locator('.mcq-explain').count(), 9);
      assert.ok(legends.length === 9);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `mcq result overflow at ${width}`);
      assert.equal(await page.locator('#mcqSubmit').isVisible(), false);
      assert.equal(await page.locator('#mcqAgain').isVisible(), true);
      await page.locator('#mcqAgain').click();
      assert.equal(await page.locator('#mcqSetup').isVisible(), true);
      assert.deepEqual(errors, [], `mcq script errors at ${width}`);
      await page.close();
    }
    // When the timer reaches zero the answers are submitted automatically.
    {
      const page = await browser.newPage({viewport:{width:360, height:800}});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.clock.install();
      const rows = [1, 2, 3, 4].map(i => ({code:`bangla-000-00${i}`, chapter_no:0, stem:`প্রশ্ন ${i}`, option_a:'এক', option_b:'দুই', option_c:'তিন', option_d:'চার', correct:'a', explanation:null, difficulty:'easy'}));
      await page.context().route('**/*', route => {
        const url = route.request().url();
        if (url.startsWith('http://127.0.0.1:8765/')) return route.continue();
        if (url.startsWith('https://jwzznffykcxghigkwzab.supabase.co/rest/v1/mcq_questions?')) return route.fulfill({status:200, contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body:JSON.stringify(rows)});
        return route.abort();
      });
      await page.goto('http://127.0.0.1:8765/mcq-test.html');
      assert.match(await page.locator('#mcqTimeInfo').textContent(), /১০টি প্রশ্নে ৬ মিনিট ৪০ সেকেন্ড/);
      await page.selectOption('#mcqCount', '30');
      assert.match(await page.locator('#mcqTimeInfo').textContent(), /৩০টি প্রশ্নে ২০ মিনিট$/);
      await page.locator('#mcqStart:not([disabled])').waitFor();
      await page.locator('#mcqStart').click();
      assert.equal(await page.locator('.mcq-q').count(), 4);
      assert.equal(await page.locator('#mcqTimeLeft').textContent(), '০২:৪০', '4 questions × 40 s');
      await page.locator('.mcq-q').nth(0).locator('input[value="a"]').check();
      await page.clock.runFor(100 * 1000);
      assert.equal(await page.locator('#mcqTimer.is-low').count(), 1, 'last minute is highlighted');
      assert.equal(await page.locator('#mcqTimeNote').textContent(), 'আর ১ মিনিট বাকি!');
      await page.clock.runFor(61 * 1000);
      await page.locator('#mcqScore:not([hidden])').waitFor();
      assert.match(await page.locator('#mcqScore').textContent(), /সময় শেষ.*১ \/ ৪/);
      assert.equal(await page.locator('#mcqTimeLeft').textContent(), '০০:০০');
      assert.equal(await page.locator('#mcqSubmit').isVisible(), false);
      assert.deepEqual(errors, []);
      await page.close();
    }
    for (const width of [1201, 1440]) {
      const page = await browser.newPage({viewport:{width, height:900}});
      await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:8765/') ? route.continue() : route.abort());
      await page.goto('http://127.0.0.1:8765/index.html');
      const result = await page.evaluate(() => {
        const brand = document.querySelector('nav .brand').getBoundingClientRect();
        const links = document.querySelector('#navLinks').getBoundingClientRect();
        const toggle = document.querySelector('.theme-toggle').getBoundingClientRect();
        return {noOverlap: brand.right <= links.left && links.right <= toggle.left, fits: toggle.right <= innerWidth};
      });
      assert.ok(result.noOverlap && result.fits, `desktop nav overflow at ${width}: ${JSON.stringify(result)}`);
      assert.ok(await page.locator('#navLinks a[href="android-app.html"]').isVisible());
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
