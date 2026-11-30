"""Build Figutron's low-poly cave shell GLBs with trimesh 5.1.

Run from anywhere: python3 /root/workspace/assets_out/cave_shell/generate_shell.py
"""
from pathlib import Path
import math
import random
import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial

OUT = Path(__file__).resolve().parent
TEAL = (0.329, 0.875, 0.820)
STONE = [(32, 47, 57), (39, 56, 67), (47, 65, 75),
         (54, 73, 83), (61, 78, 87), (36, 53, 62), (43, 61, 70)]


def material(rgb, emissive=(0, 0, 0), rough=0.95, metal=0.02):
    return PBRMaterial(baseColorFactor=[*rgb, 1], emissiveFactor=list(emissive),
                       roughnessFactor=rough, metallicFactor=metal)


VEIN = material((0.11, 0.50, 0.48), (0.08, 0.58, 0.52), rough=0.38)
RUNE = material((0.28, 0.82, 0.76), (0.22, 0.86, 0.74), rough=0.42)
DARK = material((0.008, 0.016, 0.024), rough=1)


class Facets:
    """Flat-shaded triangles with a colour per face and no shared normals."""
    def __init__(self, rng):
        self.rng = rng
        self.vertices = []
        self.colors = []

    def tri(self, a, b, c, palette=STONE, index=None):
        color = palette[self.rng.randrange(len(palette)) if index is None else index]
        for v in (a, b, c):
            self.vertices.append(v)
            self.colors.append([*color, 255])

    def quad(self, a, b, c, d, palette=STONE):
        self.tri(a, b, c, palette)
        self.tri(a, c, d, palette)

    def mesh(self):
        v = np.array(self.vertices, dtype=float)
        mesh = trimesh.Trimesh(vertices=v, faces=np.arange(len(v)).reshape(-1, 3), process=False)
        mesh.visual.vertex_colors = np.array(self.colors, dtype=np.uint8)
        return mesh


def paint(mesh, mat):
    mesh.visual = trimesh.visual.TextureVisuals(material=mat)
    return mesh


def primitive_stone(f, center, radius, seed, height=None, subdivisions=0):
    rng = random.Random(seed)
    mesh = trimesh.creation.icosphere(subdivisions=subdivisions, radius=1)
    verts = mesh.vertices.copy()
    # Keep rock bottom at zero and fracture the crown into chunky planes.
    for i, v in enumerate(verts):
        jitter = rng.uniform(0.88, 1.1)
        verts[i] = [center[0] + v[0] * radius[0] * jitter,
                    max(0, center[1] + v[1] * radius[1] * jitter),
                    center[2] + v[2] * radius[2] * jitter]
    if height is not None:
        verts[:, 1] *= height / max(verts[:, 1].max(), 1e-6)
    for a, b, c in mesh.faces:
        f.tri(verts[a], verts[b], verts[c])


def ribbon(points, width, mat=VEIN):
    """Small jagged strip with a touch of thickness to prevent z-fighting."""
    verts = []
    faces = []
    for i, p in enumerate(points):
        if i == 0:
            tangent = np.array(points[1]) - p
        else:
            tangent = np.array(p) - points[i-1]
        tangent = tangent / np.linalg.norm(tangent)
        # Offset in the x/y plane; points are on the face of a wall.
        normal = np.array([-tangent[1], tangent[0], 0]) * width * (0.65 if i in (0, len(points)-1) else 1)
        verts.extend([np.array(p) + normal, np.array(p) - normal])
        if i:
            j = 2 * i
            faces.extend([[j-2, j-1, j], [j, j-1, j+1]])
    m = trimesh.Trimesh(vertices=verts, faces=faces, process=False)
    return paint(m, mat)


def double_sided_ribbon(points, width, front_depth=None, mat=VEIN):
    front = ribbon(points, width, mat)
    back = front.copy()
    back.vertices[:, 2] *= -1
    if front_depth is not None:
        back.vertices[:, 2] = -abs(front_depth)
    back.faces = back.faces[:, [0, 2, 1]]
    return paint(trimesh.util.concatenate([front, back]), mat)


def export(name, pieces):
    scene = trimesh.Scene()
    for part in pieces:
        scene.add_geometry(part)
    scene.export(OUT / name)


def wall():
    rng = random.Random(1041)
    f = Facets(rng)
    xs = np.linspace(-1, 1, 10)
    # Faceted, genuinely uneven silhouette; front and back receive independent chips.
    heights = [1.41, 1.57, 1.42, 1.52, 1.59, 1.38, 1.52, 1.43, 1.56, 1.40]
    faces = []
    for side in (-1, 1):
        grid = []
        for row, base_y in enumerate((0, 0.31, 0.76, 1.13, 1.5)):
            line = []
            for i, x in enumerate(xs):
                y = 0 if row == 0 else heights[i] if row == 4 else base_y + rng.uniform(-0.09, 0.09)
                z = side * (0.25 + (0.04 if row == 0 else rng.uniform(-0.065, 0.05)))
                line.append((float(x), y, z))
            grid.append(line)
        faces.append(grid)
        for j in range(4):
            for i in range(9):
                a, b = grid[j][i:i+2]
                c, d = grid[j+1][i:i+2]
                if side == -1:
                    f.tri(a, d, b)
                    f.tri(a, c, d)
                else:
                    f.tri(a, b, d)
                    f.tri(a, d, c)
    for i in range(9):
        f.quad(faces[0][-1][i], faces[0][-1][i+1], faces[1][-1][i+1], faces[1][-1][i])
    for i in (0, 9):
        for j in range(4):
            f.quad(faces[0][j][i], faces[1][j][i], faces[1][j+1][i], faces[0][j+1][i])
    veins = [(-0.76, 0.12, 0.322), (-0.61, 0.31, 0.327), (-0.67, 0.47, 0.327),
             (-0.42, 0.69, 0.33), (-0.31, 0.90, 0.32), (-0.10, 1.03, 0.326)]
    # Tiny angular seam hints, not a continuous neon outline.
    return [f.mesh(), double_sided_ribbon(veins, 0.018)]


def corner():
    f = Facets(random.Random(50))
    primitive_stone(f, (0, 0.53, 0), (0.55, 0.69, 0.55), 51, height=1.9, subdivisions=1)
    primitive_stone(f, (-0.24, 0.22, 0.28), (0.24, 0.25, 0.23), 53)
    return [f.mesh()]


def post():
    f = Facets(random.Random(73))
    # Base pedestal, tall pillar and pointed crown (width 0.5).
    primitive_stone(f, (0, 0.19, 0), (0.25, 0.22, 0.27), 80)
    rng = random.Random(14)
    layers = [(0, .18, .21), (.34, .19, .2), (1.04, .16, .15), (1.85, .19, .18), (2.2, .07, .11)]
    loops = []
    for y, rx, rz in layers:
        loops.append([(sx * rx, y + (0 if y in (0, 2.2) else rng.uniform(-.04, .04)), sz * rz)
                      for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    for a, b in zip(loops, loops[1:]):
        for i in range(4):
            f.quad(a[i], a[(i+1) % 4], b[(i+1) % 4], b[i])
    for i in range(1, 3):
        f.tri(loops[-1][0], loops[-1][i], loops[-1][i+1])
    stripe = ribbon([(-.025, .27, .214), (.025, .48, .206), (-.05, .72, .196),
                     (.04, .98, .181), (-.04, 1.24, .171), (.04, 1.47, .186),
                     (-.025, 1.74, .204), (.025, 1.98, .17)], .026, RUNE)
    back = stripe.copy()
    back.vertices[:, 2] *= -1
    back.faces = back.faces[:, [0, 2, 1]]
    return [f.mesh(), paint(trimesh.util.concatenate([stripe, back]), RUNE)]


def stalactite(seed):
    rng = random.Random(seed)
    f = Facets(rng)
    for x, z, height, width in ((-.3, -.04, 1.6, .33), (.28, .11, 1.07, .22), (.55, -.12, .57, .14)):
        # Closed irregular rings taper into a sharp, offset tip; origin is ceiling attachment.
        rings = []
        for factor, y in ((1, 0), (.88, -.14), (.64, -.43), (.33, -.78), (.075, -1)):
            rings.append([(x + math.cos(a * math.pi/3) * width * factor + rng.uniform(-.025, .025),
                           y * height if y != -1 else -height,
                           z + math.sin(a * math.pi/3) * width * factor + rng.uniform(-.018, .018))
                          for a in range(6)])
        for upper, lower in zip(rings, rings[1:]):
            for i in range(6):
                f.quad(upper[i], upper[(i+1) % 6], lower[(i+1) % 6], lower[i])
        for i in range(1, 5):
            f.tri(rings[0][0], rings[0][i], rings[0][i+1])
    vein = ribbon([(-.28, -.09, .31), (-.25, -.22, .26), (-.29, -.36, .24),
                   (-.27, -.52, .20)], .014)
    return [f.mesh(), vein]


def rim():
    f = Facets(random.Random(110))
    for i, (center, radius, h) in enumerate([
        ((-.75, .82, 0), (.78, 1, .72), 2.5),
        ((.55, .5, -.21), (.92, .7, .7), 1.65),
        ((.91, .29, .42), (.56, .37, .48), .92),
        ((-.20, .23, .52), (.58, .35, .53), .80),
    ]):
        primitive_stone(f, center, radius, 200+i, height=h, subdivisions=1)
    return [f.mesh()]


def tile(seed):
    rng = random.Random(seed)
    f = Facets(rng)
    lines = []
    for j in range(5):
        line = []
        for i in range(5):
            x = -1 + i * .5
            z = -1 + j * .5
            y = .05 if i in (0, 4) or j in (0, 4) else rng.uniform(.043, .054)
            line.append((x, y, z))
        lines.append(line)
    for j in range(4):
        for i in range(4):
            f.quad(lines[j][i], lines[j+1][i], lines[j+1][i+1], lines[j][i+1])
    for a, b, c, d in [((-1,0,-1),(1,0,-1),(1,.05,-1),(-1,.05,-1)),
                        ((1,0,1),(-1,0,1),(-1,.05,1),(1,.05,1)),
                        ((-1,0,1),(-1,0,-1),(-1,.05,-1),(-1,.05,1)),
                        ((1,0,-1),(1,0,1),(1,.05,1),(1,.05,-1))]:
        f.quad(a,b,c,d)
    # Chip-like pebbles are merged into the same base mesh.
    for n in range(5):
        x, z = rng.uniform(-.79, .79), rng.uniform(-.79, .79)
        radius = rng.uniform(.035, .085)
        primitive_stone(f, (x, .052, z), (radius, .025, radius*.76), seed*100+n, height=.088)
    pts = [(-.69, .059, -.55), (-.42, .060, -.36), (-.48, .061, -.12),
           (-.19, .061, .05), (.11, .061, .03), (.28, .061, .26), (.57, .061, .37)]
    # Rotate the crack per variant, preserving floor coordinates.
    angle = (seed % 3) * 2 * math.pi / 3
    transformed = [(x*math.cos(angle)-z*math.sin(angle), y, x*math.sin(angle)+z*math.cos(angle))
                   for x, y, z in pts]
    # Ribbon assumes x/y face: for floor, construct narrow strips along x/z.
    vs, fs = [], []
    for i, (x,y,z) in enumerate(transformed):
        v = np.array(transformed[min(i+1,6)]) - np.array(transformed[max(i-1,0)])
        nx, nz = -v[2], v[0]
        length = math.hypot(nx, nz)
        nx, nz = nx / length * .014, nz / length * .014
        vs.extend([(x+nx, y, z+nz), (x-nx, y, z-nz)])
        if i:
            a = i*2
            fs.extend([[a-2, a, a-1], [a, a+1, a-1]])
    vein = paint(trimesh.Trimesh(vertices=vs, faces=fs, process=False),
                 material((.095, .31, .30), (.025, .17, .15), rough=.9))
    return [f.mesh(), vein]


def hole():
    f = Facets(random.Random(303))
    rng = random.Random(303)
    n = 13
    outer = []
    inner = []
    for i in range(n):
        a = i*math.tau/n
        r = rng.uniform(.73, .8)
        outer.append((math.cos(a)*r, .015, math.sin(a)*r))
        inner.append((math.cos(a)*r*.63, .085+rng.uniform(-.018,.018), math.sin(a)*r*.63))
    for i in range(n):
        j = (i+1)%n
        f.quad(outer[i], inner[i], inner[j], outer[j])
    disk = paint(trimesh.creation.cylinder(radius=.55, height=.009, sections=13), DARK)
    disk.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2, [1, 0, 0]))
    disk.apply_translation((0, .007, 0))
    return [f.mesh(), disk]


def generate():
    models = {'wall-segment': wall, 'wall-corner': corner, 'wall-door-post': post,
              'stalactite-a': lambda: stalactite(103), 'stalactite-b': lambda: stalactite(117),
              'rim-rocks': rim, 'floor-tile-a': lambda: tile(11),
              'floor-tile-b': lambda: tile(12), 'floor-tile-c': lambda: tile(13),
              'floor-hole': hole}
    for name, builder in models.items():
        export(f'{name}.glb', builder())
        print(name)


if __name__ == '__main__':
    generate()
