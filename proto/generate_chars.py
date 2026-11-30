"""Generate compact Three.js-ready fungal boss and cave mite GLBs."""
from pathlib import Path

import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial

OUT = Path(__file__).resolve().parent
RNG = np.random.default_rng(2601)


def mat(rgb, emissive=(0, 0, 0), rough=0.55, metal=0.05):
    return PBRMaterial(
        baseColorFactor=[*rgb, 1.0],
        emissiveFactor=list(emissive),
        roughnessFactor=rough,
        metallicFactor=metal,
    )


QUEEN_SHELL = mat((0.29, 0.16, 0.48), rough=0.48, metal=0.12)
QUEEN_LIGHT = mat((0.53, 0.36, 0.69), rough=0.52)
QUEEN_DARK = mat((0.105, 0.065, 0.16), rough=0.6, metal=0.12)
QUEEN_EYE = mat((0.79, 0.66, 1.0), emissive=(0.79, 0.66, 1.0), rough=0.23)
TEAL = mat((0.25, 0.88, 0.82), emissive=(0.25, 0.88, 0.82), rough=0.26)
MAGENTA = mat((1.0, 0.37, 0.79), emissive=(1.0, 0.37, 0.79), rough=0.25)
MITESHELL = mat((0.34, 0.20, 0.115), rough=0.58, metal=0.1)
MITELIGHT = mat((0.56, 0.36, 0.19), rough=0.52, metal=0.08)
MITEDARK = mat((0.13, 0.075, 0.04), rough=0.6, metal=0.12)
MITEYE = mat((1.0, 0.78, 0.12), emissive=(1.0, 0.62, 0.035), rough=0.22)


class Model:
    def __init__(self):
        self.scene = trimesh.Scene()
        self.index = 0

    def add(self, mesh, material, label):
        mesh.visual = trimesh.visual.TextureVisuals(material=material)
        name = f"{label}-{self.index:03d}"
        self.index += 1
        self.scene.add_geometry(mesh, geom_name=name, node_name=name)

    def sphere(self, center, scale, radius, material, label, subdivisions=2):
        mesh = trimesh.creation.icosphere(subdivisions=subdivisions, radius=radius)
        mesh.apply_scale(scale)
        mesh.apply_translation(center)
        self.add(mesh, material, label)

    def link(self, start, end, radius, material, label, sections=8):
        start = np.asarray(start, dtype=float)
        end = np.asarray(end, dtype=float)
        direction = end - start
        length = float(np.linalg.norm(direction))
        if length < 1e-5:
            return
        mesh = trimesh.creation.cylinder(radius=radius, height=length, sections=sections)
        mesh.apply_transform(trimesh.geometry.align_vectors([0, 0, 1], direction))
        mesh.apply_translation((start + end) / 2)
        self.add(mesh, material, label)

    def cone(self, base, tip, radius, material, label, sections=7):
        base = np.asarray(base, dtype=float)
        tip = np.asarray(tip, dtype=float)
        direction = tip - base
        length = float(np.linalg.norm(direction))
        if length < 1e-5:
            return
        mesh = trimesh.creation.cone(radius=radius, height=length, sections=sections)
        mesh.apply_transform(trimesh.geometry.align_vectors([0, 0, 1], direction))
        mesh.apply_translation(base)
        self.add(mesh, material, label)

    def joint(self, center, radius, material, label):
        self.sphere(center, [1, 1, 1], radius, material, label, subdivisions=1)

    def save(self, filename):
        path = OUT / filename
        self.scene.export(path, file_type="glb")
        return path


def curved_spike(model, points, radius, material, label):
    for i, (start, end) in enumerate(zip(points, points[1:])):
        model.cone(start, end, radius * (1 - 0.18 * i), material, f"{label}-segment", sections=6)
        if i < len(points) - 2:
            model.joint(end, radius * 0.48, material, f"{label}-joint")


def hollow_queen():
    model = Model()
    # Bulbous lower abdomen, pale ventral plate, and tapered connecting thorax.
    model.sphere((0, 0.46, -0.02), (1.0, 0.83, 1.0), 0.47, QUEEN_SHELL, "abdomen", 3)
    model.sphere((0, 0.43, 0.295), (0.77, 0.58, 0.28), 0.30, QUEEN_LIGHT, "belly", 2)
    model.sphere((0, 0.76, 0.16), (0.66, 0.65, 0.73), 0.29, QUEEN_DARK, "thorax", 2)
    model.sphere((0, 0.99, 0.245), (0.84, 0.77, 0.77), 0.255, QUEEN_SHELL, "head", 2)
    model.sphere((0, 0.94, 0.419), (0.70, 0.60, 0.34), 0.14, QUEEN_DARK, "face-mask", 2)

    # Four luminous eyes, set on the forward-facing mask.
    for x, y, radius in [(-0.15, 1.035, 0.065), (0.15, 1.035, 0.065), (-0.082, 0.925, 0.047), (0.082, 0.925, 0.047)]:
        model.sphere((x, y, 0.501), (1.0, 1.0, 0.65), radius, QUEEN_EYE, "queen-eye", 2)

    # Six organic antler prongs; short cone links give each a curved silhouette.
    for i in range(6):
        x = (i - 2.5) * 0.085
        side = -1 if i < 3 else 1
        start = np.array([x, 1.105, 0.19 + RNG.uniform(-0.015, 0.015)])
        outward = (i - 2.5) * 0.035
        points = [
            start,
            start + np.array([outward, 0.095, -0.005]),
            start + np.array([outward * 1.65, 0.20 + RNG.uniform(-0.015, 0.015), -0.035]),
            start + np.array([outward * 1.8 + side * 0.015, 0.28 + RNG.uniform(-0.02, 0.02), -0.06]),
        ]
        curved_spike(model, points, 0.046 if i in (2, 3) else 0.039, QUEEN_LIGHT, "crown-spike")

    # Mandibles flare around the face, curving down and forward.
    for side in (-1, 1):
        p0 = (side * 0.12, 0.89, 0.48)
        p1 = (side * 0.22, 0.81, 0.56)
        p2 = (side * 0.17, 0.72, 0.61)
        p3 = (side * 0.10, 0.75, 0.65)
        model.link(p0, p1, 0.035, QUEEN_DARK, "mandible-root", 7)
        model.link(p1, p2, 0.029, QUEEN_DARK, "mandible", 7)
        model.cone(p2, p3, 0.028, QUEEN_LIGHT, "mandible-tip", 7)
        model.joint(p1, 0.04, QUEEN_SHELL, "mandible-joint")

    # Six articulated legs with readable knees and low feet.
    for side in (-1, 1):
        for index, z in enumerate((-0.25, 0.0, 0.25)):
            root = np.array([side * 0.23, 0.50, z - 0.02])
            knee = np.array([side * (0.43 + RNG.uniform(-0.015, 0.015)), 0.29 + RNG.uniform(-0.015, 0.015), z + (index - 1) * 0.07])
            foot = np.array([side * (0.59 + RNG.uniform(-0.02, 0.02)), 0.045, z + (index - 1) * 0.17])
            model.joint(root, 0.064, QUEEN_DARK, "leg-hip")
            model.link(root, knee, 0.043, QUEEN_DARK, "leg-upper", 7)
            model.joint(knee, 0.052, QUEEN_LIGHT, "leg-knee")
            model.link(knee, foot, 0.031, QUEEN_DARK, "leg-lower", 7)
            model.joint(foot, 0.036, QUEEN_DARK, "leg-foot")

    # Teal and magenta spore nodules rise along the creature's dorsal ridge.
    for i in range(7):
        z = -0.34 + i * 0.105
        x = (0.055 if i % 2 else -0.055) + RNG.uniform(-0.018, 0.018)
        y = 0.82 + 0.12 * np.sin(i * np.pi / 6)
        material = TEAL if i % 2 == 0 else MAGENTA
        radius = 0.065 if i in (1, 3, 5) else 0.052
        model.link((x, y - 0.06, z - 0.015), (x, y, z), 0.022, QUEEN_DARK, "spore-stalk", 6)
        model.sphere((x, y + 0.025, z), (1.0, 1.12, 1.0), radius, material, "spore-sac", 2)

    return model.save("hollow-queen.glb")


def cave_mite():
    model = Model()
    # Compact armored body with overlapping dorsal plates.
    model.sphere((0, 0.355, -0.015), (1.0, 0.77, 1.0), 0.335, MITESHELL, "mite-body", 2)
    model.sphere((0, 0.365, 0.255), (0.80, 0.68, 0.35), 0.245, MITEDARK, "mite-head", 1)
    for index, (x, z, sx, sz) in enumerate([
        (-0.17, -0.18, 0.58, 0.75), (0.0, -0.20, 0.60, 0.73), (0.17, -0.18, 0.58, 0.75),
        (-0.14, 0.02, 0.55, 0.63), (0.14, 0.02, 0.55, 0.63),
    ]):
        y = 0.47 + (0.018 if index % 2 else 0)
        model.sphere((x, y, z), (sx, 0.32, sz), 0.19, MITELIGHT if index % 2 == 0 else MITESHELL, "carapace-plate", 1)

    # Forward-set, high-contrast eyes.
    for side in (-1, 1):
        model.sphere((side * 0.115, 0.445, 0.443), (1.0, 0.9, 0.7), 0.065, MITEYE, "mite-eye", 1)
        model.sphere((side * 0.115, 0.445, 0.487), (0.58, 0.58, 0.45), 0.027, MITEDARK, "eye-pupil", 1)

    # Three pairs of angular, jointed legs.
    for side in (-1, 1):
        for index, z in enumerate((-0.19, 0.0, 0.19)):
            root = np.array([side * 0.205, 0.32, z])
            knee = np.array([side * (0.36 + RNG.uniform(-0.012, 0.012)), 0.20 + RNG.uniform(-0.012, 0.012), z + (index - 1) * 0.055])
            foot = np.array([side * (0.445 + RNG.uniform(-0.012, 0.012)), 0.028, z + (index - 1) * 0.12])
            model.joint(root, 0.047, MITEDARK, "mite-hip")
            model.link(root, knee, 0.032, MITEDARK, "mite-leg-upper", 5)
            model.joint(knee, 0.038, MITELIGHT, "mite-knee")
            model.link(knee, foot, 0.024, MITEDARK, "mite-leg-lower", 5)
            model.joint(foot, 0.027, MITEDARK, "mite-foot")

    # Oversized split pincers frame the head for a clear top-down silhouette.
    for side in (-1, 1):
        root = (side * 0.135, 0.29, 0.39)
        elbow = (side * 0.235, 0.235, 0.53)
        tip = (side * 0.145, 0.18, 0.625)
        inner = (side * 0.055, 0.16, 0.60)
        model.joint(root, 0.052, MITELIGHT, "pincer-root")
        model.link(root, elbow, 0.043, MITEDARK, "pincer-arm", 5)
        model.link(elbow, tip, 0.052, MITELIGHT, "pincer-claw", 5)
        model.cone(tip, inner, 0.043, MITEDARK, "pincer-hook", 5)

    # A crown of short chitin spikes follows the dorsal ridge.
    for index, z in enumerate((-0.24, -0.08, 0.08, 0.24)):
        x = (-0.035 if index % 2 else 0.035) + RNG.uniform(-0.008, 0.008)
        base = (x, 0.52, z)
        tip = (x * 1.35, 0.65 + RNG.uniform(-0.015, 0.015), z - 0.018)
        model.cone(base, tip, 0.045, MITEDARK, "dorsal-spike", 5)

    return model.save("cave-mite-v2.glb")


def verify(path, size_limit):
    loaded = trimesh.load(path, force="scene")
    bounds = loaded.bounds
    size = path.stat().st_size
    mesh_count = len(loaded.geometry)
    assert bounds is not None and float(bounds[0, 1]) >= -0.01, f"below ground: {bounds}"
    assert size < size_limit, f"{path.name} exceeds {size_limit} bytes ({size})"
    print(f"{path.name}: {size:,} bytes; meshes={mesh_count}; bounds={bounds.tolist()}")


def main():
    queen_path = hollow_queen()
    mite_path = cave_mite()
    verify(queen_path, 150_000)
    verify(mite_path, 60_000)


if __name__ == "__main__":
    main()
