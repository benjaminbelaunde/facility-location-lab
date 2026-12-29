"""Rebuild only the affected rows and columns of the Bay Area study matrix."""
import csv
import json
from pathlib import Path
import sys

import numpy as np
from scipy.sparse import load_npz
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree


def match(point, rings, tree, core, lonlat):
    # Approximate local metres only for locating a representative graph node.
    # Matrix distances below are directed shortest paths on the original graph.
    scale = np.array([111320 * np.cos(np.radians(point[1])), 111132])
    local = core[tree.query_ball_point(point, 5000 / scale.min())]
    x, y = lonlat[local].T
    inside = np.zeros(len(local), bool)
    for ring in rings:
        a, b = ring[-1]
        for c, d in ring:
            if b != d:
                inside ^= ((b > y) != (d > y)) & (x < a + (c-a)*(y-b)/(d-b))
            a, b = c, d
    distances = np.linalg.norm((lonlat[local] - point) * scale, axis=1)
    # Prefer a road inside the tract. Allow only a short boundary fallback
    # for tracts containing no connected road node.
    candidates = np.flatnonzero(inside & (distances <= 5000))
    if not len(candidates):
        candidates = np.flatnonzero(distances <= 1500)
    if not len(candidates):
        return None
    j = candidates[distances[candidates].argmin()]
    return local[j], round(distances[j]), bool(inside[j])


def repair(folder, zones, matrix):
    with (folder/'three_hub_tract_assignments.csv').open() as f:
        rows = list(csv.DictReader(f))
    if [r['GEOID'] for r in rows] != [t['id'] for t in zones]:
        raise ValueError('Tract order does not match the reference graph')
    graph = load_npz(folder/'road_graph.npz')
    lonlat = np.load(folder/'road_nodes.npz')['lonlat']
    nodes = np.load(folder/'tract_road_distances_connected.npz')['tract_nodes']
    _, labels = connected_components(graph, connection='strong')
    main = np.bincount(labels).argmax()
    core = np.flatnonzero(labels == main)
    tree = cKDTree(lonlat[core])
    changed = []
    for i in np.flatnonzero(labels[nodes] != main):
        t = zones[i]
        if not t['paths']:
            continue
        point = np.array([float(rows[i]['lng']), float(rows[i]['lat'])])
        result = match(point, t['paths'], tree, core, lonlat)
        if result is None:
            continue
        nodes[i], gap, inside = result
        t['roadMatch'] = dict(offsetM=gap, inZone=inside,
                              point=lonlat[nodes[i]].round(6).tolist())
        changed.append(i)
    reverse = graph.T.tocsr()
    for i in changed:
        matrix[i, :] = dijkstra(graph, indices=int(nodes[i]))[nodes] / 1000
        matrix[:, i] = dijkstra(reverse, indices=int(nodes[i]))[nodes] / 1000
        print(zones[i]['id'], zones[i]['roadMatch'], flush=True)
    populated = [i for i, t in enumerate(zones) if t['population'] or t['site']]
    if not np.isfinite(matrix[np.ix_(populated, populated)]).all():
        raise ValueError('Check remaining disconnected populated zones before publishing')


if __name__ == '__main__':
    data = Path('dist/bay.json')
    zones = json.loads(data.read_text())
    matrix = np.fromfile('dist/bay.bin', dtype='<f4').reshape(len(zones), len(zones))
    repair(Path(sys.argv[1]), zones, matrix)
    matrix.tofile('dist/bay.bin')
    data.write_text(json.dumps(zones, separators=(',', ':')))
