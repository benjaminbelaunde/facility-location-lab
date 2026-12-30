"""Check the nearest routable junction using the same rules as router.js."""
import gzip
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree


def build_index(directory):
    vertices, edges = [], []
    offset = 0
    for path in sorted(directory.glob('*.net.gz')):
        with gzip.open(path) as f:
            words = np.frombuffer(f.read(), dtype='<u4')
        n = int(words[1])
        vertices.append(words[3:3+4*n].reshape(-1, 4))
        links = words[3+4*n:].reshape(-1, 3).copy()
        links[:, :2] += offset
        edges.append(links)
        offset += n
    nodes = np.concatenate(vertices)
    ids = nodes[:, 0].astype('uint64') + (nodes[:, 1].astype('uint64') << 32)
    _, first, index = np.unique(ids, return_index=True, return_inverse=True)
    xy = nodes[first, 2:].view('<i4') / 1e7
    u, v, tag = np.concatenate(edges).T
    fwd, rev = (tag & 3) != 2, (tag & 3) != 1
    a = index[np.r_[u[fwd], v[rev]]]
    b = index[np.r_[v[fwd], u[rev]]]
    graph = csr_matrix((np.ones(len(a), dtype='uint8'), (a,b)), shape=(len(xy),len(xy)))
    _, labels = connected_components(graph, connection='strong')
    usable = (np.bincount(a,minlength=len(xy)) > 0) & (np.bincount(b,minlength=len(xy)) > 0)
    size = np.bincount(labels)[labels[usable]]
    coords = xy[usable]
    tree = cKDTree(coords)

    def connected(point):
        nearby = tree.query_ball_point(point, 0.05)
        if not nearby:
            return False
        scale = [111.32*np.cos(np.radians(point[1])), 111.32]
        km = np.linalg.norm((coords[nearby]-point)*scale,axis=1)
        i = km.argmin()
        return km[i] < 3 and size[nearby[i]] >= 1000
    return connected
