# Freesound helper used to find the game's sound effects. Run from a scratch folder.
# Freesound helper: search CC0 sounds and download HQ previews.
import json, os, sys, time, urllib.request, urllib.parse, urllib.error
def fetch(url):
    for k in range(5):
        try: return json.load(urllib.request.urlopen(url, timeout=30))
        except urllib.error.HTTPError as e:
            print('  (http', e.code, 'retry)', file=sys.stderr); time.sleep(4 * (k + 1))
    raise RuntimeError('failed ' + url)
# API key from $FREESOUND_KEY or ~/.secrets/freesound (never commit it)
KEY = os.environ.get('FREESOUND_KEY') or open(os.path.expanduser('~/.secrets/freesound')).read().strip()
def search(q, n=15, maxdur=None, mindur=None, sort='rating_desc'):
    f = 'license:"Creative Commons 0"'
    if maxdur or mindur: f += f' duration:[{mindur or 0} TO {maxdur or 100000}]'
    url = 'https://freesound.org/apiv2/search/text/?' + urllib.parse.urlencode({
        'query': q, 'filter': f, 'sort': sort, 'page_size': n, 'token': KEY,
        'fields': 'id,name,duration,username,num_downloads,avg_rating,num_ratings,tags,previews,samplerate,description'})
    return fetch(url)['results']
def get(sid, out):
    url = f'https://freesound.org/apiv2/sounds/{sid}/?' + urllib.parse.urlencode({'token': KEY, 'fields': 'id,name,username,license,previews,duration,url'})
    s = fetch(url)
    urllib.request.urlretrieve(s['previews']['preview-hq-ogg'], out)
    return s
if __name__ == '__main__':
    q = sys.argv[1]; maxdur = float(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2] != '-' else None
    mindur = float(sys.argv[3]) if len(sys.argv) > 3 else None
    for s in search(q, 15, maxdur, mindur, sort=os.environ.get('SORT', 'rating_desc')):
        print(f"{s['id']:>7} {s['duration']:6.1f}s r{s['avg_rating']:.1f}/{s['num_ratings']:<3} dl{s['num_downloads']:<6} {s['username'][:14]:14} {s['name'][:70]}")
