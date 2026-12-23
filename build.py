#!/usr/bin/env python3
"""Builds one unsigned Samsung TV (Tizen) app per service into unsigned/.

  python3 build.py               tiles use each service's own logo, downloaded from its website
  python3 build.py --text-icons  tiles show the service's name instead (our own apps keep their drawn tile)

Needs Python 3.8+ and Google Chrome (or Chromium), which draws the tiles. Set CHROME=/path/to/chrome if it isn't found.
"""
import base64, json, os, pathlib, shutil, subprocess, sys, tempfile, urllib.request, zipfile
ROOT = pathlib.Path(__file__).resolve().parent
VERSION = '1.1.0'   # raise this with every change, or the TV may keep the old copy
# id (exactly 10 letters/digits, never change it once installed), app name, Persian name, website, start page
# background and text colour, logo, how the logo sits in the tile (cover = fills it, contain = whole logo with a margin)
APPS = [
    ('FilimoWeb1', 'Filimo', 'فیلیمو', 'https://tv.filimo.com/fa', '#141414', '#f7b83f',
     'https://www.filimo.com/asparagus/asp-r/dark/assets/pwa/icons/icon-512-maskable.png', 'cover'),
    ('FilmnetWb1', 'Filmnet', 'فیلم‌نت', 'https://tv.filmnet.ir/', '#ffffff', '#d22c4e',
     'https://filmnet.ir/web-app-manifest-512x512.png', 'cover'),
    ('NamavaWeb1', 'Namava', 'نماوا', 'https://tv.namava.ir/', '#0b72d4', '#ffffff',
     'https://www.namava.ir/apple-icon-512x512.png', 'cover'),
    ('AparatWeb1', 'Aparat', 'آپارات', 'https://tv.aparat.com/', '#000000', '#ffffff',
     'https://www.aparat.com/clover/shorts/icon-512x512.png', 'cover'),
    ('AparatSpt1', 'AparatSport', 'آپارات اسپرت', 'https://www.aparatsport.ir/', '#ffffff', '#231f20',
     'https://www.aparatsport.ir/static/img/logo/logo512.png', 'contain'),
    ('Footbl3601', 'Football360', 'فوتبال ۳۶۰', 'https://tv.football360.ir/', '#e1e4e9', '#14181f',
     'https://static.football360.ir/content-2/512.png', 'cover'),
    ('GapfilmWb1', 'Gapfilm', 'گپ فیلم', 'https://tv.gapfilm.ir/', '#000000', '#ffffff',
     'https://tv.gapfilm.ir/assets/logo.png', 'contain'),
    ('HavaAzan01', 'WeatherIran', 'هوا و اوقات شرعی', '', '#1f6fb8', '#ffffff', '', 'cover'),
]
# Your own additions, kept out of git: a JSON list with the same eight values per app.
LOCAL = ROOT / 'apps.local.json'
if LOCAL.exists(): APPS += json.loads(LOCAL.read_text(encoding='utf8'))
CONFIG = '''<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" id="http://local.tv/{name}" version="{version}" viewmodes="maximized">
  <tizen:application id="{id}.{name}" package="{id}" required_version="5.0"/>
  <content src="index.html"/>
  <feature name="http://tizen.org/feature/screen.size.normal.1080.1920"/>
  <icon src="icon.png"/>
  <name>{name}</name>
  <access origin="*" subdomains="true"/>
  <tizen:allow-navigation>*</tizen:allow-navigation>
  <tizen:privilege name="http://tizen.org/privilege/internet"/>
  <tizen:privilege name="http://tizen.org/privilege/tv.inputdevice"/>
  <tizen:content-security-policy>default-src * 'unsafe-inline' 'unsafe-eval' data: blob:</tizen:content-security-policy>
  <tizen:profile name="tv-samsung"/>
  <tizen:setting screen-orientation="landscape" context-menu="disable" background-support="disable" encryption="disable" install-location="auto" hwkey-event="enable"/>
</widget>
'''
# The TV blocks inline scripts and styles by default, so both live in their own files.
INDEX = '''<!doctype html>
<html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>{name}</title><link rel="stylesheet" href="style.css"></head>
<body><h1>{fa}</h1><p id="msg"></p><script src="app.js"></script><script src="launcher.js"></script></body></html>
'''
STYLE = '''html,body{{margin:0;height:100%;background:{bg};color:{fg};font-family:sans-serif}}
body{{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}}
h1{{font-size:96px;margin:0 0 32px}}p{{font-size:36px;margin:0;opacity:.8}}
'''
TEXT_TILE = '''<b>{fa}</b><span>{name}</span>'''
TILE = '''<!doctype html><meta charset="utf-8"><style>html,body{{margin:0;width:512px;height:423px;background:{bg};color:{fg};overflow:hidden}}
body{{display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:"Geeza Pro",Tahoma,sans-serif}}
b{{font-size:84px;line-height:1.3;white-space:nowrap}}span{{font:600 44px sans-serif;opacity:.75}}
.cover{{width:512px;height:423px;object-fit:cover}}.contain{{width:432px;height:340px;object-fit:contain}}</style>{body}'''


def chrome():
    names = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', r'C:\Program Files\Google\Chrome\Application\chrome.exe']
    found = os.environ.get('CHROME') or next((n for n in names if os.path.exists(n)), None) \
        or next(filter(None, map(shutil.which, ('google-chrome', 'chromium', 'chromium-browser'))), None)
    return found or sys.exit('Google Chrome was not found. Set CHROME=/path/to/chrome and try again.')


def logo(name, url):
    """The service's logo, kept in icons/ after the first download. None if it can't be fetched."""
    kept = ROOT / 'icons' / f'{name}.png'
    if not kept.exists():
        try:
            data = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=15).read()
        except OSError as e:
            print(f'{name}: logo not available ({e}), using a text tile'); return None
        if not data.startswith(b'\x89PNG'): print(f'{name}: logo is not a PNG, using a text tile'); return None
        kept.parent.mkdir(exist_ok=True); kept.write_bytes(data)
    return base64.b64encode(kept.read_bytes()).decode()


def tile(v, fit):
    drawn = ROOT / 'src' / v['name'].lower() / 'icon.svg'   # an app of our own can bring its own tile
    png = None if drawn.exists() or '--text-icons' in sys.argv else logo(v['name'], v['logo'])
    body = drawn.read_text(encoding='utf8') if drawn.exists() else f'<img class="{fit}" src="data:image/png;base64,{png}">' if png else TEXT_TILE.format(**v)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) if sys.version_info >= (3, 10) else tempfile.TemporaryDirectory() as t:
        page, out = pathlib.Path(t, 'i.html'), pathlib.Path(t, 'i.png')
        page.write_text(TILE.format(body=body, **v), encoding='utf8')
        subprocess.run([chrome(), '--headless', '--disable-gpu', '--hide-scrollbars', '--window-size=512,423', f'--user-data-dir={t}/p',
                        f'--screenshot={out}', page.as_uri()], check=True, capture_output=True, timeout=40)
        return out.read_bytes()


(ROOT / 'unsigned').mkdir(exist_ok=True)
for id_, name, fa, url, bg, fg, logo_url, fit in APPS:
    assert len(id_) == 10 and id_.isalnum()
    v = dict(id=id_, name=name, fa=fa, url=url, bg=bg, fg=fg, logo=logo_url, version=VERSION)
    out = ROOT / 'unsigned' / f'{name}.wgt'
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('config.xml', CONFIG.format(**v)); z.writestr('icon.png', tile(v, fit))
        own = ROOT / 'src' / name.lower()   # a service with its own app here instead of its website
        if own.is_dir():
            for f in sorted(own.iterdir()):
                if not f.name.startswith('.') and f.name != 'icon.svg': z.write(f, f.name)
        else:
            z.writestr('index.html', INDEX.format(**v)); z.writestr('style.css', STYLE.format(**v))
            z.writestr('app.js', f"window.APP = {{ url: '{url}' }};\n"); z.write(ROOT / 'src/launcher.js', 'launcher.js')
    print(out.name, out.stat().st_size, 'bytes')
