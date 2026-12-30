/* Redaktionsbereich: Übersicht, Beitragsliste, Editor. */
(function () {
  var R = window.BSNR, esc = R.esc, view = document.getElementById('view');
  var articles = null, zahlen = null, zahlenStand = 0, zahlenLaden = false, pushN = null, dirty = false;
  /* aktiv: gerade offener Bereich. lauf zählt bei jedem Wechsel hoch – kommt eine Antwort erst danach an,
     darf sie die neue Seite nicht mehr überschreiben. */
  var aktiv = '', lauf = 0;
  /* Rolle: 'chef' darf alles, 'redaktion' alles außer Werbung (siehe supabase/rollen.sql). */
  var rolle = 'chef', NUR_CHEF = ['werbung', 'anzeige'];
  function darf(bereich) { return rolle === 'chef' || (rolle === 'redaktion' && NUR_CHEF.indexOf(bereich) < 0); }
  var CREDITS = ['Foto: Stadt Bad Salzuflen', 'Foto: Lennart Schleef', 'Foto: Leonard Lefhalm', 'Foto: Mathis Matysiok', 'Symbolbild', 'Symbolbild (KI-generiert)'];

  /* ---------- Hilfen ---------- */
  function toast(msg, bad) {
    var t = document.getElementById('toast'); t.textContent = msg; t.className = 'toast' + (bad ? ' err' : ''); t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.hidden = true; }, 3200);
  }
  function ask(o) {
    return new Promise(function (res) {
      var d = document.getElementById('dlg');
      document.getElementById('dlgTitle').textContent = o.title;
      document.getElementById('dlgText').textContent = o.text || '';
      var f = document.getElementById('dlgField'), i = document.getElementById('dlgInput');
      f.hidden = !o.input; i.value = o.value || ''; document.getElementById('dlgLabel').textContent = o.label || '';
      var yes = document.getElementById('dlgYes'); yes.textContent = o.yes || 'OK';
      yes.className = 'btn btn-sm ' + (o.danger ? 'btn-danger' : 'btn-primary');
      d.onclose = function () { res(d.returnValue === 'ok' ? (o.input ? i.value.trim() : true) : null); };
      d.showModal(); if (o.input) i.focus();
    });
  }
  /* Mitteilung an alle, die sie eingeschaltet haben – nur nach Rückfrage. */
  function notify(a) {
    return BSN.pushCount().catch(function () { return 0; }).then(function (n) {
      if (!n) return null;
      return ask({
        title: 'Leser benachrichtigen?',
        text: n + (n === 1 ? ' Person bekommt' : ' Personen bekommen') + ' eine Mitteilung mit der Überschrift „' + title(a) + '“. Das geht pro Beitrag nur einmal.',
        yes: 'Mitteilung senden'
      }).then(function (ok) {
        if (!ok) return null;
        toast('Mitteilung wird verschickt …');
        return BSN.pushSend(a.id).then(function (r) {
          toast('Mitteilung ist raus an ' + r.sent + (r.sent === 1 ? ' Person.' : ' Personen.'));
          return r;
        }).catch(function (x) { toast(x.message, true); return null; });
      });
    });
  }
  /* Durchschnitt pro Monat: alle Aufrufe geteilt durch die Monate seit dem ersten gezählten Aufruf (mindestens ein Monat). */
  function viewsPerMonth() {
    if (!zahlen.erster) return 0;
    return Math.round(zahlen.gesamt / Math.max(1, (Date.now() - new Date(zahlen.erster).getTime()) / (30.44 * 864e5)));
  }
  /* Solange die Aufrufe noch laden, steht dort „…“ */
  function viewsOf(id) { return zahlen ? zahlen.artikel[id] || 0 : '…'; }
  function title(a) { return a.title || 'Ohne Titel'; }

  /* Übersicht und Beitragsliste: Bekanntes sofort zeigen, im Hintergrund auffrischen.
     Die Aufrufe laden getrennt, damit die Liste nie auf sie wartet. */
  function laden() {
    var nr = ++lauf;
    BSN.listAll().then(function (l) {
      if (nr !== lauf) return;
      var neu = JSON.stringify(l) !== JSON.stringify(articles);
      articles = l; if (neu) zeichnen();
    }).catch(function (x) { if (nr === lauf && !articles) view.innerHTML = '<h1>Das hat nicht geklappt</h1><p>' + esc(x.message) + '</p>'; });
    if (!zahlenLaden && (!zahlen || Date.now() - zahlenStand > 60000)) {
      zahlenLaden = true;
      BSN.aufrufe().then(function (z) {
        zahlen = z; zahlenStand = Date.now();
        if (aktiv === 'uebersicht') zeichnen();
        // In der Liste nur die Zahlen tauschen, damit nichts unter dem Mauszeiger springt.
        if (aktiv === 'beitraege') view.querySelectorAll('[data-n]').forEach(function (td) { td.textContent = viewsOf(td.dataset.n); });
      }).catch(function () {}).then(function () { zahlenLaden = false; });
    }
    if (aktiv === 'uebersicht') BSN.pushCount().then(function (n) {
      if (n !== pushN) { pushN = n; if (aktiv === 'uebersicht') zeichnen(); }
    }).catch(function () {});
  }
  function zeichnen() {
    if (!articles) return;
    if (aktiv === 'beitraege') pageList(); else if (aktiv === 'uebersicht') pageOverview();
  }
  /* Gespeicherten Beitrag gleich in die bekannte Liste übernehmen */
  function merken(s) {
    if (!articles) return;
    var i = articles.findIndex(function (x) { return x.id === s.id; });
    if (i < 0) articles.unshift(s); else articles[i] = s;
  }

  /* ---------- Übersicht ---------- */
  function pageOverview() {
    var pub = articles.filter(function (a) { return a.status === 'published'; });
    var days = [], max = 1, i;
    for (i = 13; i >= 0; i--) { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); days.push({ d: d, n: 0 }); }
    if (zahlen) days.forEach(function (x) {
      x.n = zahlen.tage[x.d.getFullYear() + '-' + String(x.d.getMonth() + 1).padStart(2, '0') + '-' + String(x.d.getDate()).padStart(2, '0')] || 0;
    });
    days.forEach(function (x) { if (x.n > max) max = x.n; });
    var top = pub.slice().sort(function (x, y) { return new Date(y.published_at || y.created_at) - new Date(x.published_at || x.created_at); }).slice(0, 5).map(function (a) { return { a: a, n: viewsOf(a.id) }; });
    view.innerHTML = '<h1>Übersicht</h1>' +
      '<div class="stat-grid">' +
      '<div class="stat"><strong>' + (zahlen ? zahlen.gesamt : '…') + '</strong><span>Aufrufe insgesamt</span></div>' +
      '<div class="stat"><strong>' + (zahlen ? zahlen.woche : '…') + '</strong><span>Aufrufe letzte 7 Tage</span></div>' +
      '<div class="stat"><strong>' + pub.length + '</strong><span>Veröffentlichte Beiträge</span></div>' +
      '<div class="stat"><strong>' + (zahlen ? viewsPerMonth().toLocaleString('de-DE') : '…') + '</strong><span>Ø Aufrufe pro Monat</span></div></div>' +
      (pushN !== null && BSN.live ? '<p class="push-note">' + pushN + (pushN === 1 ? ' Person hat' : ' Personen haben') + ' Mitteilungen bei neuen Beiträgen eingeschaltet.</p>' : '') +
      '<div class="panel-cols"><section class="panel"><h2>Aufrufe pro Tag (14 Tage)</h2>' +
      '<div class="bars" role="img" aria-label="Balkendiagramm der Aufrufe pro Tag, insgesamt ' + days.reduce(function (s, x) { return s + x.n; }, 0) + ' in 14 Tagen">' +
      days.map(function (x) {
        return '<div class="bar" title="' + x.d.toLocaleDateString('de-DE') + ': ' + x.n + '"><b>' + (x.n || '') + '</b><i style="height:' + Math.round(x.n / max * 100) + '%"></i><small>' + x.d.getDate() + '.</small></div>';
      }).join('') + '</div></section>' +
      '<section class="panel"><h2>Neueste Beiträge</h2>' + (top.length ? '<ol class="rank">' + top.map(function (t) {
        return '<li><a href="#editor/' + esc(t.a.id) + '">' + esc(title(t.a)) + '</a><span>' + t.n + (t.n === 1 ? ' Aufruf' : ' Aufrufe') + '</span></li>';
      }).join('') + '</ol>' : '<p class="empty">Noch keine veröffentlichten Beiträge.</p>') + '</section></div>' +
      '<p><a class="btn btn-primary" href="#editor/neu">Neuen Beitrag schreiben</a></p>';
  }

  /* ---------- Beitragsliste ---------- */
  var listFilter = 'alle';
  function pageList() {
    var rows = articles.filter(function (a) { return listFilter === 'alle' || (listFilter === 'live') === (a.status === 'published'); });
    view.innerHTML = '<h1>Beiträge</h1><div class="list-tools" role="group" aria-label="Filtern">' +
      [['alle', 'Alle'], ['live', 'Veröffentlicht'], ['draft', 'Entwürfe']].map(function (f) {
        return '<button class="chip" type="button" data-f="' + f[0] + '" aria-pressed="' + (listFilter === f[0]) + '">' + f[1] + '</button>';
      }).join('') + '</div><div class="panel"><div class="table-wrap">' +
      (rows.length ? '<table class="posts"><thead><tr><th>Titel</th><th>Thema</th><th>Status</th><th>Datum</th><th>Aufrufe</th><th><span class="sr-only">Aktionen</span></th></tr></thead><tbody>' +
        rows.map(function (a) {
          return '<tr><td class="t"><a href="#editor/' + esc(a.id) + '">' + esc(title(a)) + '</a>' + (a.anzeige ? ' <span class="ad-label">Anzeige</span>' : '') + '</td><td>' + esc(a.category) + '</td>' +
            '<td><span class="badge ' + (a.status === 'published' ? 'live' : 'draft') + '">' + (a.status === 'published' ? 'Veröffentlicht' : 'Entwurf') + '</span></td>' +
            '<td>' + R.date(a.published_at || a.created_at) + '</td><td data-n="' + esc(a.id) + '">' + viewsOf(a.id) + '</td>' +
            '<td><div class="row-actions"><a class="btn-ghost" href="#editor/' + esc(a.id) + '">Bearbeiten</a>' +
            '<a class="btn-ghost" href="' + R.url(a) + '" target="_blank" rel="noopener">Ansehen</a>' +
            (darf('beitraege') ? '<button class="btn-ghost del" type="button" data-del="' + esc(a.id) + '">Löschen</button>' : '') + '</div></td></tr>';
        }).join('') + '</tbody></table>' : '<p class="empty">Hier ist noch nichts. <a href="#editor/neu">Schreib den ersten Beitrag.</a></p>') +
      '</div></div>';
  }
  view.addEventListener('click', function (e) {
    var f = e.target.closest('[data-f]'); if (f) { listFilter = f.dataset.f; pageList(); return; }
    var b = e.target.closest('[data-bl]');
    if (b) {
      var aus = b.dataset.aus === '1';
      b.disabled = true;
      BSN.setBlaulichtHidden(b.dataset.bl, aus).then(function () {
        toast(aus ? 'Ausgeblendet. Die eigene Seite der Meldung verschwindet in bis zu 10 Minuten.' : 'Die Meldung ist wieder zu sehen.');
        return pageBlaulicht(b.dataset.bl);
      }).catch(function (x) { b.disabled = false; toast(x.message, true); });
      return;
    }
    var d = e.target.closest('[data-del]');
    if (d && darf('beitraege')) {
      var a = articles.filter(function (x) { return x.id === d.dataset.del; })[0];
      ask({ title: 'Beitrag löschen?', text: '„' + title(a) + '“ wird endgültig gelöscht. Das lässt sich nicht rückgängig machen.', yes: 'Endgültig löschen', danger: true }).then(function (ok) {
        if (!ok) return;
        BSN.deleteArticle(a.id).then(function () {
          articles = articles.filter(function (x) { return x.id !== a.id; });
          zahlenStand = 0; toast('Beitrag gelöscht.');
          if (aktiv === 'beitraege') { pageList(); laden(); }
        }).catch(function (x) { toast(x.message, true); });
      });
    }
  });

  /* ---------- Blaulicht: einzelne Meldungen ausblenden ----------
     Die Meldungen kommen automatisch von Polizei und Feuerwehr; hier lässt sich nur umschalten, ob eine zu sehen ist. */
  function pageBlaulicht(focusId) {
    var nr = lauf;
    return BSN.listBlaulicht(true).then(function (list) {
      if (nr !== lauf || aktiv !== 'blaulicht') return;
      var off = list.filter(function (m) { return m.hidden; }).length;
      view.innerHTML = '<h1>Blaulicht</h1><p class="bl-hinweis">Die Meldungen kommen automatisch von der Polizei Lippe und der Feuerwehr Bad Salzuflen. Wird eine zurückgezogen, kannst du sie hier ausblenden – sie verschwindet dann von der Webseite.' +
        (off ? ' Ausgeblendet: ' + off + '.' : '') + '</p><div class="panel">' +
        (list.length ? '<ul class="bl-pflege">' + list.map(function (m) {
          return '<li' + (m.hidden ? ' class="aus"' : '') + '><div class="bl-text"><a href="' + R.blUrl(m) + '" target="_blank" rel="noopener">' + esc(m.title) + '</a>' +
            '<p><span>' + (/^fw-/.test(m.source_id || '') ? 'Feuerwehr' : 'Polizei') + ' · ' + esc(m.place) + ' · ' + R.date(m.published_at) + '</span><span class="badge ' + (m.hidden ? 'off">Ausgeblendet' : 'live">Sichtbar') + '</span></p></div>' +
            '<button class="btn ' + (m.hidden ? 'btn-primary' : 'btn-secondary') + ' btn-sm" type="button" data-bl="' + esc(m.id) + '" data-aus="' + (m.hidden ? '0' : '1') + '">' +
            (m.hidden ? 'Wieder zeigen' : 'Ausblenden') + '<span class="sr-only">: ' + esc(m.title) + '</span></button></li>';
        }).join('') + '</ul>' : '<p class="empty">Aktuell gibt es keine Meldungen von Polizei oder Feuerwehr.</p>') + '</div>';
      if (focusId) { var k = view.querySelector('[data-bl="' + focusId + '"]'); if (k) k.focus({ preventScroll: true }); }
    }).catch(function (x) { view.innerHTML = '<h1>Das hat nicht geklappt</h1><p>' + esc(x.message) + '</p>'; });
  }

  /* ---------- Fertigen Artikel-Block lesen ----------
     Erwartet „Überschrift:“, „Kurzfassung:“, optional „Thema:“ und „Foto:“, danach „Text:“ und den Artikel.
     Ohne diese Wörter gilt: erste Zeile Überschrift, zweite Kurzfassung, Rest Text.
     Im Text: Leerzeile = neuer Absatz, „## “ = Zwischenüberschrift, „- “ = Liste, **fett**. */
  function articleImport(txt) {
    var r = { title: '', teaser: '', category: '', credit: '', body: '' }, rest = [], inText = false, marked = false;
    String(txt || '').replace(/\r/g, '').split('\n').forEach(function (line) {
      var m = !inText && line.match(/^\s*\**\s*(Überschrift|Headline|Titel|Kurzfassung|Zusammenfassung|Thema|Kategorie|Foto|Bildnachweis|Text|Artikel)\s*\**\s*:\s*\**\s*(.*?)\s*\**\s*$/i);
      if (!m) { rest.push(line); return; }
      var k = m[1].toLowerCase(), v = m[2];
      if (!/^(thema|kategorie|foto|bildnachweis)$/.test(k)) marked = true;
      if (k === 'überschrift' || k === 'headline' || k === 'titel') r.title = v;
      else if (k === 'kurzfassung' || k === 'zusammenfassung') r.teaser = v;
      else if (k === 'thema' || k === 'kategorie') r.category = v;
      else if (k === 'foto' || k === 'bildnachweis') r.credit = v && !/ergänzen/i.test(v) ? 'Foto: ' + v.replace(/^Foto:\s*/i, '') : '';
      else { inText = true; if (v) rest.push(v); }
    });
    if (!marked) {
      while (rest.length && !rest[0].trim()) rest.shift();
      r.title = (rest.shift() || '').replace(/^#+\s*/, '').trim();
      while (rest.length && !rest[0].trim()) rest.shift();
      r.teaser = (rest.shift() || '').trim();
    }
    function inline(t) { return esc(t.trim()).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }
    r.body = rest.join('\n').trim().split(/\n\s*\n/).map(function (block) {
      var lines = block.split('\n').filter(function (l) { return l.trim(); });
      if (!lines.length) return '';
      if (/^#{1,3}\s/.test(lines[0]) && lines.length === 1) return '<h2>' + inline(lines[0].replace(/^#+\s*/, '')) + '</h2>';
      if (lines.every(function (l) { return /^\s*[-•]\s/.test(l); })) return '<ul>' + lines.map(function (l) { return '<li>' + inline(l.replace(/^\s*[-•]\s*/, '')) + '</li>'; }).join('') + '</ul>';
      return '<p>' + lines.map(inline).join('<br>') + '</p>';
    }).join('');
    return r;
  }

  /* ---------- Editor ---------- */
  var NEU = '__neues_thema';
  function pageEditor(id) {
    var isNew = id === 'neu', nr = lauf;
    Promise.all([
      isNew ? Promise.resolve({ title: '', teaser: '', body: '', category: BSN.categories[0], image_url: '', image_credit: '', status: 'draft', featured: false }) : BSN.getById(id),
      articles || BSN.listAll().catch(function () { return []; })
    ]).then(function (res) {
      if (nr !== lauf) return;
      var a = res[0];
      if (!a) { view.innerHTML = '<h1>Beitrag nicht gefunden</h1><p><a href="#beitraege">Zurück zur Liste</a></p>'; return; }
      dirty = false;
      var cats = BSN.themen(res[1].concat([a]));
      var live = a.status === 'published';
      // Schon veröffentlichte Beiträge ohne Angabe laufen unter der Redaktion; bei neuen muss bewusst gewählt werden.
      var verf = a.verfasser || (live ? R.REDAKTION : '');
      view.innerHTML = '<div class="editor-grid"><div>' +
        (isNew ? '<details class="panel artikel-import" id="aiBox"><summary>Fertigen Artikel einfügen</summary>' +
          '<label class="field"><span>Den fertigen Artikel-Block hier hineinkopieren</span>' +
          '<textarea id="aiRoh" rows="8" placeholder="Überschrift: …&#10;Kurzfassung: …&#10;Thema: Schötmar&#10;Text:&#10;Bad Salzuflen-Schötmar. …"></textarea></label>' +
          '<div class="side-row"><button class="btn btn-primary btn-sm" type="button" id="aiGo">In die Felder übernehmen</button></div></details>' : '') +
        '<input class="title-input" id="fTitle" placeholder="Überschrift" aria-label="Überschrift" value="' + esc(a.title) + '">' +
        '<label class="field" style="margin-top:0"><span>Kurzfassung (erscheint unter der Überschrift und auf Kacheln)</span><textarea id="fTeaser" maxlength="220">' + esc(a.teaser) + '</textarea></label>' +
        '<div class="field"><span>Text</span></div>' +
        '<div class="toolbar" role="toolbar" aria-label="Textformat">' +
        '<button type="button" data-cmd="bold" aria-label="Fett" title="Fett"><b>F</b></button>' +
        '<button type="button" data-cmd="italic" aria-label="Kursiv" title="Kursiv"><i>K</i></button><span class="sep"></span>' +
        '<button type="button" data-block="h2" aria-label="Überschrift" title="Zwischenüberschrift">Ü</button>' +
        '<button type="button" data-block="p" aria-label="Normaler Text" title="Normaler Text">¶</button>' +
        '<button type="button" data-cmd="insertUnorderedList" aria-label="Liste" title="Liste">• Liste</button>' +
        '<button type="button" data-block="blockquote" aria-label="Zitat" title="Zitat">„ “</button><span class="sep"></span>' +
        '<button type="button" data-link aria-label="Link einfügen" title="Link einfügen">Link</button>' +
        '<button type="button" data-cmd="unlink" aria-label="Link entfernen" title="Link entfernen">Link weg</button><span class="sep"></span>' +
        '<button type="button" data-img aria-label="Bilder in den Text einfügen" title="Bilder in den Text einfügen (mehrere möglich)">+ Bilder</button>' +
        '<button type="button" data-strecke aria-label="Bildstrecke zum Wischen einfügen" title="Mehrere Bilder als Bildstrecke, durch die man wischen kann">+ Bildstrecke</button></div>' +
        '<input type="file" id="fBodyImgs" accept="image/*" multiple class="sr-only" tabindex="-1" aria-hidden="true">' +
        '<input type="file" id="fBodyStrecke" accept="image/*" multiple class="sr-only" tabindex="-1" aria-hidden="true">' +
        '<div class="body-edit" id="fBody" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Beitragstext" data-placeholder="Schreib hier deinen Beitrag …">' + R.sanitize(a.body) + '</div>' +
        '</div><aside class="editor-side">' +
        '<div class="panel"><div id="cover"></div>' +
        '<div class="side-row"><label class="btn btn-secondary btn-sm" for="fFile" style="cursor:pointer">Bild wählen</label><button class="btn-ghost" type="button" id="rmImg"' + (a.image_url ? '' : ' hidden') + '>Entfernen</button></div>' +
        '<input type="file" id="fFile" accept="image/*" class="sr-only">' +
        '<label class="field"><span>Bildnachweis (z. B. „Foto: Name“)</span><input id="fCredit" value="' + esc(a.image_credit) + '"></label>' +
        '<div class="credit-vorschlaege" role="group" aria-label="Bildnachweis-Vorschläge">' + CREDITS.map(function (c) { return '<button type="button" class="chip" data-credit="' + esc(c) + '"' + (c === a.image_credit ? ' aria-pressed="true"' : '') + '>' + esc(c.replace(/^Foto: /, '')) + '</button>'; }).join('') + '</div></div>' +
        '<div class="panel"><h2 class="side-h">Für Instagram</h2><p class="gen-hilfe">Story und Beitrag mit Titelbild und Überschrift – fertig zum Herunterladen.</p>' +
        '<button class="btn btn-primary gen-breit" type="button" id="bInsta">Story und Beitrag erstellen</button></div>' +
        '<div class="panel"><label class="field" style="margin-top:0"><span>Verfasst von</span><select id="fVerf">' +
        (verf ? '' : '<option value="">Bitte auswählen …</option>') +
        R.VERFASSER.concat(verf && R.VERFASSER.indexOf(verf) < 0 ? [verf] : []).map(function (v) { return '<option' + (v === verf ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select></label></div>' +
        '<div class="panel"><label class="field" style="margin-top:0"><span>Thema</span><select id="fCat">' + cats.map(function (c) { return '<option' + (c === a.category ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '<option value="' + NEU + '">+ Neues Thema …</option></select></label>' +
        '<div class="thema-neu" id="catNeuBox" hidden><label class="field"><span>Name des neuen Themas</span><input id="fCatNeu" maxlength="40" placeholder="z. B. Sport"></label>' +
        '<div class="side-row"><button class="btn btn-secondary btn-sm" type="button" id="catNeuOk">Hinzufügen</button><button class="btn-ghost" type="button" id="catNeuNein">Abbrechen</button></div></div>' +
        '<label class="check"><input type="checkbox" id="fFeat"' + (a.featured ? ' checked' : '') + '><span>Als große Kachel oben auf der Startseite zeigen</span></label>' +
        '<label class="check"' + (rolle === 'chef' ? '' : ' hidden') + '><input type="checkbox" id="fAnz"' + (a.anzeige ? ' checked' : '') + '><span>Bezahlte Anzeige (der Beitrag wird überall als „Anzeige“ gekennzeichnet)</span></label></div>' +
        '<div class="panel stack"><div class="save-state" id="state">' + (live ? 'Veröffentlicht am ' + R.dateTime(a.published_at) : 'Entwurf — noch nicht sichtbar') + '</div>' +
        (live
          ? '<button class="btn btn-primary" id="bSave" type="button">Änderungen speichern</button><button class="btn btn-secondary" id="bDraft" type="button">Zurück zum Entwurf</button>'
          : '<button class="btn btn-primary" id="bPub" type="button">Veröffentlichen</button><button class="btn btn-secondary" id="bSave" type="button">Als Entwurf speichern</button>') +
        (live && !a.notified_at && BSN.live ? '<button class="btn-ghost" type="button" id="bNotify">Leser per Mitteilung informieren</button>' : '') +
        '<button class="btn-ghost" type="button" id="bPrev"' + (isNew ? ' disabled' : '') + '>Vorschau in neuem Tab</button></div></aside></div>';

      var st = { id: a.id, image_url: R.withFocus(a.image_url, null), focus: R.focus(a.image_url), status: a.status, published_at: a.published_at };
      var body = document.getElementById('fBody');
      view.oninput = view.onchange = function () { dirty = true; };

      view.querySelector('.toolbar').addEventListener('mousedown', function (e) { e.preventDefault(); });
      view.querySelector('.toolbar').addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.hasAttribute('data-img')) { document.getElementById('fBodyImgs').click(); return; }
        if (b.hasAttribute('data-strecke')) { document.getElementById('fBodyStrecke').click(); return; }
        body.focus();
        if (b.dataset.cmd) document.execCommand(b.dataset.cmd);
        else if (b.dataset.block) document.execCommand('formatBlock', false, b.dataset.block);
        else if (b.hasAttribute('data-link')) {
          var sel = window.getSelection(), range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
          ask({ title: 'Link einfügen', text: 'Markiere vorher den Text, der zum Link werden soll.', input: true, label: 'Adresse', yes: 'Einfügen' }).then(function (u) {
            if (!u) return; body.focus(); sel.removeAllRanges(); if (range) sel.addRange(range);
            if (!/^(https?:|mailto:)/i.test(u)) u = 'https://' + u;
            document.execCommand('createLink', false, u);
          });
        }
        dirty = true;
      });
      body.addEventListener('paste', function (e) {
        e.preventDefault();
        var cd = e.clipboardData, h = cd.getData('text/html');
        var clean = h ? R.sanitize(h) : esc(cd.getData('text/plain')).split(/\n{2,}/).map(function (p) { return '<p>' + p.replace(/\n/g, '<br>') + '</p>'; }).join('');
        document.execCommand('insertHTML', false, clean);
      });

      /* Bilder im Text: an der Stelle des Cursors einfügen, mehrere auf einmal, Antippen entfernt eins. */
      var spot = null;
      function saveSpot() {
        var sel = window.getSelection();
        spot = sel.rangeCount && body.contains(sel.getRangeAt(0).commonAncestorContainer) ? sel.getRangeAt(0).cloneRange() : null;
      }
      document.addEventListener('selectionchange', function () { if (body.isConnected && document.activeElement === body) saveSpot(); });
      function captions() { body.querySelectorAll('figure').forEach(function (f) { if (!f.querySelector('figcaption')) f.appendChild(document.createElement('figcaption')); }); }
      captions();
      function insertFigure(urls) {
        var fig = document.createElement('figure');
        [].concat(urls).forEach(function (url) { var img = document.createElement('img'); img.src = url; img.alt = ''; fig.appendChild(img); });
        fig.appendChild(document.createElement('figcaption'));
        // Absatz finden, in dem der Cursor steht – das Bild kommt dahinter; weitere Bilder jeweils hinter das vorige.
        var at = spot && spot.nodeType ? spot : spot ? spot.startContainer : null;
        while (at && at.parentNode !== body) at = at.parentNode;
        if (at) body.insertBefore(fig, at.nextSibling); else body.appendChild(fig);
        if (!fig.nextSibling) { var p = document.createElement('p'); p.appendChild(document.createElement('br')); body.appendChild(p); }
        spot = fig;
      }
      document.getElementById('fBodyImgs').addEventListener('change', function (e) {
        var files = Array.prototype.slice.call(e.target.files); e.target.value = '';
        if (!files.length) return;
        var n = 0;
        toast(files.length === 1 ? 'Bild wird verarbeitet …' : files.length + ' Bilder werden verarbeitet …');
        files.reduce(function (p, f) {
          return p.then(function () { return BSN.uploadImage(f).then(function (url) { insertFigure(url); n++; dirty = true; }); });
        }, Promise.resolve()).then(function () {
          toast(n === 1 ? 'Bild ist im Text.' : n + ' Bilder sind im Text.');
        }).catch(function (x) { toast((n ? n + ' Bilder sind drin, dann ging es nicht weiter: ' : '') + x.message, true); });
      });
      /* Bildstrecke: alle gewählten Bilder in einen Block – auf der Seite wischt man dann durch. */
      document.getElementById('fBodyStrecke').addEventListener('change', function (e) {
        var files = Array.prototype.slice.call(e.target.files); e.target.value = '';
        if (!files.length) return;
        if (files.length < 2) { toast('Für eine Bildstrecke bitte mindestens zwei Bilder auf einmal wählen.', true); return; }
        var urls = [];
        toast(files.length + ' Bilder werden verarbeitet …');
        files.reduce(function (p, f) {
          return p.then(function () { return BSN.uploadImage(f).then(function (url) { urls.push(url); }); });
        }, Promise.resolve()).then(function () {
          insertFigure(urls); dirty = true; toast('Bildstrecke mit ' + urls.length + ' Bildern ist im Text.');
        }).catch(function (x) {
          if (urls.length) { insertFigure(urls); dirty = true; }
          toast((urls.length ? urls.length + ' Bilder sind drin, dann ging es nicht weiter: ' : '') + x.message, true);
        });
      });
      body.addEventListener('click', function (e) {
        var img = e.target.closest('figure img'); if (!img) return;
        ask({ title: 'Bild aus dem Text entfernen?', yes: 'Entfernen', danger: true }).then(function (ok) {
          if (!ok) return;
          var fig = img.closest('figure'); img.remove();
          if (!fig.querySelector('img')) fig.remove();
          dirty = true;
        });
      });

      /* Titelbild mit Ausschnitt-Wahl: Punkt antippen oder ziehen – diese Stelle bleibt auf allen Kacheln sichtbar. */
      var FORMEN = [['fp-quadrat', 'Handy'], ['fp-breit', 'Kachel breit'], ['fp-karte', 'Liste']];
      function drawCover() {
        var c = document.getElementById('cover'), url = st.image_url;
        document.getElementById('rmImg').hidden = !url;
        if (!url) { c.className = 'cover-preview'; c.innerHTML = 'Noch kein Titelbild'; return; }
        c.className = 'cover-pick';
        c.innerHTML = '<div class="focus-pick" id="fpick"><img alt="Titelbild – tippe auf die wichtigste Stelle">' +
          '<button type="button" class="focus-dot" id="fdot" aria-label="Wichtigste Stelle im Bild, mit den Pfeiltasten verschieben"></button></div>' +
          '<p class="focus-hint">Tipp auf die wichtigste Stelle im Bild – sie bleibt auf der Startseite immer zu sehen.</p>' +
          '<div class="focus-previews" aria-hidden="true">' + FORMEN.map(function (f) { return '<figure><div class="' + f[0] + '"><img alt=""></div><figcaption>' + f[1] + '</figcaption></figure>'; }).join('') + '</div>' +
          '<button type="button" class="btn-ghost focus-reset" id="freset">Mitte nehmen</button>';
        c.querySelectorAll('img').forEach(function (i) { i.src = url; });
        var pick = document.getElementById('fpick'), dot = document.getElementById('fdot');
        function show() {
          dot.style.left = st.focus.x + '%'; dot.style.top = st.focus.y + '%';
          c.querySelectorAll('.focus-previews img').forEach(function (i) { i.style.objectPosition = st.focus.x + '% ' + st.focus.y + '%'; });
        }
        function setAt(e) {
          var r = pick.getBoundingClientRect();
          st.focus = { x: Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)), y: Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100)) };
          show(); dirty = true;
        }
        pick.addEventListener('pointerdown', function (e) { e.preventDefault(); pick.setPointerCapture(e.pointerId); dot.focus({ preventScroll: true }); setAt(e); });
        pick.addEventListener('pointermove', function (e) { if (pick.hasPointerCapture(e.pointerId)) setAt(e); });
        dot.addEventListener('keydown', function (e) {
          var k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k) return;
          e.preventDefault(); var n = e.shiftKey ? 10 : 2;
          st.focus = { x: Math.max(0, Math.min(100, st.focus.x + k[0] * n)), y: Math.max(0, Math.min(100, st.focus.y + k[1] * n)) };
          show(); dirty = true;
        });
        document.getElementById('freset').addEventListener('click', function () { st.focus = { x: 50, y: 50 }; show(); dirty = true; });
        show();
      }
      drawCover();
      function setCover(url) {
        st.image_url = url; st.focus = { x: 50, y: 50 }; drawCover(); dirty = true;
      }
      document.getElementById('fFile').addEventListener('change', function (e) {
        var f = e.target.files[0]; if (!f) return; toast('Bild wird verarbeitet …');
        BSN.uploadImage(f).then(function (url) { setCover(url); toast('Bild ist drin.'); }).catch(function (x) { toast(x.message, true); });
        e.target.value = '';
      });
      document.getElementById('rmImg').addEventListener('click', function () { setCover(''); });

      // Bildnachweis-Vorschläge: ein Tipp füllt das Feld, Knopf zeigt, welcher gerade drinsteht.
      var fCredit = document.getElementById('fCredit'), creditBtns = view.querySelectorAll('[data-credit]');
      function markCredit() { creditBtns.forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.credit === fCredit.value.trim() ? 'true' : 'false'); }); }
      creditBtns.forEach(function (b) { b.addEventListener('click', function () { fCredit.value = b.dataset.credit; markCredit(); dirty = true; }); });
      fCredit.addEventListener('input', markCredit);

      // Eigenes Thema anlegen: gilt, sobald der Beitrag gespeichert ist.
      var fCat = document.getElementById('fCat'), catBox = document.getElementById('catNeuBox'), catNeu = document.getElementById('fCatNeu'), catVorher = fCat.value;
      function themaWaehlen(name) {
        name = String(name || '').replace(/\s+/g, ' ').trim(); if (!name) return false;
        var hit = Array.prototype.filter.call(fCat.options, function (o) { return o.value !== NEU && o.value.toLowerCase() === name.toLowerCase(); })[0];
        if (!hit) { hit = new Option(name, name); fCat.add(hit, fCat.options[fCat.options.length - 1]); }
        fCat.value = hit.value; catVorher = hit.value; return true;
      }
      fCat.addEventListener('change', function () {
        if (fCat.value !== NEU) { catVorher = fCat.value; return; }
        catBox.hidden = false; catNeu.value = ''; catNeu.focus();
      });
      function catNeuFertig(ok) {
        if (ok && !themaWaehlen(catNeu.value)) { toast('Bitte einen Namen für das Thema eingeben.', true); catNeu.focus(); return; }
        if (!ok) fCat.value = catVorher;
        catBox.hidden = true; dirty = true;
        if (ok) toast('Thema „' + fCat.value + '“ gewählt. Es bleibt, sobald du den Beitrag speicherst.');
      }
      document.getElementById('catNeuOk').addEventListener('click', function () { catNeuFertig(true); });
      document.getElementById('catNeuNein').addEventListener('click', function () { catNeuFertig(false); });
      catNeu.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); catNeuFertig(true); }
        if (e.key === 'Escape') { e.preventDefault(); catNeuFertig(false); }
      });

      // Fertigen Artikel-Block übernehmen: füllt Überschrift, Kurzfassung, Text, Thema und Bildnachweis.
      var aiGo = document.getElementById('aiGo');
      if (aiGo) aiGo.addEventListener('click', function () {
        var roh = document.getElementById('aiRoh'), r = articleImport(roh.value);
        if (!r.title && !r.body) { toast('Im eingefügten Text habe ich keinen Artikel gefunden.', true); return; }
        document.getElementById('fTitle').value = r.title;
        document.getElementById('fTeaser').value = r.teaser;
        body.innerHTML = R.sanitize(r.body);
        if (r.category) themaWaehlen(r.category);
        if (r.credit) { fCredit.value = r.credit; markCredit(); }
        roh.value = ''; document.getElementById('aiBox').open = false; dirty = true;
        toast('Artikel ist drin. Jetzt noch das Titelbild wählen.');
        document.getElementById('fTitle').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });

      function collect(status) {
        return {
          id: st.id, title: document.getElementById('fTitle').value.trim(), teaser: document.getElementById('fTeaser').value.trim(),
          body: R.sanitize(body.innerHTML), category: fCat.value === NEU ? catVorher : fCat.value, image_url: R.withFocus(st.image_url, st.focus),
          image_credit: document.getElementById('fCredit').value.trim(), featured: document.getElementById('fFeat').checked,
          anzeige: document.getElementById('fAnz').checked, _hatAnzeige: 'anzeige' in a,
          verfasser: document.getElementById('fVerf').value, _hatVerfasser: 'verfasser' in a,
          status: status, published_at: st.published_at
        };
      }
      function save(status, msg) {
        var rec = collect(status), missing = [];
        if (!rec.title) missing.push('eine Überschrift');
        if (status === 'published' && !rec.teaser) missing.push('eine Kurzfassung');
        if (status === 'published' && !rec.body.replace(/<[^>]+>/g, '').trim()) missing.push('einen Text');
        if (status === 'published' && !rec.verfasser) missing.push('die Angabe, wer den Beitrag verfasst hat');
        if (missing.length) { toast('Es fehlt noch ' + missing.join(' und ') + '.', true); return; }
        var btns = view.querySelectorAll('.editor-side .btn'); btns.forEach(function (b) { b.disabled = true; });
        BSN.saveArticle(rec).then(function (saved) {
          dirty = false; toast(msg); merken(saved);
          var first = status === 'published' && !live && !saved.notified_at;
          // Beim ersten Veröffentlichen gleich Story und Beitrag mit Titelbild und Überschrift zeigen.
          return (first ? notify(saved) : Promise.resolve()).then(function () { location.hash = first ? '#teilen/' + saved.id : '#beitraege'; });
        }).catch(function (x) { toast(x.message, true); btns.forEach(function (b) { b.disabled = false; }); });
      }
      var nb = document.getElementById('bNotify');
      if (nb) nb.addEventListener('click', function () { notify(a).then(function (r) { if (r) nb.hidden = true; }); });
      var pub = document.getElementById('bPub'), sv = document.getElementById('bSave'), dr = document.getElementById('bDraft');
      if (pub) pub.addEventListener('click', function () {
        ask({ title: 'Jetzt veröffentlichen?', text: 'Der Beitrag ist danach für alle Besucher der Webseite sichtbar.', yes: 'Veröffentlichen' }).then(function (ok) { if (ok) save('published', 'Beitrag veröffentlicht.'); });
      });
      if (sv) sv.addEventListener('click', function () { save(live ? 'published' : 'draft', live ? 'Änderungen gespeichert.' : 'Entwurf gespeichert.'); });
      if (dr) dr.addEventListener('click', function () { save('draft', 'Beitrag ist wieder ein Entwurf.'); });
      // Story + Beitrag: speichert kurz (wie die Vorschau) und öffnet die fertigen Bilder.
      document.getElementById('bInsta').addEventListener('click', function () {
        var rec = collect(st.status);
        if (!rec.title) { toast('Gib zuerst eine Überschrift ein.', true); document.getElementById('fTitle').focus(); return; }
        if (!st.image_url) toast('Noch kein Titelbild – die Bilder bekommen dann keinen Hintergrund.', true);
        this.disabled = true;
        var k = this;
        BSN.saveArticle(rec).then(function (s) { dirty = false; merken(s); location.hash = '#teilen/' + s.id; })
          .catch(function (x) { toast(x.message, true); k.disabled = false; });
      });
      document.getElementById('bPrev').addEventListener('click', function () {
        var rec = collect(st.status);
        var open = function (s) { window.open('artikel.html?s=' + encodeURIComponent(s.slug), '_blank'); };
        if (!rec.title) { toast('Gib zuerst eine Überschrift ein.', true); return; }
        BSN.saveArticle(rec).then(function (s) { dirty = false; merken(s); open(s); toast('Zwischengespeichert.'); });
      });
    });
  }

  /* ---------- Termine ---------- */
  function pageEvents() {
    var nr = lauf;
    return BSN.listEvents().then(function (list) {
      if (nr !== lauf || aktiv !== 'termine') return;
      var today = R.todayIso(), up = list.filter(function (e) { return e.starts_on >= today; }), past = list.filter(function (e) { return e.starts_on < today; }).reverse();
      function rows(a) {
        return a.map(function (e) {
          return '<tr><td class="t"><a href="#termin/' + esc(e.id) + '">' + esc(e.title) + '</a></td><td>' + R.date(e.starts_on) + (e.starts_at ? ', ' + esc(e.starts_at) + ' Uhr' : '') + '</td><td>' + esc(e.location) + '</td>' +
            '<td><div class="row-actions"><a class="btn-ghost" href="#termin/' + esc(e.id) + '">Bearbeiten</a><button class="btn-ghost del" type="button" data-delev="' + esc(e.id) + '">Löschen</button></div></td></tr>';
        }).join('');
      }
      function table(a, empty) {
        return a.length ? '<table class="posts"><thead><tr><th>Termin</th><th>Wann</th><th>Wo</th><th><span class="sr-only">Aktionen</span></th></tr></thead><tbody>' + rows(a) + '</tbody></table>' : '<p class="empty">' + empty + '</p>';
      }
      view.innerHTML = '<h1>Termine</h1>' +
        '<div class="panel ev-import"><h2>Termine einfügen</h2>' +
        '<label class="field" style="margin-top:0"><span>Termine hineinkopieren, so wie beim Montagsupdate</span>' +
        '<textarea id="evRoh" rows="7" placeholder="Freitag, 2. Oktober&#10;19:30 Konzert im Kurpark&#10;20 Uhr Filmabend | Kino Salzuflen"></textarea></label>' +
        '<div class="side-row"><button class="btn btn-primary btn-sm" type="button" id="evLesen">Termine erkennen</button>' +
        '<a class="btn btn-secondary btn-sm" href="#termin/neu">+ Einzeln eintragen</a></div>' +
        '<div id="evVorschau"></div></div>' +
        '<div class="panel"><h2>Kommende Termine</h2><div class="table-wrap">' + table(up, 'Keine kommenden Termine eingetragen.') + '</div></div>' +
        (past.length ? '<div class="panel"><h2>Vergangene Termine</h2><div class="table-wrap">' + table(past, '') + '</div></div>' : '');
      view.querySelectorAll('[data-delev]').forEach(function (b) {
        b.addEventListener('click', function () {
          var e = list.filter(function (x) { return x.id === b.dataset.delev; })[0];
          ask({ title: 'Termin löschen?', text: '„' + e.title + '“ wird endgültig gelöscht.', yes: 'Endgültig löschen', danger: true }).then(function (ok) {
            if (ok) BSN.deleteEvent(e.id).then(pageEvents).then(function () { toast('Termin gelöscht.'); }).catch(function (x) { toast(x.message, true); });
          });
        });
      });
      eventImport(list);
    }).catch(function (x) { view.innerHTML = '<h1>Das hat nicht geklappt</h1><p>' + esc(x.message) + '</p>'; });
  }
  /* Eingefügter Text → dieselbe Erkennung wie beim Montagsupdate → Vorschau → Übernehmen */
  var KEV = 'bsn_termine_roh';
  function eventImport(list) {
    var roh = document.getElementById('evRoh'), box = document.getElementById('evVorschau'), found = [];
    try { roh.value = localStorage.getItem(KEV) || ''; } catch (x) {}
    roh.addEventListener('input', function () { try { localStorage.setItem(KEV, roh.value); } catch (x) {} });
    function key(t, d) { return String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') + '|' + d; }
    var da = {}; list.forEach(function (e) { da[key(e.title, e.starts_on)] = true; });
    function zeit(z) { var m = String(z || '').match(/(\d{1,2}):(\d{2})/); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; }
    function zeigen() {
      var neu = found.filter(function (t) { return t.an; }).length;
      box.innerHTML = '<div class="table-wrap" style="margin-top:18px"><table class="posts"><thead><tr><th><span class="sr-only">Übernehmen</span></th><th>Termin</th><th>Wann</th><th>Wo</th></tr></thead><tbody>' +
        found.map(function (t, i) {
          return '<tr' + (t.an ? '' : ' class="ev-aus"') + '><td><input type="checkbox" data-evi="' + i + '"' + (t.an ? ' checked' : '') + ' aria-label="' + esc(t.title) + ' übernehmen"></td>' +
            '<td class="t">' + esc(t.title) + (t.schon ? ' <span class="ev-hinweis">schon eingetragen</span>' : '') + '</td><td>' + R.date(t.starts_on) + (t.starts_at ? ', ' + esc(t.starts_at) + ' Uhr' : '') + '</td><td>' + esc(t.location) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="side-row" style="margin-top:14px"><button class="btn btn-primary" type="button" id="evGo"' + (neu ? '' : ' disabled') + '>' + (neu === 1 ? '1 Termin' : neu + ' Termine') + ' übernehmen</button></div>';
      box.querySelectorAll('[data-evi]').forEach(function (c) { c.addEventListener('change', function () { found[+c.dataset.evi].an = c.checked; zeigen(); }); });
      document.getElementById('evGo').addEventListener('click', function () {
        var weg = found.filter(function (t) { return t.an; }), b = this; b.disabled = true; b.textContent = 'Wird gespeichert …';
        weg.reduce(function (p, t) { return p.then(function () { return BSN.saveEvent(t); }); }, Promise.resolve()).then(function () {
          roh.value = ''; try { localStorage.removeItem(KEV); } catch (x) {}
          toast(weg.length === 1 ? 'Termin ist auf der Webseite.' : weg.length + ' Termine sind auf der Webseite.'); pageEvents();
        }).catch(function (x) { toast(x.message, true); pageEvents(); });
      });
    }
    document.getElementById('evLesen').addEventListener('click', function () {
      var heute = R.todayIso();
      found = window.BSNTermine.lesen(roh.value).filter(function (t) { return t.datum && t.datum >= heute && t.titel; }).map(function (t) {
        var schon = !!da[key(t.titel, t.datum)];
        return { title: t.titel, starts_on: t.datum, starts_at: zeit(t.zeit), location: t.ort || '', description: t.preis ? 'Eintritt: ' + t.preis : '', link: '', schon: schon, an: !schon };
      });
      if (!found.length) { box.innerHTML = '<p class="empty" style="padding:20px 0 0">Ich habe keinen kommenden Termin mit Datum gefunden.</p>'; return; }
      zeigen();
    });
  }
  function pageEvent(id) {
    var nr = lauf;
    (id === 'neu' ? Promise.resolve({ title: '', starts_on: '', starts_at: '', location: '', description: '', link: '' }) : BSN.getEvent(id)).then(function (e) {
      if (nr !== lauf) return;
      if (!e) { view.innerHTML = '<h1>Termin nicht gefunden</h1><p><a href="#termine">Zurück zur Liste</a></p>'; return; }
      dirty = false;
      view.innerHTML = '<h1>' + (id === 'neu' ? 'Neuer Termin' : 'Termin bearbeiten') + '</h1><form class="panel" id="evForm" style="max-width:640px" novalidate>' +
        '<label class="field" style="margin-top:0"><span>Name der Veranstaltung</span><input id="eTitle" required value="' + esc(e.title) + '"></label>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px"><label class="field"><span>Datum</span><input type="date" id="eDate" required value="' + esc(e.starts_on) + '"></label>' +
        '<label class="field"><span>Uhrzeit (kann leer bleiben)</span><input type="time" id="eTime" value="' + esc(e.starts_at) + '"></label></div>' +
        '<label class="field"><span>Ort</span><input id="eLoc" value="' + esc(e.location) + '"></label>' +
        '<label class="field"><span>Beschreibung (kurz)</span><textarea id="eDesc" maxlength="500">' + esc(e.description) + '</textarea></label>' +
        '<label class="field"><span>Link für mehr Infos (kann leer bleiben)</span><input type="url" id="eLink" placeholder="https://" value="' + esc(e.link) + '"></label>' +
        '<div class="form-error" id="eErr" role="alert" hidden></div>' +
        '<div class="side-row" style="margin-top:22px"><button class="btn btn-primary" type="submit">Termin speichern</button><a class="btn btn-secondary" href="#termine">Abbrechen</a></div></form>';
      var f = document.getElementById('evForm'); f.oninput = function () { dirty = true; };
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var rec = { id: e.id, title: document.getElementById('eTitle').value.trim(), starts_on: document.getElementById('eDate').value, starts_at: document.getElementById('eTime').value,
          location: document.getElementById('eLoc').value.trim(), description: document.getElementById('eDesc').value.trim(), link: document.getElementById('eLink').value.trim() };
        var err = document.getElementById('eErr'), m = [];
        if (!rec.title) m.push('einen Namen'); if (!rec.starts_on) m.push('ein Datum');
        if (rec.link && !/^https?:\/\//i.test(rec.link)) { err.textContent = 'Der Link muss mit https:// beginnen.'; err.hidden = false; return; }
        if (m.length) { err.textContent = 'Es fehlt noch ' + m.join(' und ') + '.'; err.hidden = false; return; }
        BSN.saveEvent(rec).then(function () { dirty = false; toast('Termin gespeichert.'); location.hash = '#termine'; }).catch(function (x) { err.textContent = x.message; err.hidden = false; });
      });
    });
  }

  /* ---------- Kein Zugriff ---------- */
  var NAMEN = { termine: 'Termine', termin: 'Termine', blaulicht: 'Blaulicht', planung: 'Planung', werbung: 'Werbung', anzeige: 'Werbung', generator: 'Generator' };
  function pageKeinZugriff(bereich) {
    view.innerHTML = '<section class="panel kein-zugriff"><h1>Keine Berechtigung</h1>' +
      '<p>Für den Bereich „' + esc(NAMEN[bereich] || bereich) + '“ hast du keine Rechte. Alle anderen Bereiche kannst du ganz normal nutzen.</p>' +
      '<p>Wenn du hier etwas brauchst, sag Lennart Bescheid.</p>' +
      (darf('beitraege') ? '<p class="side-row"><a class="btn btn-primary btn-sm" href="#beitraege">Zu den Beiträgen</a><a class="btn btn-secondary btn-sm" href="#editor/neu">Neuen Beitrag schreiben</a></p>' : '') +
      '</section>';
  }

  /* ---------- Weiche ---------- */
  function route() {
    var h = location.hash.replace('#', '') || 'uebersicht', p = h.split('/'), nr = ++lauf;
    aktiv = p[0];
    document.querySelectorAll('[data-tab]').forEach(function (a) {
      if (a.dataset.tab === (p[0] === 'termin' ? 'termine' : p[0] === 'anzeige' ? 'werbung' : p[0] === 'editor' || p[0] === 'teilen' ? 'beitraege' : p[0])) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
    view.onclick = view.ondragstart = view.ondragover = view.ondragend = view.ondrop = null; // Reste der Planung
    if (!darf(p[0])) return pageKeinZugriff(p[0]);
    if (p[0] === 'planung') return window.BSNPlanung.zeigen(view, toast, ask);
    if (p[0] === 'werbung' || p[0] === 'anzeige') return window.BSNWerbung.zeigen(view, p, toast, ask, function (d) { dirty = d; });
    if (p[0] === 'editor') return pageEditor(p[1] || 'neu');
    if (p[0] === 'termine') return pageEvents();
    if (p[0] === 'blaulicht') return pageBlaulicht();
    if (p[0] === 'termin') return pageEvent(p[1] || 'neu');
    if (p[0] === 'generator') return window.BSNGenerator.zeigen(view, p[1], toast);
    if (p[0] === 'teilen') return BSN.getById(p[1]).then(function (a) {
      if (nr !== lauf) return;
      if (!a) { view.innerHTML = '<h1>Beitrag nicht gefunden</h1><p><a href="#beitraege">Zurück zur Liste</a></p>'; return; }
      window.BSNGenerator.paket(view, toast, a);
    }).catch(function (x) { view.innerHTML = '<h1>Das hat nicht geklappt</h1><p>' + esc(x.message) + '</p>'; });
    if (aktiv !== 'beitraege') aktiv = 'uebersicht';
    if (articles) zeichnen(); else view.innerHTML = '<h1>' + (aktiv === 'beitraege' ? 'Beiträge' : 'Übersicht') + '</h1><p class="empty">Wird geladen …</p>';
    laden();
  }
  var prev = location.hash;
  window.addEventListener('hashchange', function () {
    if (dirty && !window.confirm('Du hast ungespeicherte Änderungen. Wirklich verlassen?')) { history.replaceState(null, '', prev); return; }
    dirty = false; prev = location.hash; route();
  });
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  document.getElementById('logout').addEventListener('click', function () { BSN.signOut().then(function () { location.href = 'login.html'; }); });

  /* Zutritt nur mit Anmeldung */
  BSN.getUser().then(function (u) {
    if (!u) { location.replace('login.html'); return; }
    return BSN.rolle(u).then(function (r) {
      rolle = r;
      document.querySelectorAll('[data-tab]').forEach(function (a) { if (!darf(a.dataset.tab)) a.classList.add('gesperrt'); });
      if (!darf('editor')) document.querySelectorAll('.admin-actions a[href="#editor/neu"]').forEach(function (a) { a.hidden = true; });
      document.body.hidden = false; R.demoBadge(); route();
      if (rolle !== 'chef') return;
      // Absender-Schlüssel für Mitteilungen einmalig anlegen lassen (falls der Versand eingerichtet ist).
      if (BSN.live) BSN.pushPublicKey().then(function (k) { if (!k) return BSN.pushInit(); }).catch(function () {});
    });
  }).catch(function () { location.replace('login.html'); });
})();
