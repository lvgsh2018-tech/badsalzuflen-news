/* Schaufenster: ein großes Fenster, die laufenden Anzeigen ziehen einzeln durch, alle 5 Sekunden die nächste.
   Zufällige Reihenfolge, damit jede Firma gleich oft vorne steht; zum Schluss kommt das eigene Werbeband.
   Hält an bei Maus, Tastatur, Berührung, außerhalb des Bildschirms und über die Pause-Taste.
   Ohne Anzeigen bleibt das Werbeband allein stehen. */
(function () {
  var TAKT = 5000, NACH_BERUEHRUNG = 10000;
  function ico(d, c) { return '<svg class="' + (c || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; }
  function mischen(l) { l = l.slice(); for (var i = l.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = l[i]; l[i] = l[j]; l[j] = t; } return l; }

  window.BSNSchaufenster = function (ads, band) {
    if (!ads.length || !band) return;
    ads = mischen(ads);
    var teaser = band.querySelector('.wb-teaser').cloneNode(true);
    teaser.querySelectorAll('[id]').forEach(function (e) { e.removeAttribute('id'); });
    var folien = ads.map(function (a) { return BSNAnzeigen.html(a); }).concat(teaser.outerHTML);
    function liste(kopie) { return folien.map(function (h) { return '<li' + (kopie ? ' aria-hidden="true"' : '') + '>' + h + '</li>'; }).join(''); }
    var w = document.createElement('section'); w.className = 'wb-teaser-wrap sf-wrap'; w.setAttribute('aria-label', 'Werbung');
    w.innerHTML = '<div class="container sf"><div class="sf-fenster"><ul class="sf-bahn">' + liste() + liste(true) + '</ul>' +
      '<div class="sf-tasten">' +
      '<button type="button" data-t="zurueck" aria-label="Vorherige Anzeige">' + ico('<path d="m15 6-6 6 6 6"/>') + '</button>' +
      '<button type="button" data-t="pause" aria-label="Wechsel anhalten" aria-pressed="false">' + ico('<path d="M9 6v12M15 6v12"/>', 'sf-halt') + ico('<path d="M8 5.5v13l10-6.5Z"/>', 'sf-weiter-an') + '</button>' +
      '<button type="button" data-t="vor" aria-label="Nächste Anzeige">' + ico('<path d="m9 6 6 6-6 6"/>') + '</button></div></div></div>';
    band.replaceWith(w);

    var bahn = w.querySelector('.sf-bahn'), pause = w.querySelector('[data-t=pause]');
    var ruhig = matchMedia('(prefers-reduced-motion: reduce)');
    /* Die zweite Runde ist eine Kopie: so geht es nach der letzten Anzeige ohne Rücksprung weiter */
    bahn.querySelectorAll('[aria-hidden] a').forEach(function (a) { a.tabIndex = -1; });
    function schritt() { return bahn.children[1].offsetLeft - bahn.children[0].offsetLeft; }
    function runde() { return schritt() * folien.length; }
    function springen(x) { bahn.scrollTo({ left: x, behavior: 'instant' }); }
    function weiter(r) {
      var s = schritt(), R = runde(), x = bahn.scrollLeft;
      if (!s) return;
      if (x >= R - 2) { x -= R; springen(x); }
      if (r < 0 && x < s / 2) { x += R; springen(x); }
      bahn.scrollTo({ left: (Math.round(x / s) + r) * s, behavior: ruhig.matches ? 'instant' : 'smooth' });
    }

    var gehalten = false, drauf = false, sichtbar = false, ruheBis = 0;
    function setPause(p) { gehalten = p; pause.setAttribute('aria-pressed', p); pause.setAttribute('aria-label', p ? 'Wechsel fortsetzen' : 'Wechsel anhalten'); }
    setPause(ruhig.matches);
    w.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') drauf = true; });
    w.addEventListener('pointerleave', function () { drauf = false; });
    ['touchstart', 'wheel'].forEach(function (n) { bahn.addEventListener(n, function () { ruheBis = Date.now() + NACH_BERUEHRUNG; }, { passive: true }); });
    w.querySelector('.sf-tasten').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b === pause) return setPause(!gehalten);
      ruheBis = Date.now() + NACH_BERUEHRUNG; weiter(b.dataset.t === 'vor' ? 1 : -1);
    });
    new IntersectionObserver(function (e) { sichtbar = e[0].isIntersecting; }, { threshold: .4 }).observe(bahn);
    setInterval(function () {
      var fokus = w.contains(document.activeElement) && document.activeElement.matches(':focus-visible');
      if (gehalten || drauf || fokus || !sichtbar || document.hidden || Date.now() < ruheBis) return;
      weiter(1);
    }, TAKT);
    return w;
  };
})();
