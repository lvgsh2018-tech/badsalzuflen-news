/* Weihnachtsfassung: am 26.12.2026 auf Lennarts Wunsch vorzeitig beendet (geplant war bis 27.12.), seitdem sieht die Seite
   von selbst wieder normal aus. Läuft im Kopf jeder Seite vor theme.js.
   Früher beenden: BIS auf ein vergangenes Datum setzen. Zum Testen nur auf dem eigenen Rechner: ?tag=2026-12-28 */
(function () {
  var BIS = '2026-12-25';
  var tag = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && (location.search.match(/[?&]tag=(\d{4}-\d\d-\d\d)/) || [])[1];
  if (!tag) {
    try { tag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { tag = new Date().toISOString().slice(0, 10); }
  }
  if (tag > BIS) return;
  var root = document.documentElement;
  root.classList.add('weihnachten');
  var seite = location.pathname.replace(/^\//, '').replace(/\.html$/, '');
  if (/^(index)?$|^(termine|werbung|angebot|team|kontakt)$/.test(seite)) root.classList.add('mit-schnee');
  var alle = document.querySelectorAll('link[rel="stylesheet"]'), neu = '';
  for (var i = 0; i < alle.length; i++) {
    var m = (alle[i].getAttribute('href') || '').match(/assets\/css\/(style|wetter|news|anzeigen|werbung)\.css/);
    if (m) neu += '<link rel="stylesheet" href="assets/css/weihnachten/' + m[1] + '.css?v=1">';
  }
  document.write(neu + '<link rel="stylesheet" href="assets/css/weihnachten.css?v=3">');
})();
