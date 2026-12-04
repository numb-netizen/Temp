(() => {
  const steps = ['student', 'not-student', 'choice', 'girl', 'boy'];
  const links = [
    [document.getElementById('group-join-old'), 'https://chat.whatsapp.com/KPdaTIjQNo93DEeFTldweN?s=sw&p=a&iam=2'],
    [document.getElementById('group-join'), 'https://chat.whatsapp.com/Kj4T6Y3BpDJD3j3K7kB0Yu'],
    // Group 2 is open to every student, so it is also offered on the girls' step.
    [document.getElementById('group-join-all'), 'https://chat.whatsapp.com/Kj4T6Y3BpDJD3j3K7kB0Yu', 'girl']
  ];
  function show(step) {
    for (const name of steps) document.getElementById(name + '-step').hidden = name !== step;
    for (const [join, link, on = 'boy'] of links) {
      if (step === on) join.setAttribute('href', link);
      else join.removeAttribute('href');
    }
    document.querySelector('#' + step + '-step h2').focus();
  }
  document.getElementById('student-yes').addEventListener('click', () => show('choice'));
  document.getElementById('student-no').addEventListener('click', () => show('not-student'));
  document.getElementById('choose-girl').addEventListener('click', () => show('girl'));
  document.getElementById('choose-boy').addEventListener('click', () => show('boy'));
  document.querySelectorAll('[data-back]').forEach(button => button.addEventListener('click', () => show(button.dataset.back)));
})();
