#!/usr/bin/env python3
"""Pack high-volume display datasets; preserve the original JSON schema on decode."""
import argparse, base64, gzip, json
from pathlib import Path
def run(root):
    paths=[*root.glob('scotus-justice-history/*.json'),root/'scotus-justice-case-catalog.json',root/'scotus-justice-official-opinions.json']
    for path in sorted(paths):
        data=json.loads(path.read_bytes())
        if data.get('format')=='gzip-base64': continue
        original=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode('utf-8')
        bzip=gzip.compress(original,compresslevel=9,mtime=0)
        assert json.loads(gzip.decompress(bzip))==data
        path.write_text(json.dumps({'format':'gzip-base64','payload':base64.b64encode(bzip).decode('ascii')},separators=(',',':'))+'\n')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('data', type=Path)
    run(p.parse_args().data)
