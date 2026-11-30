"""Generates cave-mite.glb and mushroom.glb without Blender (trimesh).
Run: python3 generate_creatures.py  (writes into ./assets)"""
import os
import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial
from trimesh.transformations import rotation_matrix as rot, translation_matrix as tr

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets')
os.makedirs(OUT, exist_ok=True)


def mat(rgb, emissive=(0, 0, 0), rough=0.5, metal=0.1):
    return PBRMaterial(baseColorFactor=[*rgb, 1.0], emissiveFactor=list(emissive),
                       roughnessFactor=rough, metallicFactor=metal)


def paint(mesh, material):
    mesh.visual = trimesh.visual.TextureVisuals(material=material)
    return mesh


def cave_mite():
    shell = mat((0.55, 0.42, 0.3), rough=0.6)
    dark = mat((0.22, 0.15, 0.1), rough=0.7)
    eye = mat((1.0, 0.85, 0.2), emissive=(0.9, 0.6, 0.1), rough=0.3)
    parts = []
    body = trimesh.creation.icosphere(subdivisions=2, radius=0.4)
    body.apply_scale([1.0, 0.7, 1.15]); body.apply_translation([0, 0.38, 0])
    parts.append(paint(body, shell))
    head = trimesh.creation.icosphere(subdivisions=2, radius=0.2)
    head.apply_translation([0, 0.34, 0.46]); parts.append(paint(head, dark))
    for sx in (-1, 1):
        e = trimesh.creation.icosphere(subdivisions=1, radius=0.06)
        e.apply_translation([sx * 0.1, 0.42, 0.62]); parts.append(paint(e, eye))
        for i, z in enumerate((-0.25, 0.0, 0.25)):
            leg = trimesh.creation.cylinder(radius=0.035, height=0.5, sections=6)
            leg.apply_transform(rot(sx * 0.9, [0, 0, 1]))
            leg.apply_translation([sx * 0.5, 0.18, z]); parts.append(paint(leg, dark))
    return trimesh.util.concatenate(parts) if False else trimesh.Scene(parts)


def mushroom():
    stem = mat((0.8, 0.88, 0.75), rough=0.8)
    cap = mat((0.1, 0.8, 0.7), emissive=(0.05, 0.6, 0.5), rough=0.4)
    spot = mat((0.75, 1.0, 0.95), emissive=(0.3, 0.9, 0.8), rough=0.3)
    parts = []
    for (x, z, h, r) in [(0, 0, 0.55, 0.28), (0.3, 0.12, 0.35, 0.18), (-0.25, -0.15, 0.28, 0.15)]:
        s = trimesh.creation.cylinder(radius=r * 0.3, height=h, sections=8)
        s.apply_translation([x, h / 2, z]); parts.append(paint(s, stem))
        c = trimesh.creation.icosphere(subdivisions=2, radius=r)
        c.apply_scale([1, 0.6, 1]); c.apply_translation([x, h, z]); parts.append(paint(c, cap))
        d = trimesh.creation.icosphere(subdivisions=1, radius=r * 0.18)
        d.apply_translation([x + r * 0.3, h + r * 0.5, z]); parts.append(paint(d, spot))
    return trimesh.Scene(parts)


cave_mite().export(os.path.join(OUT, 'cave-mite.glb'))
mushroom().export(os.path.join(OUT, 'mushroom.glb'))
print('ok')
