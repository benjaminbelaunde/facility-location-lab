"""Package gzip tiles from network/build.cpp for static, same-origin delivery."""
import json
from pathlib import Path
import sys

base = Path("dist/ar")
version = "osm-20261229"
dest = base/version
dest.mkdir(exist_ok=True, parents=True)
tiles = {}
for tile in sorted(Path(sys.argv[1]).glob("*.net.gz")):
    key = tile.name.split('.')[0]
    data = tile.read_bytes()
    path = key + '.bin'
    (dest/path).write_bytes(data)
    tiles[key] = [[path, len(data)]]
assert len(tiles) == 1234
areas = json.loads((base/'2022-v1/catalog.json').read_text())
(base/'network.json').write_text(json.dumps(dict(version=version,covered=sorted(areas),tiles=tiles),separators=(',',':')))
