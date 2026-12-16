// Show/hide toggle for owner key fields (Boss rule: every password field has an eye).
(function () {
  var sv = (document.documentElement.lang || '').slice(0, 2) === 'sv';
  var t = sv ? { show: 'Visa', hide: 'Dölj', showL: 'Visa nyckeln', hideL: 'Dölj nyckeln' }
             : { show: 'Show', hide: 'Hide', showL: 'Show key', hideL: 'Hide key' };
  document.querySelectorAll('button[data-eye-for]').forEach(function (b) {
    var input = document.getElementById(b.getAttribute('data-eye-for'));
    if (!input) return;
    b.textContent = t.show; b.setAttribute('aria-label', t.showL);
    b.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      b.setAttribute('aria-pressed', String(show));
      b.setAttribute('aria-label', show ? t.hideL : t.showL);
      b.textContent = show ? t.hide : t.show;
    });
  });
})();
