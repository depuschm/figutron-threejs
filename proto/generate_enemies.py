"""Generate the Figutron glowbat and brute as compact, grounded glTF binary assets.

Run: python generate_enemies.py
The bat's geometry hovers at y≈0.9; its scene origin remains on the ground.
"""
from pathlib import Path

import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial

OUT = Path(__file__).resolve().parent


def material(rgb, emissive=(0, 0, 0), roughness=0.65, metallic=0.08):
    return PBRMaterial(
        baseColorFactor=[*rgb, 1.0], emissiveFactor=list(emissive),
        roughnessFactor=roughness, metallicFactor=metallic,
    )


BAT_FUR = material((0.12, 0.17, 0.23))
BAT_DARK = material((0.065, 0.085, 0.15))
BAT_WING = material((0.20, 0.27, 0.34))
BAT_EYE = material((0.72, 1, 0.98), (0.48, 0.95, 0.95), 0.25)
BAT_VEIN = material((0.18, 0.71, 0.75), (0.10, 0.42, 0.49), 0.4)
BRUTE_DARK = material((0.095, 0.085, 0.075), metallic=0.2)
BRUTE_ROCK = material((0.32, 0.30, 0.28), metallic=0.14)
BRUTE_RIDGE = material((0.43, 0.39, 0.33), metallic=0.13)
BRUTE_CRACK = material((1, 0.44, 0.11), (1, 0.28, 0.025), 0.25)


class Model:
    def __init__(self):
        self.scene = trimesh.Scene()
        self.serial = 0

    def add(self, mesh, mat, label):
        mesh.visual = trimesh.visual.TextureVisuals(material=mat)
        name = f'{label}-{self.serial:02d}'
        self.serial += 1
        self.scene.add_geometry(mesh, geom_name=name, node_name=name)

    def sphere(self, position, scale, radius, mat, label, subdivisions=1):
        mesh = trimesh.creation.icosphere(subdivisions=subdivisions, radius=radius)
        mesh.apply_scale(scale)
        mesh.apply_translation(position)
        self.add(mesh, mat, label)

    def link(self, a, b, radius, mat, label):
        a, b = np.asarray(a), np.asarray(b)
        vector = b - a
        mesh = trimesh.creation.cylinder(radius=radius, height=np.linalg.norm(vector), sections=6)
        mesh.apply_transform(trimesh.geometry.align_vectors([0, 0, 1], vector))
        mesh.apply_translation((a + b) / 2)
        self.add(mesh, mat, label)

    def export(self, name, size_limit):
        path = OUT / name
        self.scene.export(path, file_type='glb')
        loaded = trimesh.load(path, force='scene')
        bounds = loaded.bounds
        size = path.stat().st_size
        assert size < size_limit, f'{name}: {size} bytes exceeds {size_limit}'
        assert bounds is not None and bounds[0, 1] >= -0.001, f'{name}: below ground {bounds}'
        print(f'{name}: {size:,} bytes, bounds {bounds.tolist()}')


def wing(model, side):
    # Flat serrated membrane: readable as a bat silhouette from above.
    outline = [(.075, .9, .04), (.16, .91, .16), (.24, .91, .105),
               (.31, .9, .10), (.265, .9, -.005), (.355, .9, -.095),
               (.22, .9, -.095), (.17, .9, -.15), (.075, .9, -.075)]
    top = np.array([[side * x, y + .012, z] for x, y, z in outline])
    bottom = np.array([[x, y - .024, z] for x, y, z in top])
    n = len(outline)
    faces = []
    for i in range(1, n - 1):
        faces.extend([(0, i, i + 1), (n, n + i + 1, n + i)])
    for i in range(n):
        j = (i + 1) % n
        faces.extend([(i, j, n + j), (i, n + j, n + i)])
    model.add(trimesh.Trimesh(vertices=np.vstack((top, bottom)), faces=faces, process=False), BAT_WING, 'membrane')
    for x, z in ((.24, .105), (.31, .10), (.355, -.095)):
        model.link((side * .095, .927, .01), (side * x, .927, z), .007, BAT_VEIN, 'glow-vein')


def glowbat():
    model = Model()
    for side in (-1, 1):
        wing(model, side)
        model.sphere((side * .052, 1.015, -.01), (.6, 1, .65), .09, BAT_DARK, 'ear')
        model.sphere((side * .047, .955, .105), (1, .6, .65), .026, BAT_EYE, 'cyan-eye')
    model.sphere((0, .884, -.015), (.75, .5, 1.0), .13, BAT_FUR, 'body', 2)
    model.sphere((0, .913, .075), (1, .85, .85), .075, BAT_DARK, 'face')
    model.export('glowbat.glb', 60_000)


def brute():
    model = Model()
    # Orange ventral glow is visible in the open joints between separate stone plates.
    model.sphere((0, .37, 0), (1.15, .82, 1.23), .45, BRUTE_CRACK, 'ember-belly', 2)
    model.sphere((0, .48, -.16), (1.28, .85, 1.12), .42, BRUTE_DARK, 'chassis', 2)
    for z, width, length in ((-.37, .43, .20), (-.10, .54, .23), (.18, .49, .21)):
        model.sphere((0, .765, z), (width / .3, .46, length / .3), .3,
                     BRUTE_ROCK, 'separate-carapace-plate', 1)
        model.sphere((0, .9, z), (.25, .13, .42), .19, BRUTE_RIDGE, 'dorsal-ridge')
    model.sphere((0, .48, .40), (1.2, .82, .85), .26, BRUTE_ROCK, 'armored-head', 2)
    for side in (-1, 1):
        model.sphere((side * .19, .54, .595), (1, .72, .65), .038, BRUTE_CRACK, 'eye')
        for z in (-.35, -.02, .31):
            model.link((side * .34, .39, z), (side * .52, .26, z + .04), .078, BRUTE_DARK, 'leg')
            model.link((side * .52, .26, z + .04), (side * .65, .09, z + .14), .066, BRUTE_ROCK, 'stone-foot')
            model.sphere((side * .65, .055, z + .14), (1, .42, 1), .13, BRUTE_RIDGE, 'grounded-toe')
        for z in (-.24, .025, .29):
            model.link((side * .405, .52, z), (side * .49, .49, z + .06), .012, BRUTE_CRACK, 'glow-crack')
    model.export('brute.glb', 80_000)


if __name__ == '__main__':
    glowbat()
    brute()
