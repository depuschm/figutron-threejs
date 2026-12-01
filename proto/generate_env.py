"""Generate low-poly cave environment assets for Figutron as compact binary GLBs."""
import os
import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial
from trimesh.transformations import rotation_matrix

OUT = os.path.dirname(os.path.abspath(__file__))
STONE = (0.16, 0.22, 0.29)
STONE_LIGHT = (0.24, 0.32, 0.40)
STONE_DARK = (0.10, 0.15, 0.21)
TEAL = (0.33, 0.87, 0.82)
BONE = (0.66, 0.68, 0.61)


def mat(rgb, emissive=(0, 0, 0), rough=0.7, metal=0.05):
    return PBRMaterial(baseColorFactor=[*rgb, 1.0], emissiveFactor=list(emissive),
                       roughnessFactor=rough, metallicFactor=metal)


M_STONE = mat(STONE)
M_STONE_LIGHT = mat(STONE_LIGHT)
M_STONE_DARK = mat(STONE_DARK)
M_TEAL_STONE = mat((0.12, 0.36, 0.37), (0.02, 0.12, 0.11), 0.45, 0.12)
M_CRYSTAL = mat((0.20, 0.82, 0.77), (0.19, 0.85, 0.78), 0.27, 0.16)
M_CRYSTAL_PALE = mat((0.46, 0.96, 0.90), (0.28, 0.95, 0.87), 0.24, 0.12)
M_BONE = mat(BONE, rough=0.82)
M_METAL = mat((0.20, 0.31, 0.36), (0.01, 0.04, 0.04), 0.38, 0.52)
M_FLAME = mat((1.0, 0.36, 0.10), (1.0, 0.25, 0.035), 0.24)
M_FLAME_CORE = mat((0.48, 0.94, 0.79), (0.28, 0.95, 0.68), 0.22)


def paint(mesh, material):
    mesh.visual = trimesh.visual.TextureVisuals(material=material)
    return mesh


def add(scene, mesh, material, name):
    scene.add_geometry(paint(mesh, material), geom_name=name)


def drop_floor_caps(mesh, eps=1e-4):
    """Remove faces lying exactly on y=0 that face UP (flipped bottom caps). They are coplanar with the
    game floor and z-fight with it. Underside faces (facing down) are also never visible, so drop those too."""
    v = mesh.vertices
    keep = []
    for i, fc in enumerate(mesh.faces):
        on_floor = np.all(np.abs(v[fc][:, 1]) < eps)
        if not on_floor:
            keep.append(i)
    if len(keep) != len(mesh.faces):
        mesh = mesh.copy()
        mesh.update_faces(np.array(keep))
        mesh.remove_unreferenced_vertices()
    return mesh


def centered_scene(parts):
    scene = trimesh.Scene()
    for i, (mesh, material, name) in enumerate(parts):
        add(scene, mesh, material, f'{name}-{i}')
    bounds = scene.bounds
    shift = np.array([-(bounds[0, 0] + bounds[1, 0]) / 2,
                      -bounds[0, 1],
                      -(bounds[0, 2] + bounds[1, 2]) / 2])
    for mesh in scene.geometry.values():
        mesh.apply_translation(shift)
    # Drop flat faces sitting exactly on the floor plane (invisible from above, but they z-fight the floor).
    for name, mesh in list(scene.geometry.items()):
        trimmed = drop_floor_caps(mesh)
        if trimmed is not mesh:
            scene.geometry[name] = trimmed
    return scene


def box(extents, center):
    mesh = trimesh.creation.box(extents=extents)
    mesh.apply_translation(center)
    return mesh


def cylinder_y(radius, height, center, sections=8):
    mesh = trimesh.creation.cylinder(radius=radius, height=height, sections=sections)
    mesh.apply_transform(rotation_matrix(np.pi / 2, [1, 0, 0]))
    mesh.apply_translation(center)
    return mesh


def ico_at(center, radius, scale, subdivisions=1):
    mesh = trimesh.creation.icosphere(subdivisions=subdivisions, radius=radius)
    mesh.apply_scale(scale)
    mesh.apply_translation(center)
    return mesh


def ring_mesh(rings, sections=7, phase=0.0, jitter=None, name='ring-mesh'):
    """Create a closed, faceted mesh from (y, radius, x_offset, z_offset) rings."""
    verts = []
    for ring_i, (y, radius, ox, oz) in enumerate(rings):
        for j in range(sections):
            a = 2 * np.pi * j / sections + phase
            perturb = 1.0 if jitter is None else jitter[ring_i, j]
            verts.append([ox + np.cos(a) * radius * perturb, y,
                          oz + np.sin(a) * radius * perturb])
    faces = []
    for ri in range(len(rings) - 1):
        for j in range(sections):
            a = ri * sections + j
            b = ri * sections + (j + 1) % sections
            c = (ri + 1) * sections + (j + 1) % sections
            d = (ri + 1) * sections + j
            if (ri + j) % 2:
                faces.extend([[a, b, d], [b, c, d]])
            else:
                faces.extend([[a, b, c], [a, c, d]])
    for j in range(1, sections - 1):
        faces.append([0, j + 1, j])
    top_start = (len(rings) - 1) * sections
    for j in range(1, sections - 1):
        faces.append([top_start, top_start + j, top_start + j + 1])
    return trimesh.Trimesh(vertices=np.asarray(verts), faces=np.asarray(faces), process=False)


def rock(seed, target_x, target_z, height):
    rng = np.random.default_rng(seed)
    mesh = trimesh.creation.icosphere(subdivisions=2, radius=1.0)
    radii = rng.uniform(0.86, 1.14, len(mesh.vertices))
    mesh.vertices *= radii[:, None]
    # Flatten the boulder and normalize its silhouette to the requested footprint.
    ext = mesh.extents
    mesh.vertices[:, 0] *= target_x / ext[0]
    mesh.vertices[:, 1] *= height / ext[1]
    mesh.vertices[:, 2] *= target_z / ext[2]
    mesh.vertices[:, 1] -= mesh.bounds[0, 1]
    parts = [(mesh, M_STONE, 'boulder')]
    for i in range(4):
        theta = rng.uniform(0, 2 * np.pi)
        radial = rng.uniform(0.18, 0.62)
        nx, nz = radial * np.cos(theta), radial * np.sin(theta)
        y = height * np.sqrt(max(0.08, 1 - nx * nx - nz * nz))
        speck = ico_at([nx * target_x / 2, y - 0.005, nz * target_z / 2],
                       1.0, [0.035, 0.025, 0.035], subdivisions=0)
        parts.append((speck, M_CRYSTAL if i % 2 == 0 else M_TEAL_STONE, 'moss-speck'))
    return centered_scene(parts)


def stalagmite():
    rng = np.random.default_rng(41)
    # A broad, uneven foot tapers through angular rings into an offset stone tip.
    rings = [(0.0, 0.24, 0, 0), (0.16, 0.25, 0.01, 0),
             (0.68, 0.16, -0.015, 0.01), (1.19, 0.085, 0.02, 0.0),
             (1.60, 0.008, 0.055, -0.015)]
    jitter = rng.uniform(0.88, 1.12, (len(rings), 7))
    body = ring_mesh(rings, sections=7, phase=0.15, jitter=jitter)
    parts = [(body, M_STONE_LIGHT, 'stalagmite')]
    # Small teal mineral fleck embedded high on the near-facing side.
    fleck = ico_at([0.075, 0.91, 0.13], 1, [0.035, 0.055, 0.025], 0)
    parts.append((fleck, M_TEAL_STONE, 'mineral-fleck'))
    return centered_scene(parts)


def crystal(height, radius, center, phase=0.0, sections=5):
    # The final zero-radius ring creates a sharp, irregular low-poly point.
    rng = np.random.default_rng(int(1000 * height + 100 * radius + 50 * center[0] + 500))
    verts = []
    for y, r, ox, oz in [(0.0, radius * 0.82, 0, 0), (height * 0.68, radius, 0.015, -0.01)]:
        for j in range(sections):
            a = 2 * np.pi * j / sections + phase
            rr = r * rng.uniform(0.88, 1.08)
            verts.append([center[0] + ox + np.cos(a) * rr,
                          center[1] + y,
                          center[2] + oz + np.sin(a) * rr])
    tip_idx = len(verts)
    verts.append([center[0] + rng.uniform(-0.035, 0.035), center[1] + height,
                  center[2] + rng.uniform(-0.03, 0.03)])
    faces = [[0, j + 1, j] for j in range(1, sections - 1)]
    for j in range(sections):
        a, b = j, (j + 1) % sections
        c, d = sections + (j + 1) % sections, sections + j
        faces.extend([[a, b, c], [a, c, d], [d, c, tip_idx]])
    return trimesh.Trimesh(vertices=np.asarray(verts), faces=np.asarray(faces), process=False)


def crystal_cluster():
    parts = []
    # A dark mineral footing and four differently sized cyan shards.
    base = ring_mesh([(0.0, 0.38, 0, 0), (0.13, 0.44, 0, 0),
                      (0.25, 0.36, 0, 0)], 6, phase=0.2)
    parts.append((base, M_STONE_DARK, 'cluster-base'))
    specs = [(-0.12, -0.04, 1.06, 0.18, 0.2),
             (0.13, 0.02, 0.98, 0.16, 0.7),
             (0.00, 0.18, 0.82, 0.14, 0.3),
             (0.24, -0.13, 0.67, 0.12, 0.9)]
    for i, (x, z, h, r, phase) in enumerate(specs):
        parts.append((crystal(h, r, [x, 0.14, z], phase),
                      M_CRYSTAL_PALE if i == 0 else M_CRYSTAL, 'crystal'))
    return centered_scene(parts)


def bone_between(a, b, radius=0.055):
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    vec = b - a
    length = float(np.linalg.norm(vec))
    mesh = trimesh.creation.cylinder(radius=radius, height=length, sections=6)
    mesh.apply_transform(trimesh.geometry.align_vectors([0, 0, 1], vec))
    mesh.apply_translation((a + b) / 2)
    return mesh


def bone_pile():
    parts = []
    # A handful of crossed long bones plus small rounded ends reads clearly overhead.
    bones = [((-0.50, 0.10, -0.30), (0.43, 0.10, 0.31)),
             ((-0.46, 0.10, 0.34), (0.48, 0.10, -0.28)),
             ((-0.40, 0.10, 0.02), (0.42, 0.10, 0.10)),
             ((-0.08, 0.10, -0.49), (0.04, 0.10, 0.46))]
    for i, (a, b) in enumerate(bones):
        parts.append((bone_between(a, b, 0.052 if i < 3 else 0.045), M_BONE, 'bone'))
        for point in (a, b):
            end = ico_at(point, 1, [0.088, 0.065, 0.075], 1)
            parts.append((end, M_BONE, 'bone-joint'))
    return centered_scene(parts)


def pillar_ruin():
    rng = np.random.default_rng(73)
    rings = [(0.0, 0.43, 0, 0), (0.18, 0.43, 0, 0),
             (0.25, 0.34, 0.005, 0), (1.58, 0.32, -0.015, 0.01),
             (1.78, 0.35, 0.0, 0.0), (2.0, 0.25, 0.025, -0.02)]
    jitter = rng.uniform(0.92, 1.08, (len(rings), 8))
    shaft = ring_mesh(rings, sections=8, phase=0.1, jitter=jitter)
    parts = [(shaft, M_STONE, 'broken-shaft')]
    base = cylinder_y(0.44, 0.18, [0, 0.09, 0], 8)
    parts.append((base, M_STONE_LIGHT, 'footing'))
    # A few angular chips around the foot, kept within the intended 0.9 m footprint.
    for i, (x, z, s) in enumerate([(-0.32, 0.27, 0.13), (0.30, -0.27, 0.11), (-0.27, -0.28, 0.10)]):
        chip = box([s * 1.5, s * 0.7, s], [x, s * 0.35, z])
        chip.apply_transform(rotation_matrix((i - 1) * 0.28, [0, 1, 0]))
        parts.append((chip, M_STONE_DARK, 'rubble'))
    return centered_scene(parts)


def brazier():
    parts = []
    base = cylinder_y(0.18, 0.12, [0, 0.06, 0], 7)
    parts.append((base, M_METAL, 'foot'))
    stem = cylinder_y(0.065, 0.59, [0, 0.405, 0], 6)
    parts.append((stem, M_METAL, 'stem'))
    collar = cylinder_y(0.13, 0.10, [0, 0.70, 0], 7)
    parts.append((collar, M_TEAL_STONE, 'collar'))
    bowl = cylinder_y(0.23, 0.12, [0, 0.79, 0], 7)
    parts.append((bowl, M_METAL, 'brazier-bowl'))
    rim = cylinder_y(0.25, 0.055, [0, 0.86, 0], 7)
    parts.append((rim, M_STONE_LIGHT, 'rim'))
    flame = ico_at([0, 0.98, 0], 1, [0.14, 0.22, 0.14], 1)
    parts.append((flame, M_FLAME, 'flame'))
    core = ico_at([0.01, 0.99, 0.015], 1, [0.075, 0.18, 0.075], 1)
    parts.append((core, M_FLAME_CORE, 'flame-core'))
    tip = crystal(0.25, 0.11, [0, 0.94, 0], 0.2, 5)
    parts.append((tip, M_FLAME, 'flame-tip'))
    return centered_scene(parts)


def door_arch():
    parts = []
    # The frame is an open ring: paired jambs, segmented semicircular lintel, no doorway fill.
    jamb_h = 1.34
    jamb_w = 0.34
    jamb_x = 1.03
    for side in (-1, 1):
        jamb = box([jamb_w, jamb_h, 0.40], [side * jamb_x, jamb_h / 2, 0])
        parts.append((jamb, M_STONE, 'jamb'))
        foot = box([0.41, 0.22, 0.46], [side * jamb_x, 0.11, 0])
        parts.append((foot, M_STONE_LIGHT, 'jamb-foot'))
    center_y, radius, inner_r = 1.20, 1.02, 0.82
    segment_count = 9
    for i in range(segment_count):
        theta = np.pi * (i + 0.5) / segment_count
        x, y = radius * np.cos(theta), center_y + radius * np.sin(theta)
        tangential = np.pi * radius / segment_count * 1.10
        block = box([tangential, radius - inner_r, 0.40], [x, y, 0])
        block.apply_transform(rotation_matrix(theta + np.pi / 2, [0, 0, 1], point=[x, y, 0]))
        parts.append((block, M_STONE_LIGHT if i in (0, 4, 8) else M_STONE, 'arch-stone'))
    # Small glowing mineral inlays decorate the two lower jambs without changing the silhouette.
    for side in (-1, 1):
        inlay = box([0.07, 0.22, 0.025], [side * 0.88, 0.56, 0.212])
        parts.append((inlay, M_TEAL_STONE, 'teal-inlay'))
    return centered_scene(parts)


BUILDERS = {
    'rock-a.glb': lambda: rock(201, 1.58, 1.54, 0.94),
    'rock-b.glb': lambda: rock(302, 1.68, 1.52, 0.86),
    'rock-c.glb': lambda: rock(403, 1.52, 1.68, 1.04),
    'stalagmite.glb': stalagmite,
    'crystal-cluster.glb': crystal_cluster,
    'bone-pile.glb': bone_pile,
    'pillar-ruin.glb': pillar_ruin,
    'brazier.glb': brazier,
    'door-arch.glb': door_arch,
}


def main():
    expected = {
        'rock-a.glb': (1.58, 0.94, 1.54), 'rock-b.glb': (1.68, 0.86, 1.52),
        'rock-c.glb': (1.52, 1.04, 1.68), 'stalagmite.glb': (0.50, 1.60, 0.50),
        'crystal-cluster.glb': (0.90, 1.20, 0.90), 'bone-pile.glb': (1.20, 0.20, 1.20),
        'pillar-ruin.glb': (0.90, 2.00, 0.90), 'brazier.glb': (0.50, 1.20, 0.50),
        'door-arch.glb': (2.40, 2.40, 0.40),
    }
    rows = []
    for filename, builder in BUILDERS.items():
        path = os.path.join(OUT, filename)
        scene = builder()
        scene.export(path, file_type='glb')
        loaded = trimesh.load(path, force='scene')
        bounds = loaded.bounds
        size = os.path.getsize(path)
        assert bounds is not None, f'{filename}: missing bounds'
        assert bounds[0, 1] >= -0.01, f'{filename}: bottom is below y=0 ({bounds[0, 1]:.4f})'
        assert np.all(np.abs((bounds[0, [0, 2]] + bounds[1, [0, 2]]) / 2) < 0.01), \
            f'{filename}: model is not centered on the x/z origin'
        actual = bounds[1] - bounds[0]
        target = np.asarray(expected[filename])
        assert np.all(np.abs(actual - target) < 0.18), \
            f'{filename}: dimensions {actual} differ from target {target}'
        assert size < 60 * 1024, f'{filename}: {size} bytes exceeds 60 KB'
        rows.append((filename, size, bounds.copy()))

    print(f"{'FILE':<22} {'SIZE':>8} {'BOUNDS (min -> max)':>54}")
    for filename, size, bounds in rows:
        fmt = lambda v: '(' + ', '.join(f'{x:.3f}' for x in v) + ')'
        print(f'{filename:<22} {size:>7} B {fmt(bounds[0])} -> {fmt(bounds[1])}')
    print(f'Verified {len(rows)} binary GLB assets; all origins, target dimensions, bottoms, and file-size limits passed.')


if __name__ == '__main__':
    main()
