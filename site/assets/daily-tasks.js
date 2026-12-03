/* Today's task list on the study routine page. Tasks are kept on this device (assets/study-store.js);
   unfinished tasks from earlier days wait in a separate list until moved to today or deleted. */
(function () {
  'use strict';
  var S = window.HSCStudy;
  var $ = function (id) { return document.getElementById(id); };
  var form = $('taskForm');
  if (!S || !form) return;
  var bn = S.bn, shownDay = '';

  function dayText(ms) {
    try { return new Date(ms).toLocaleDateString('bn-BD', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Dhaka'}); }
    catch (_) { return S.bdDate(ms); }
  }
  function update(change) {
    var data = S.load();
    change(data);
    // Finished tasks older than 30 days are dropped so the list and the backup code stay small.
    var cutoff = S.bdDate(Date.now() - 30 * 864e5);
    data.tasks = data.tasks.filter(function (t) { return !t.done || t.d >= cutoff; });
    if (!S.save(data)) say('ফোনের স্টোরেজে সেভ করা যাচ্ছে না। এই পেজে কাজ যোগ হবে, কিন্তু পরে নাও থাকতে পারে।');
    render();
  }
  function say(text) { $('taskStatus').textContent = text; }
  function row(t, old) {
    var li = document.createElement('li'), label = document.createElement('label'), box = document.createElement('input'), text = document.createElement('span');
    li.dataset.id = t.id;
    if (t.done) li.className = 'done';
    box.type = 'checkbox'; box.checked = t.done; box.dataset.act = 'toggle';
    text.textContent = t.t;
    label.appendChild(box); label.appendChild(text); li.appendChild(label);
    if (old) {
      var when = document.createElement('small'), move = document.createElement('button');
      when.textContent = dayText(Date.parse(t.d + 'T12:00:00+06:00'));
      move.type = 'button'; move.dataset.act = 'move'; move.textContent = 'আজকে আনো';
      label.appendChild(when); li.appendChild(move);
    }
    var del = document.createElement('button');
    del.type = 'button'; del.dataset.act = 'delete'; del.className = 'task-del'; del.textContent = '✕';
    del.setAttribute('aria-label', '“' + t.t + '” মুছে দাও');
    li.appendChild(del);
    return li;
  }
  function render() {
    var data = S.load(), today = S.bdDate();
    shownDay = today;
    var list = data.tasks.filter(function (t) { return t.d === today; });
    var old = data.tasks.filter(function (t) { return t.d < today && !t.done; });
    $('taskDate').textContent = dayText(Date.now());
    var ul = $('taskList');
    ul.textContent = '';
    list.forEach(function (t) { ul.appendChild(row(t, false)); });
    var done = list.filter(function (t) { return t.done; }).length;
    $('taskSummary').textContent = list.length ? bn(list.length) + 'টি কাজের মধ্যে ' + bn(done) + 'টি শেষ' + (done === list.length ? ' — দারুণ! 🎉' : '') : 'আজকের জন্য এখনো কোনো কাজ লেখা হয়নি।';
    var bar = $('taskBar');
    if (bar) bar.style.width = (list.length ? done / list.length * 100 : 0) + '%';
    var oldBox = $('taskOld'), oldUl = $('taskOldList');
    oldBox.hidden = !old.length;
    $('taskOldCount').textContent = bn(old.length);
    oldUl.textContent = '';
    old.forEach(function (t) { oldUl.appendChild(row(t, true)); });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('taskInput'), text = input.value.trim().slice(0, S.LIMITS.taskText);
    if (!text) { say('কাজের নাম লেখো।'); input.focus(); return; }
    update(function (data) { data.tasks.push({id: S.uid(), d: S.bdDate(), t: text, done: false}); });
    input.value = '';
    say('“' + text + '” যোগ হলো।');
    input.focus();
  });
  function act(e) {
    var el = e.target.closest('[data-act]'), li = e.target.closest('li[data-id]');
    if (!el || !li) return;
    var id = li.dataset.id, kind = el.dataset.act;
    if (kind === 'toggle' && e.type !== 'change') return;
    if (kind !== 'toggle' && e.type !== 'click') return;
    update(function (data) {
      var i = data.tasks.findIndex(function (t) { return t.id === id; });
      if (i < 0) return;
      if (kind === 'toggle') data.tasks[i].done = !data.tasks[i].done;
      if (kind === 'move') { var moved = data.tasks.splice(i, 1)[0]; moved.d = S.bdDate(); data.tasks.push(moved); }
      if (kind === 'delete') data.tasks.splice(i, 1);
    });
    say(kind === 'delete' ? 'কাজটি মুছে ফেলা হলো।' : kind === 'move' ? 'কাজটি আজকের তালিকায় আনা হলো।' : '');
  }
  ['taskList', 'taskOldList'].forEach(function (id) {
    $(id).addEventListener('change', act);
    $(id).addEventListener('click', act);
  });
  $('taskClearDone').addEventListener('click', function () {
    var today = S.bdDate();
    update(function (data) { data.tasks = data.tasks.filter(function (t) { return !(t.d === today && t.done); }); });
    say('আজকের শেষ হওয়া কাজগুলো তালিকা থেকে সরানো হলো।');
  });

  window.addEventListener('storage', function (e) { if (e.key === S.KEY) render(); });
  // A new list at midnight (Bangladesh time) even if the page stays open.
  setInterval(function () { if (S.bdDate() !== shownDay) render(); }, 60000);
  render();
})();
