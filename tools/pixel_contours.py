"""Trace pixel-cell boundaries without dropping thin or single-pixel regions."""
import cv2
import numpy as np

_DIRS = ((1, 0), (0, 1), (-1, 0), (0, -1))


def signed_area(ring):
    return sum(a[0]*b[1]-b[0]*a[1] for a, b in zip(ring, ring[1:]+ring[:1])) / 2


def trace_mask(mask):
    """Return (component label image, [(label, [outer, holes...]), ...])."""
    mask = np.uint8(mask > 0)
    count, labels, _, _ = cv2.connectedComponentsWithStats(mask, connectivity=4)
    padded = np.pad(mask, 1)
    exposed = [mask & (1-padded[:-2, 1:-1]), mask & (1-padded[1:-1, 2:]),
               mask & (1-padded[2:, 1:-1]), mask & (1-padded[1:-1, :-2])]
    edges = [{} for _ in range(count)]
    corners = ((0, 0), (1, 0), (1, 1), (0, 1))
    for direction, border in enumerate(exposed):
        ys, xs = np.nonzero(border)
        dx, dy = corners[direction]
        for y, x in zip(ys.tolist(), xs.tolist()):
            start = (x+dx, y+dy)
            edges[labels[y, x]].setdefault(start, set()).add(direction)
    result = []
    for label in range(1, count):
        remaining, rings = edges[label], []
        while remaining:
            start = next(iter(remaining))
            p, previous, ring = start, None, []
            while True:
                choices = remaining.get(p)
                if not choices:
                    raise ValueError("Contorno de pixel aberto")
                direction = min(choices) if previous is None else min(choices, key=lambda d: (1, 0, 3, 2).index((d-previous) % 4))
                choices.remove(direction)
                if not choices:
                    del remaining[p]
                ring.append([p[0]-.5, p[1]-.5])
                dx, dy = _DIRS[direction]
                p, previous = (p[0]+dx, p[1]+dy), direction
                if p == start:
                    break
            # Less than half a pixel keeps the raster center classification.
            simplified = cv2.approxPolyDP(np.array(ring, np.float32), .35, True).reshape(-1, 2).tolist()
            if len(simplified) < 3:
                simplified = ring
            rings.append(simplified)
        outers = [r for r in rings if signed_area(r) > 0]
        holes = [r for r in rings if signed_area(r) < 0]
        groups = [[r] for r in outers]
        for hole in holes:
            a, b = hole[0], hole[1]
            dx, dy = b[0]-a[0], b[1]-a[1]
            length = (dx*dx+dy*dy)**.5
            point = ((a[0]+b[0])/2+dy/length*.1, (a[1]+b[1])/2-dx/length*.1)
            candidates = [i for i, outer in enumerate(outers) if cv2.pointPolygonTest(np.array(outer, np.float32), point, False) >= 0]
            if not candidates:
                raise ValueError("Furo sem contorno externo")
            groups[min(candidates, key=lambda i: abs(signed_area(outers[i])))].append(hole)
        for group in groups:
            result.append((label, group))
    return labels, result


def rasterize(rings, shape):
    """Sample cell-center pixels from half-pixel boundary coordinates."""
    h, w = shape
    raster = np.zeros((h*2+1, w*2+1), np.uint8)
    for i, ring in enumerate(rings):
        points = np.rint(np.array(ring)*2+1).astype(np.int32)
        cv2.fillPoly(raster, [points], 255 if i == 0 else 0)
    return raster[1:2*h:2, 1:2*w:2]
