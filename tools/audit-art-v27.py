"""Read-only audit of the supplied A collection. No scripts, links or HTML extracted."""
import hashlib
import io
import json
import re
import stat
import sys
import zipfile
from pathlib import Path
from PIL import Image
import numpy as np

prefix = 'ball-forge-art/'
dest = Path('docs/evidence-v2.7')
source = Path(sys.argv[1])
sha = lambda data: hashlib.sha256(data).hexdigest()
files = {}
images = {}
names = set()
with zipfile.ZipFile(source) as z:
    assert len(z.infolist()) <= 150
    assert sum(e.file_size for e in z.infolist()) <= 80*1024*1024
    for e in z.infolist():
        path = e.filename.removeprefix(prefix)
        assert e.filename.startswith(prefix) and re.fullmatch(r'[a-zA-Z0-9_./-]+',path)
        assert not any(x in ('','.','..') or x.endswith('.') for x in path.split('/'))
        assert not stat.S_ISLNK(e.external_attr>>16) and not (e.flag_bits&1)
        assert path.lower() not in names and e.file_size <= 8*1024*1024
        names.add(path.lower())
        files[path] = z.read(e)
    sums = {name:digest for digest,name in (line.split('  ',1) for line in files['SHA256SUMS.txt'].decode().splitlines())}
    assert set(sums) == set(files)-{'SHA256SUMS.txt'}
    assert all(sha(files[name])==digest for name,digest in sums.items())

m = json.loads(files['manifest.json'])
assert len(m['classes']) == 15
expected = {m['mask']['path']:m['mask']}
for row in m['classes']:
    assert set(row['images'])=={'core','card','icon'}
    for key,im in row['images'].items():
        assert im['path']==f"classes/{row['id']}/ball_{row['id']}_{key}.png"
    for im in [*row['images'].values(),*row['parts']]:
        assert im['path'] not in expected
        expected[im['path']] = im
assert len(expected)==70 and set(expected)=={n for n in files if n.startswith(('shared/','classes/'))}
assert len(set(sums[n] for n in expected))==70
for name,data in files.items():
    if not name.endswith('.png'): continue
    with Image.open(io.BytesIO(data)) as im:
        assert im.format=='PNG' and max(im.size)<=4096 and im.width*im.height<=10_000_000 and im.n_frames==1
        im.verify()
    with Image.open(io.BytesIO(data)) as im:
        im.load()
        rec=images[name]={'size':list(im.size),'bytes':len(data),'mode':im.mode,'sha256':sums[name],
          'iccBytes':len(im.info.get('icc_profile',b'')), 'sRGBChunk':im.info.get('srgb')}
        if name not in expected:continue
        info=expected[name]
        assert (im.width,im.height,len(data),sums[name])==(info['width'],info['height'],info['bytes'],info['sha256'])
        assert im.mode=='RGBA' and im.width==im.height and im.width in (128,256,512,1024)
        alpha=np.array(im.getchannel('A'))
        assert alpha.max()==255 and not (alpha[0].any() or alpha[-1].any() or alpha[:,0].any() or alpha[:,-1].any())
        # Manifest measures coverage at alpha >=32. Check every nonzero pixel for clipping separately.
        l,t,r,b=im.getchannel('A').point(lambda a: 255 if a>=32 else 0).getbbox()
        rec['alphaBox']=[l,t,r-l,b-t]
        rec['matchesAlphaBox']=rec['alphaBox']==info['alphaBox']
        assert rec['matchesAlphaBox']
        if name.endswith('_core.png'):
            y,x=np.where(alpha>0)
            radii=np.hypot(x+.5-512,y+.5-512)
            rec['outsideMask']=int((radii>464).sum())
            rec['maxRadius']=round(float(radii.max()),2)
            assert not rec['outsideMask']
report={'status':'PASS','source':source.name,'sha256':sha(source.read_bytes()),'fileCount':len(files),
        'tree':sorted(files),'verifiedChecksums':len(sums),'decodedPNGs':len(images),'verifiedManifest':len(expected),
        'declaredColorSpace':m['colorSpace'],'images':images}
dest.mkdir(parents=True,exist_ok=True)
(dest/'asset-audit.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
print(len(files),len(images),len(expected),'alphaBox differences:',[n for n,r in images.items() if not r.get('matchesAlphaBox',True)])
print('ICC/sRGB',set((r['iccBytes'],r['sRGBChunk']) for r in images.values()))
print('asset bytes',sum(len(files[p]) for p in expected))
# Only release checked, inert images and manifest to the ignored build directory.
tmp=Path('artifacts/v27-source')
for name in [*expected,'manifest.json']:
    path=tmp/name
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(files[name])
