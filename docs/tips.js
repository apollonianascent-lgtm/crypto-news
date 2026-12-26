// Tips page: pattern filters + active jump-bar highlight
(function () {
  'use strict';
  var buttons = Array.prototype.slice.call(document.querySelectorAll('.filters button[data-filter]'));
  var cards = Array.prototype.slice.call(document.querySelectorAll('#pgrid .pcard'));
  var status = document.getElementById('filterstatus');
  function apply(filter) {
    var shown = 0;
    cards.forEach(function (c) {
      var ok = filter === 'all' || c.getAttribute('data-kind') === filter;
      c.hidden = !ok;
      if (ok) shown++;
    });
    buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-filter') === filter)); });
    if (status) status.textContent = shown + ' patterns shown';
  }
  buttons.forEach(function (b) {
    b.addEventListener('click', function () { apply(b.getAttribute('data-filter')); });
  });

  // Highlight the jump pill for the section currently in view
  var links = Array.prototype.slice.call(document.querySelectorAll('#jumps a'));
  var sections = links.map(function (a) { return document.querySelector(a.getAttribute('href')); }).filter(Boolean);
  function onScroll() {
    var y = window.scrollY + 90;
    var current = null;
    sections.forEach(function (s) { if (s.offsetTop <= y) current = s.id; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = sections.length ? sections[sections.length - 1].id : current;
    links.forEach(function (a) { a.classList.toggle('active', a.getAttribute('href') === '#' + current); });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();
})();
