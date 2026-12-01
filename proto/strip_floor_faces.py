"""Post-process GLBs: delete faces lying exactly on the y=0 floor plane (they z-fight the game floor).
Run: python3 strip_floor_faces.py assets/stalagmite.glb ...   (rewrites in place)"""
import sys
import numpy as np
import trimesh

def strip(path, eps=1e-4):
    scene = trimesh.load(path, force='scene')
    removed = 0
    for name, g in list(scene.geometry.items()):
        v = g.vertices
        keep = np.array([not np.all(np.abs(v[f][:, 1]) < eps) for f in g.faces])
        if keep.all():
            continue
        removed += int((~keep).sum())
        g.update_faces(keep)
        g.remove_unreferenced_vertices()
    scene.export(path)
    return removed

if __name__ == '__main__':
    for p in sys.argv[1:]:
        print(p, 'removed', strip(p), 'floor-plane faces')
