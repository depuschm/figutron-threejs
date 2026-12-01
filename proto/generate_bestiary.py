"""Cryo-Blob (alien slime) and Rusty Peeper (robot drone) from the Figutron bestiary."""
import os
import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial

OUT = os.path.dirname(os.path.abspath(__file__))
rng = np.random.default_rng(11)

def mat(rgb, emissive=(0, 0, 0), rough=0.5, metal=0.1, a=1.0):
    return PBRMaterial(baseColorFactor=[*rgb, a], emissiveFactor=list(emissive), roughnessFactor=rough, metallicFactor=metal)

def paint(m, material):
    m.visual = trimesh.visual.TextureVisuals(material=material)
    return m

def cryo_blob():
    gel = mat((0.45, 0.82, 1.0), emissive=(0.05, 0.25, 0.45), rough=0.15)
    core = mat((0.8, 0.98, 1.0), emissive=(0.5, 0.9, 1.0), rough=0.2)
    frost = mat((0.9, 0.97, 1.0), emissive=(0.2, 0.35, 0.45), rough=0.4)
    parts = []
    body = trimesh.creation.icosphere(subdivisions=3, radius=0.55)
    v = body.vertices.copy()
    v += rng.normal(0, 0.02, v.shape)
    v[:, 1] *= 0.72
    v[:, 1] = np.maximum(v[:, 1], -0.0)  # flat base
    body.vertices = v
    body.apply_translation([0, 0.42, 0])
    parts.append(paint(body, gel))
    nucleus = trimesh.creation.icosphere(subdivisions=2, radius=0.2)
    nucleus.apply_translation([0.05, 0.45, 0.05]); parts.append(paint(nucleus, core))
    for sx in (-1, 1):
        e = trimesh.creation.icosphere(subdivisions=1, radius=0.07)
        e.apply_translation([sx * 0.17, 0.55, 0.46]); parts.append(paint(e, mat((0.05, 0.1, 0.2), rough=0.2)))
    for i in range(7):  # ice spikes
        a = i / 7 * np.pi * 2 + rng.uniform(-0.2, 0.2)
        h = rng.uniform(0.2, 0.38)
        c = trimesh.creation.cone(radius=0.07, height=h, sections=6)
        c.apply_translation([0, h / 2, 0])
        c.apply_transform(trimesh.transformations.rotation_matrix(0.5, [np.cos(a + 1.57), 0, np.sin(a + 1.57)]))
        c.apply_translation([np.cos(a) * 0.38, 0.62, np.sin(a) * 0.38])
        parts.append(paint(c, frost))
    return trimesh.Scene(parts)

def rusty_peeper():
    rust = mat((0.55, 0.32, 0.18), rough=0.8, metal=0.5)
    steel = mat((0.35, 0.38, 0.42), rough=0.5, metal=0.7)
    lens = mat((1.0, 0.35, 0.2), emissive=(1.0, 0.25, 0.1), rough=0.2)
    glow = mat((0.5, 0.9, 1.0), emissive=(0.3, 0.8, 1.0))
    parts = []
    body = trimesh.creation.icosphere(subdivisions=2, radius=0.34)
    body.apply_scale([1, 0.85, 1]); body.apply_translation([0, 0.75, 0]); parts.append(paint(body, rust))
    band = trimesh.creation.cylinder(radius=0.36, height=0.08, sections=14)
    band.apply_translation([0, 0.75, 0]); parts.append(paint(band, steel))
    eye = trimesh.creation.icosphere(subdivisions=2, radius=0.14)
    eye.apply_translation([0, 0.78, 0.3]); parts.append(paint(eye, lens))
    ant = trimesh.creation.cylinder(radius=0.02, height=0.34, sections=6)
    ant.apply_translation([0.12, 1.15, -0.05]); parts.append(paint(ant, steel))
    tip = trimesh.creation.icosphere(subdivisions=1, radius=0.045)
    tip.apply_translation([0.12, 1.34, -0.05]); parts.append(paint(tip, glow))
    for sx in (-1, 1):  # rotor arms + discs
        arm = trimesh.creation.cylinder(radius=0.03, height=0.5, sections=6)
        arm.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [0, 0, 1]))
        arm.apply_translation([sx * 0.45, 0.8, -0.05]); parts.append(paint(arm, steel))
        rotor = trimesh.creation.cylinder(radius=0.3, height=0.025, sections=16)
        rotor.apply_translation([sx * 0.7, 0.86, -0.05]); parts.append(paint(rotor, glow))
    return trimesh.Scene(parts)

cryo_blob().export(os.path.join(OUT, 'cryo-blob.glb'))
rusty_peeper().export(os.path.join(OUT, 'rusty-peeper.glb'))
for n in ('cryo-blob', 'rusty-peeper'):
    s = trimesh.load(os.path.join(OUT, n + '.glb'))
    print(n, os.path.getsize(os.path.join(OUT, n + '.glb')), 'bytes', s.bounds.round(2).tolist())
