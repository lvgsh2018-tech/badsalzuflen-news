#!/usr/bin/env python3
"""Baut die fertige Webseite nach _site/.

Kopiert die Seite und legt zusätzlich an, was Suchmaschinen und Link-Vorschauen brauchen:
  beitrag/<slug>.html  eine feste Seite pro veröffentlichtem Beitrag (Vorlage: artikel.html)
  blaulicht/<nr>.html  eine feste Seite pro Blaulicht-Meldung (Vorlage: blaulicht.html)
  beitrag/liste.js     welche Beiträge und Meldungen eine feste Seite haben
  index.html           die neuesten Beiträge stehen schon fertig unter „Alle Nachrichten“ (seit 2026-12-30)
  blaulicht.html       die neuesten Meldungen stehen schon fertig in der Liste (seit 2026-12-30)
  sitemap.xml          Inhaltsverzeichnis für Suchmaschinen
  stand.txt            Prüfsumme; daran erkennt der Zeitplan, ob neu veröffentlicht werden muss
  bilder/<name>        Kopie jedes Bildes aus dem Supabase-Speicher „bilder“, bilder/klein/<name> verkleinert
                       für Kacheln (seit 2026-12-08: Bilder kommen von der eigenen Seite statt von Supabase,
                       weil Supabase sonst das kostenlose Datenkontingent sprengt)

Aufruf:  python3 werkzeug/seiten_bauen.py
Braucht nur Python; für die kleinen Kachelbilder zusätzlich Pillow (fehlt es, gibt es nur die großen Kopien).
Läuft automatisch über .github/workflows/seite.yml. Geladene Bilder werden in .bildcache/ aufgehoben (bei GitHub
zwischen den Läufen gesichert), damit jedes Bild nur ein einziges Mal von Supabase geholt wird.
"""
import hashlib
import html
import json
import os
import re
import shutil
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / '_site'
SITE = 'https://badsalzuflennews.de/'
NAME = 'Bad Salzuflen News'
BERLIN = ZoneInfo('Europe/Berlin')
MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August',
          'September', 'Oktober', 'November', 'Dezember']
# Gehört nicht auf die veröffentlichte Seite
SKIP = shutil.ignore_patterns('.git', '.github', '.claude', '.DS_Store', '.gitignore', '_site', '__pycache__', '.bildcache',
                              'werkzeug', 'supabase', 'design-system', 'README.md')
# Feste Unterseiten fürs Inhaltsverzeichnis (Impressum, Datenschutz, Redaktion bleiben draußen)
PAGES = ['', 'blaulicht.html', 'termine.html', 'angebot.html', 'werbung.html', 'team.html', 'kontakt.html']


CACHE = ROOT / '.bildcache'
KLEIN = 900  # längste Seite der Kachelbilder in Pixeln
# Bilder mit eigener Kopie: Name → 1 (nur groß) oder 2 (groß und klein). Wird in main() gefüllt.
EIGENE = {}


def eigen(url, base, klein=False):
    """Supabase-Bildadresse → Adresse der eigenen Kopie auf badsalzuflennews.de (gleiche Regel wie R.bild in render.js)."""
    url = url or ''
    own = base + '/storage/v1/object/public/bilder/'
    if not url.startswith(own):
        return url
    name = re.sub(r'[#?].*$', '', url[len(own):])
    if name not in EIGENE:
        return url
    return '/bilder/' + ('klein/' if klein and EIGENE[name] == 2 else '') + name


def holen(url, timeout=60):
    req = urllib.request.Request(url, headers={'User-Agent': 'BadSalzuflenNews-Seitenbau/1.0'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def bilder(base, key):
    """Kopiert alle Bilder aus dem Speicher „bilder“ nach _site/bilder/ (plus verkleinerte Fassung).
    Reihenfolge der Quellen: .bildcache/ → schon veröffentlichte Kopie auf badsalzuflennews.de → Supabase.
    Gibt zurück, ob neue Dateien in .bildcache/ gelandet sind."""
    namen, offset = [], 0
    while True:
        req = urllib.request.Request(base + '/storage/v1/object/list/bilder', method='POST',
                                     data=json.dumps({'prefix': '', 'limit': 1000, 'offset': offset}).encode(),
                                     headers={'apikey': key, 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
        with urllib.request.urlopen(req, timeout=30) as r:
            teil = json.load(r)
        namen += [x['name'] for x in teil if x.get('id') and re.fullmatch(r'[A-Za-z0-9._-]+', x.get('name') or '')]
        if len(teil) < 1000:
            break
        offset += 1000
    # Zum Ausprobieren auf dem Mac: BILDER_PROBE=10 holt nur die 10 neuesten, spart Datenvolumen bei Supabase.
    if os.environ.get('BILDER_PROBE'):
        namen = sorted(namen, reverse=True)[:int(os.environ['BILDER_PROBE'])]
    try:
        from PIL import Image
    except ImportError:
        Image = None
        print('Pillow fehlt: keine kleinen Kachelbilder, es werden die großen Kopien benutzt.')
    (CACHE / 'klein').mkdir(parents=True, exist_ok=True)
    neu, von_supabase, fehler = False, 0, 0
    for n in namen:
        gross, klein = CACHE / n, CACHE / 'klein' / n
        if not gross.exists():
            daten = None
            try:
                daten = holen(SITE + 'bilder/' + n)
            except Exception:
                try:
                    daten = holen(base + '/storage/v1/object/public/bilder/' + n)
                    von_supabase += 1
                except Exception as e:
                    print('Bild nicht erreichbar, bleibt bei Supabase:', n, e)
                    fehler += 1
                    continue
            gross.write_bytes(daten)
            neu = True
        if Image and not klein.exists():
            try:
                with Image.open(gross) as im:
                    if max(im.size) > KLEIN:
                        im = im.convert('RGB')
                        im.thumbnail((KLEIN, KLEIN), Image.LANCZOS)
                        im.save(klein, 'JPEG', quality=78, optimize=True, progressive=True)
                    else:
                        shutil.copyfile(gross, klein)
                neu = True
            except Exception as e:
                print('Kleines Bild nicht machbar:', n, e)
        EIGENE[n] = 2 if klein.exists() else 1
    shutil.copytree(CACHE, OUT / 'bilder', dirs_exist_ok=True)
    print('%d Bilder kopiert (%d neu von Supabase geholt, %d nicht erreichbar)' % (len(EIGENE), von_supabase, fehler))
    return neu


def esc(s):
    return html.escape(str(s or ''), quote=True)


def config():
    src = (ROOT / 'assets/js/config.js').read_text(encoding='utf-8')
    url = re.search(r'SUPABASE_URL:\s*"([^"]+)"', src)
    key = re.search(r'SUPABASE_KEY:\s*"([^"]+)"', src)
    if not url or not key:
        sys.exit('assets/js/config.js enthält keine Verbindung zum Speicher.')
    return url.group(1).rstrip('/'), key.group(1)


def fetch(base, key, query):
    req = urllib.request.Request(base + '/rest/v1/' + query, headers={'apikey': key})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def articles(base, key):
    return fetch(base, key, 'articles?select=*&status=eq.published&order=published_at.desc&limit=1000')


# Suchmeldungen nach Personen werden von der Polizei wieder zurückgezogen — die bekommen keine feste Seite
# und landen damit nicht bei Suchmaschinen (auf der Blaulicht-Seite selbst stehen sie wie bisher).
KEINE_SEITE = re.compile(r'vermiss|fahndung|wer kennt|identit', re.I)


def blaulicht(base, key):
    rows = fetch(base, key, 'blaulicht?select=*&hidden=eq.false&order=published_at.desc&limit=1000')
    return [m for m in rows if re.fullmatch(r'[A-Za-z0-9_-]+', m.get('source_id') or '')
            and not KEINE_SEITE.search(m.get('title') or '')]


def when(iso):
    """Zeitstempel aus dem Speicher (beliebig viele Nachkommastellen) lesen."""
    s = re.sub(r'\.\d+', '', str(iso)).replace('Z', '+00:00')
    return datetime.fromisoformat(s)


def date_de(iso):
    d = when(iso).astimezone(BERLIN)
    return '%d. %s %d' % (d.day, MONATE[d.month - 1], d.year)


def datetime_de(iso):
    d = when(iso).astimezone(BERLIN)
    return '%s, %02d:%02d Uhr' % (date_de(iso), d.hour, d.minute)


REDAKTION = 'Redaktion Bad Salzuflen News'


def verfasser_zeile(a):
    """Gleiche Regel wie R.verfasserZeile in assets/js/render.js: ohne Angabe gilt die Redaktion."""
    v = a.get('verfasser') or REDAKTION
    return '<p class="article-autor">%s<strong>%s</strong></p>' % ('Von der ' if v == REDAKTION else 'Von ', esc(v))


# ---------- Beitragstext absichern: gleiche Regeln wie R.sanitize in assets/js/render.js ----------
ALLOWED = {'p', 'h2', 'h3', 'strong', 'em', 'ul', 'ol', 'li', 'blockquote', 'a', 'br', 'figure', 'figcaption', 'img'}
RENAME = {'b': 'strong', 'i': 'em', 'h1': 'h2', 'h4': 'h3', 'h5': 'h3', 'h6': 'h3', 'div': 'p'}
DROP = {'script', 'style', 'iframe', 'object', 'embed'}
VOID = {'br', 'img', 'hr', 'input', 'meta', 'link', 'source', 'wbr', 'area', 'base', 'col', 'embed', 'track'}


class Tree(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = ('', {}, [])
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        node = (tag, dict(attrs), [])
        self.stack[-1][2].append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                break

    def handle_data(self, data):
        self.stack[-1][2].append(data)


def sanitize(body, base):
    own = base + '/storage/v1/object/public/bilder/'

    def text(node):
        return node if isinstance(node, str) else ''.join(text(c) for c in node[2])

    def out(node):
        if isinstance(node, str):
            return html.escape(node, quote=False)
        tag, attrs, kids = node
        if tag in DROP:
            return ''
        inner = ''.join(out(k) for k in kids)
        tag = RENAME.get(tag, tag)
        if tag not in ALLOWED:
            return inner
        if tag == 'br':
            return '<br>'
        if tag == 'img':
            src = attrs.get('src') or ''
            return '<img src="%s" alt="" loading="lazy" decoding="async">' % esc(eigen(src, base)) if src.startswith(own) else ''
        if tag == 'figcaption' and not text(node).strip():
            return ''
        if tag == 'figure' and '<img' not in inner:
            return ''
        if tag == 'a':
            href = attrs.get('href') or ''
            if re.match(r'(https?:|mailto:)', href, re.I):
                return '<a href="%s" rel="noopener noreferrer" target="_blank">%s</a>' % (esc(href), inner)
        return '<%s>%s</%s>' % (tag, inner, tag)

    t = Tree()
    t.feed(body or '')
    t.close()
    return ''.join(out(k) for k in t.root[2])


# Hat ein Beitrag eine Bildstrecke (Bildblock mit mehreren Bildern), steht die erste oben anstelle des Titelbilds.
# Gleiche Regel wie R.streckeOben in assets/js/render.js.
def strecke_oben(clean, credit):
    for m in re.finditer(r'<figure>(.*?)</figure>', clean, re.S):
        inner = m.group(1)
        if inner.count('<img') < 2:
            continue
        if '<figcaption>' not in inner and credit:
            inner += '<figcaption>%s</figcaption>' % esc(re.sub(r'^Foto:', 'Fotos:', credit))
        inner = inner.replace(' loading="lazy"', '', 1)
        return clean[:m.start()] + clean[m.end():], '<figure>%s</figure>' % inner
    return clean, None


def plain(body):
    return ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', body or '')).split())


def read_minutes(body):
    return max(1, round(len(re.sub(r'<[^>]+>', ' ', body or '').split()) / 200))


def description(a):
    """Kurzfassung für Suchergebnis und Link-Vorschau; kurze Kurzfassungen mit dem Textanfang auffüllen."""
    t = ' '.join((a.get('teaser') or '').split())
    if len(t) < 110:
        rest = plain(a.get('body'))
        t = (t + ('' if not t else ' ' if t[-1] in '.!?…' else ' – ') + rest).strip()
    if len(t) > 160:
        t = t[:158].rsplit(' ', 1)[0].rstrip(' ,;:–-') + ' …'
    return t


def swap(page, old, new):
    if old not in page:
        sys.exit('Vorlage artikel.html passt nicht mehr zum Bauwerkzeug, gesucht: ' + old[:70])
    return page.replace(old, new, 1)


def article_page(tpl, a, base):
    url = SITE + 'beitrag/' + a['slug'] + '.html'
    title, desc = a['title'], description(a)
    image = re.sub(r'#.*$', '', eigen(a.get('image_url'), base)) or SITE + 'assets/img/og-bild.png'
    if image.startswith('/'):
        image = SITE.rstrip('/') + image
    ld = {
        '@context': 'https://schema.org', '@type': 'NewsArticle', 'headline': title[:110], 'description': desc,
        'image': [image], 'datePublished': when(a['published_at']).isoformat(),
        'dateModified': when(a.get('updated_at') or a['published_at']).isoformat(),
        'articleSection': a.get('category') or '', 'inLanguage': 'de', 'mainEntityOfPage': url,
        'author': ({'@type': 'Organization', 'name': NAME, 'url': SITE}
                   if (a.get('verfasser') or REDAKTION) == REDAKTION
                   else {'@type': 'Person', 'name': a['verfasser'], 'url': SITE + 'team.html'}),
        'publisher': {'@type': 'Organization', 'name': NAME, 'url': SITE,
                      'logo': {'@type': 'ImageObject', 'url': SITE + 'assets/img/icon-512.png'}},
    }
    head = '\n'.join([
        '<title>%s — %s</title>' % (esc(title), NAME),
        '<meta name="description" content="%s">' % esc(desc),
        '<link rel="canonical" href="%s">' % url,
        '<meta property="og:type" content="article">',
        '<meta property="og:url" content="%s">' % url,
        '<meta property="og:title" content="%s">' % esc(title),
        '<meta property="og:description" content="%s">' % esc(desc),
        '<meta property="og:locale" content="de_DE">',
        '<meta property="article:published_time" content="%s">' % when(a['published_at']).isoformat(),
        '<script type="application/ld+json">%s</script>' % json.dumps(ld, ensure_ascii=False).replace('</', '<\\/'),
    ])
    text, oben = strecke_oben(sanitize(a.get('body'), base), a.get('image_credit'))
    body = (
        ('<p class="ad-kennung"><span class="ad-label">Anzeige</span> Dieser Beitrag ist eine bezahlte Anzeige.</p>'
         if a.get('anzeige') else '') +
        '<span class="tag tag-dark">%s</span><h1>%s</h1>' % (esc(a.get('category')), esc(title)) +
        verfasser_zeile(a) +
        '<p class="article-meta">Veröffentlicht am <time datetime="%s">%s</time><span class="meta-punkt"> · </span>'
        '<span class="meta-lesezeit">%d Min. Lesezeit</span></p>' % (
            esc(a['published_at']), datetime_de(a['published_at']), read_minutes(a.get('body'))) +
        (oben or ('<figure><img src="%s" alt="">%s</figure>' % (
            esc(eigen(a['image_url'], base)),
            '<figcaption>%s</figcaption>' % esc(a['image_credit']) if a.get('image_credit') else '')
         if a.get('image_url') else '')) +
        ('<p class="article-lede">%s</p>' % esc(a['teaser']) if a.get('teaser') else '') +
        '<div class="article-body">%s</div>' % text
    )
    page = swap(tpl, '<meta charset="UTF-8">', '<meta charset="UTF-8">\n<base href="/">')
    page = swap(page, '<title>Beitrag — Bad Salzuflen News</title>', head)
    page = swap(page, '<meta property="og:image" content="https://badsalzuflennews.de/assets/img/og-bild.png">',
                '<meta property="og:image" content="%s">' % esc(image))
    page = swap(page, '<article class="article" id="article" aria-live="polite"><p>Beitrag wird geladen …</p></article>',
                '<article class="article" id="article" aria-live="polite" data-slug="%s" data-stand="%s">%s</article>'
                % (esc(a['slug']), esc(a.get('updated_at')), body))
    return page


def swap_bl(page, old, new):
    if old not in page:
        sys.exit('Vorlage blaulicht.html passt nicht mehr zum Bauwerkzeug, gesucht: ' + old[:70])
    return page.replace(old, new, 1)


def bl_quelle(m):
    """Link zur Original-Meldung und die Seite, von der sie stammt (Polizei: presseportal.de, Feuerwehr: ihre eigene Seite)."""
    src = m.get('source_url') or ''
    if (m.get('source_id') or '').startswith('fw-'):
        ok = re.match(r'https://www\.feuerwehrbadsalzuflen\.de/', src, re.I)
        return (src if ok else 'https://www.feuerwehrbadsalzuflen.de/einsatzberichte/'), 'feuerwehrbadsalzuflen.de'
    ok = re.match(r'https://(www\.)?presseportal\.de/', src, re.I)
    return (src if ok else 'https://www.presseportal.de/blaulicht/nr/12727'), 'presseportal.de'


def blaulicht_page(tpl, m, base):
    url = SITE + 'blaulicht/' + m['source_id'] + '.html'
    title, place, src_name = m['title'], m.get('place') or 'Bad Salzuflen', m.get('source_name') or 'Polizei Lippe'
    src, src_site = bl_quelle(m)
    bild = SITE + 'assets/img/' + ('feuerwehr.jpg' if m['source_id'].startswith('fw-') else 'blaulicht.jpg')
    desc = plain(m.get('body')) or ' '.join((m.get('teaser') or '').split())
    if len(desc) > 160:
        desc = desc[:158].rsplit(' ', 1)[0].rstrip(' ,;:–-') + ' …'
    d = when(m['published_at']).astimezone(BERLIN)
    stamp = '%d. %s %d, %02d:%02d Uhr' % (d.day, MONATE[d.month - 1], d.year, d.hour, d.minute)
    full = '%s: %s' % (place, title) if place.lower() not in title.lower() else title
    ld = {
        '@context': 'https://schema.org', '@type': 'NewsArticle', 'headline': full[:110], 'description': desc,
        'image': [bild], 'datePublished': when(m['published_at']).isoformat(),
        'inLanguage': 'de', 'mainEntityOfPage': url, 'isBasedOn': src,
        'author': {'@type': 'Organization', 'name': src_name},
        'publisher': {'@type': 'Organization', 'name': NAME, 'url': SITE,
                      'logo': {'@type': 'ImageObject', 'url': SITE + 'assets/img/icon-512.png'}},
    }
    body = (
        '<span class="tag tag-dark">%s</span><h1>%s</h1>' % (esc(place), esc(title)) +
        '<p class="article-meta">%s · <time datetime="%s">%s</time></p>' % (esc(src_name), esc(m['published_at']), stamp) +
        '<div class="article-body">%s</div>' % sanitize(m.get('body'), base) +
        '<p class="bl-source"><strong>Quelle:</strong> %s, %s — '
        '<a href="%s" target="_blank" rel="noopener noreferrer">%s</a></p>' % (esc(src_name), src_site, esc(src), esc(src))
    )
    page = swap_bl(tpl, '<meta charset="UTF-8">', '<meta charset="UTF-8">\n<base href="/">')
    page = swap_bl(page, '<title>Blaulicht — Bad Salzuflen News</title>',
                   '<title>%s — Blaulicht — %s</title>' % (esc(full), NAME))
    page = swap_bl(page, '<meta name="description" content="Meldungen der Polizei und Einsätze der Feuerwehr in Bad Salzuflen und den Ortsteilen.">',
                   '<meta name="description" content="%s">' % esc(desc))
    page = swap_bl(page, '<meta property="og:title" content="Blaulicht — Bad Salzuflen News">',
                   '<meta property="og:title" content="%s">' % esc(full))
    page = swap_bl(page, '<meta property="og:description" content="Meldungen der Polizei und Einsätze der Feuerwehr in Bad Salzuflen und den Ortsteilen.">',
                   '<meta property="og:description" content="%s">' % esc(desc))
    page = swap_bl(page, '<meta property="og:image" content="https://badsalzuflennews.de/assets/img/og-bild.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">',
                   '<meta property="og:image" content="%s">' % bild)
    page = swap_bl(page, '<meta property="og:type" content="website">\n<link rel="canonical" href="https://badsalzuflennews.de/blaulicht.html">',
                   '<meta property="og:type" content="article">\n<meta property="og:url" content="%s">\n<link rel="canonical" href="%s">\n'
                   '<script type="application/ld+json">%s</script>'
                   % (url, url, json.dumps(ld, ensure_ascii=False).replace('</', '<\\/')))
    page = swap_bl(page, '<section class="section" id="liste">', '<section class="section" id="liste" hidden>')
    page = swap_bl(page, '<div class="article-wrap" id="einzeln" hidden>', '<div class="article-wrap" id="einzeln">')
    page = swap_bl(page, '<article class="article" id="bl-article" aria-live="polite"><p>Meldung wird geladen …</p></article>',
                   '<article class="article" id="bl-article" aria-live="polite" data-id="%s">%s</article>'
                   % (esc(m['source_id']), body))
    return page


# ---------- Feste Links zu den neuesten Beiträgen (seit 2026-12-30) ----------
# Suchmaschinen finden Neues schneller, wenn die Links schon in der Seite stehen und nicht erst nachgeladen werden.
# Die Karten sehen genauso aus wie R.card (render.js) bzw. item() (blaulicht.js); die Skripte zeichnen sie danach frisch.
KARTEN_START = 9      # wie PAGE in home.js
KARTEN_WEITERE = 3
MELDUNGEN_LISTE = 30
VERLAUF = [('#1E3A66', '#4A66B0'), ('#3A3F86', '#8A78C8'), ('#1E5A78', '#5FA3B8'),
           ('#5A3F86', '#B48AC8'), ('#2C4A7A', '#D9A441'), ('#284B63', '#7BA3A8')]  # wie PH in render.js


def karte(a, base):
    img, cat = a.get('image_url') or '', a.get('category') or ''
    if img:
        m = re.search(r'#fp=(\d{1,3}(?:\.\d+)?),(\d{1,3}(?:\.\d+)?)$', img)
        x, y = m.groups() if m else ('50', '50')
        bild = ('<img src="%s" alt="" loading="lazy" decoding="async" style="object-position:%s%% %s%%;transform-origin:%s%% %s%%">'
                % (esc(eigen(img, base, klein=True)), x, y, x, y))
    else:
        h = 0
        for c in cat:
            h = (h * 31 + ord(c)) & 0xFFFFFFFF
        bild = '<div class="ph" style="background:linear-gradient(140deg,%s,%s)" aria-hidden="true"></div>' % VERLAUF[h % len(VERLAUF)]
    tag = '<span class="tag tag-dark">%s</span>' % esc(cat)
    if a.get('anzeige'):
        tag = '<span class="tag-row"><span class="ad-label">Anzeige</span>%s</span>' % tag
    return ('<a class="post-card" href="beitrag/%s.html"><div class="post-media">%s</div><div class="post-text">%s'
            '<h3>%s</h3><p>%s</p><time datetime="%s">%s</time></div></a>' % (
                a['slug'], bild, tag, esc(a['title']), esc(a.get('teaser')), esc(a['published_at']), date_de(a['published_at'])))


def weitere(page, arts, base, slug=None):
    """„Weitere Nachrichten“ unter Beitrag oder Meldung: die neuesten Beiträge, ohne den gerade offenen und ohne Anzeigen."""
    neu = [a for a in arts if a['slug'] != slug and not a.get('anzeige')][:KARTEN_WEITERE]
    if not neu:
        return page
    return einsetzen(page, '</main>', '</main>\n<aside class="weitere" aria-labelledby="weitereTitel">\n  <div class="container">\n'
                     '    <h2 id="weitereTitel">Weitere Nachrichten</h2>\n    <div class="post-grid">%s</div>\n  </div>\n</aside>'
                     % ''.join(karte(a, base) for a in neu))


def meldung(m):
    place, t = m.get('place') or '', m.get('teaser') or ''
    ort = re.split(r'\s*(?:/|,|;|\bund\b)\s*', place)[0] or place
    if len(t) >= 200:
        t = re.sub(r'\s+\S*$', '', t) + ' …'
    return ('<a class="bl-item" href="blaulicht/%s.html"><div class="bl-meta"><span class="tag tag-dark">%s</span>'
            '<span class="bl-von">%s</span><time datetime="%s">%s</time></div><h3>%s</h3><p>%s</p></a>' % (
                m['source_id'], esc(ort), 'Feuerwehr' if m['source_id'].startswith('fw-') else 'Polizei',
                esc(m['published_at']), datetime_de(m['published_at']), esc(m['title']), esc(t)))


def einsetzen(page, old, new):
    """Wie swap, bricht den Bau aber nicht ab: ohne diese Links funktioniert die Seite trotzdem."""
    if old not in page:
        print('Feste Links nicht eingesetzt, Stelle nicht gefunden:', old[:70])
        return page
    return page.replace(old, new, 1)


def sitemap(arts, bls):
    fresh = datetime.now(timezone.utc) - timedelta(days=2)
    rows = ['  <url><loc>%s%s</loc></url>' % (SITE, p) for p in PAGES]
    for a in arts:
        pub = when(a['published_at'])
        news = ''
        if pub > fresh:  # Google News liest nur Beiträge der letzten zwei Tage
            news = ('<news:news><news:publication><news:name>%s</news:name><news:language>de</news:language>'
                    '</news:publication><news:publication_date>%s</news:publication_date>'
                    '<news:title>%s</news:title></news:news>' % (NAME, pub.isoformat(), esc(a['title'])))
        rows.append('  <url><loc>%sbeitrag/%s.html</loc><lastmod>%s</lastmod>%s</url>' % (
            SITE, a['slug'], when(a.get('updated_at') or a['published_at']).isoformat(), news))
    for m in bls:
        rows.append('  <url><loc>%sblaulicht/%s.html</loc><lastmod>%s</lastmod></url>' % (
            SITE, m['source_id'], when(m['published_at']).isoformat()))
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
            'xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n' + '\n'.join(rows) + '\n</urlset>\n')


def main():
    base, key = config()
    arts = [a for a in articles(base, key)
            if a.get('published_at') and re.fullmatch(r'[a-z0-9-]+', a.get('slug') or '')]
    if not arts:
        # Lieber gar nicht veröffentlichen als alle Beitragsseiten löschen
        sys.exit('Keine veröffentlichten Beiträge erhalten — Abbruch, die Seite bleibt wie sie ist.')

    try:
        bls = blaulicht(base, key)
    except Exception as e:  # Blaulicht darf den Bau der Beiträge nicht aufhalten
        print('Blaulicht-Meldungen nicht erreichbar, es werden keine Seiten dafür gebaut:', e)
        bls = []

    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(ROOT, OUT, ignore=SKIP)
    try:
        neue_bilder = bilder(base, key)
    except Exception as e:  # Ohne Kopien zeigt die Seite die Bilder wie bisher direkt von Supabase
        print('Bilder nicht kopiert, die Seite nutzt weiter Supabase:', e)
        neue_bilder = False

    tpl = (ROOT / 'artikel.html').read_text(encoding='utf-8')
    (OUT / 'beitrag').mkdir(exist_ok=True)
    for a in arts:
        (OUT / 'beitrag' / (a['slug'] + '.html')).write_text(
            weitere(article_page(tpl, a, base), arts, base, a['slug']), encoding='utf-8')
    tpl_bl = (ROOT / 'blaulicht.html').read_text(encoding='utf-8')
    (OUT / 'blaulicht').mkdir(exist_ok=True)
    for m in bls:
        (OUT / 'blaulicht' / (m['source_id'] + '.html')).write_text(
            weitere(blaulicht_page(tpl_bl, m, base), arts, base), encoding='utf-8')
    start = (ROOT / 'index.html').read_text(encoding='utf-8')
    (OUT / 'index.html').write_text(einsetzen(
        start, '<div class="post-grid" id="postGrid"></div>',
        '<div class="post-grid" id="postGrid">%s</div>' % ''.join(karte(a, base) for a in arts[:KARTEN_START])), encoding='utf-8')
    if bls:
        (OUT / 'blaulicht.html').write_text(einsetzen(
            tpl_bl, '<p class="posts-note">Meldungen werden geladen …</p>',
            ''.join(meldung(m) for m in bls[:MELDUNGEN_LISTE])), encoding='utf-8')
    (OUT / 'beitrag/liste.js').write_text(
        '/* Automatisch erzeugt: Beiträge und Blaulicht-Meldungen mit fester Seite. */\n'
        'window.BSN_SEITEN = %s;\nwindow.BSN_BLAULICHT = %s;\n'
        '/* Bilder mit eigener Kopie unter bilder/ (2 = auch klein unter bilder/klein/) */\nwindow.BSN_BILDER = %s;\n' % (
            json.dumps({a['slug']: 1 for a in arts}, separators=(',', ':')),
            json.dumps({m['source_id']: 1 for m in bls}, separators=(',', ':')),
            json.dumps(EIGENE, separators=(',', ':'), sort_keys=True)), encoding='utf-8')
    (OUT / 'sitemap.xml').write_text(sitemap(arts, bls), encoding='utf-8')

    h = hashlib.sha256()
    for f in sorted(p for p in OUT.rglob('*') if p.is_file()):
        h.update(str(f.relative_to(OUT)).encode())
        h.update(f.read_bytes())
    (OUT / 'stand.txt').write_text(h.hexdigest() + '\n', encoding='utf-8')
    print('%d Beitragsseiten und %d Blaulicht-Seiten gebaut, Stand %s' % (len(arts), len(bls), h.hexdigest()[:12]))
    # Für GitHub: nur wenn neue Bilder dazugekommen sind, wird .bildcache/ neu gesichert.
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a') as f:
            f.write('neue_bilder=%s\n' % ('ja' if neue_bilder else 'nein'))


if __name__ == '__main__':
    main()
