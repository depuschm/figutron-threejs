"""Flip inside-out meshes so their faces point outward (back-face culling otherwise hides the front and
shows the inner back walls -> flicker / 'invisible' shards). Only touches meshes that are mostly inward-facing.
Run: python3 fix_winding.py assets/stalagmite.glb ... (rewrites in place)."""
import sys
import numpy as np
import trimesh

def fix(path, threshold=0.5):
    scene = trimesh.load(path, force='scene')
    flipped = []
    for name, g in scene.geometry.items():
        if len(g.faces) < 4:
            continue
        fc = g.vertices[g.faces].mean(axis=1)
        out = np.einsum('ij,ij->i', g.face_normals, fc - g.centroid)
        if (out < 0).mean() > threshold:
            g.invert()
            flipped.append(name)
    if flipped:
        scene.export(path)
    return flipped

if __name__ == '__main__':
    for p in sys.argv[1:]:
        print(p, 'flipped:', fix(p) or 'none')
