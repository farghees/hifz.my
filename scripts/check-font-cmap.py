"""Compares the UthmanicHafs cmap with every character the app renders in [lang=ar] (Uthmani font mode).
Run: python3 scripts/check-font-cmap.py   (needs fontTools: pip install fonttools brotli; or PYTHONPATH=<dir with fontTools>)"""
import collections, json, os, re, sys, unicodedata
from fontTools.ttLib import TTFont

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
cmap = TTFont(os.path.join(root, 'public/fonts/UthmanicHafs1Ver18.woff2')).getBestCmap()
AR = '٠١٢٣٤٥٦٧٨٩'
used = collections.defaultdict(collections.Counter)
where = {}

def feed(source, text, at):
    for ch in text:
        used[source][ord(ch)] += 1
        where.setdefault((source, ord(ch)), at)

for s in range(1, 115):
    for v in json.load(open(os.path.join(root, f'public/data/surah/{s}.json')))['verses']:
        feed('verse q (full text incl. NBSP + digits tail)', v['q'], f"{s}:{v['n']}")
        feed('ayah-end digits as rendered', ''.join(AR[int(d)] for d in str(v['n'])), f"{s}:{v['n']}")
sample = open(os.path.join(root, 'src/lib/sampleText.js')).read()
for name, body in re.findall(r'export const (\w+) = (\{.*?\})', sample):
    feed(f'{name} (q)', json.loads(body)['q'], name)
feed('settings size glyph', 'ع', 'SettingsDrawer')
feed('NBSP before the end mark', ' ', 'Ayah.jsx')
feed('sajdah sign', '۩', 'Ayah.jsx')

missing = 0
for source, counter in used.items():
    gone = sorted(cp for cp in counter if cp not in cmap)
    print(f'{source}: {len(counter)} distinct code points, {sum(counter.values())} glyphs, missing {len(gone)}')
    for cp in gone:
        print(f'   U+{cp:04X} {unicodedata.name(chr(cp), "?")} x{counter[cp]} e.g. {where[(source, cp)]}')
    missing += len(gone)
print('MISSING GLYPHS:', missing)
sys.exit(1 if missing else 0)
