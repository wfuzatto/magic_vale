"""Compare provisional original-plan vectors with their source masks (OpenCV)."""
from pathlib import Path
import json
import cv2
import numpy as np
from pixel_contours import rasterize

root = Path(__file__).resolve().parents[1]
data = root / "assets/data"
images = root / "assets/images"
outline = np.array(json.loads((data / "plan-outline.json").read_text(encoding="utf-8")), np.int32)
features = json.loads((data / "surfaces-original.json").read_text(encoding="utf-8"))
limit = np.zeros((898, 1206), np.uint8)
cv2.fillPoly(limit, [outline], 255)
report = {"source": "Máscaras provisórias, limitadas ao contorno traçado", "width": 1206, "height": 898, "kinds": {}}
for kind, filename, slug in [("água", "agua-original.png", "agua"), ("vegetação", "vegetacao-original.png", "vegetacao")]:
    mask = cv2.imread(str(images / filename), cv2.IMREAD_GRAYSCALE)
    if mask is None or mask.shape != limit.shape:
        raise ValueError(filename)
    source = (mask >= 100) & (limit > 0)
    raster = np.zeros_like(limit)
    for feature in features:
        if feature["kind"] != kind:
            continue
        region = rasterize(feature["rings"], limit.shape)
        raster = cv2.bitwise_or(raster, region)
    vector = raster > 0
    missing, extra = source & ~vector, vector & ~source
    overlay = np.zeros((*limit.shape, 4), np.uint8)
    overlay[missing] = [30, 45, 255, 180]  # OpenCV uses BGRA
    overlay[extra] = [255, 220, 20, 180]
    cv2.imwrite(str(images / f"audit-{slug}.png"), overlay)
    count, _, stats, _ = cv2.connectedComponentsWithStats(missing.astype(np.uint8), connectivity=8)
    components = [{"x": int(x), "y": int(y), "width": int(w), "height": int(h), "pixels": int(n)}
                  for x, y, w, h, n in stats[1:]]
    components.sort(key=lambda v: -v["pixels"])
    n, m, miss, over = map(lambda a: int(np.count_nonzero(a)), (source, vector, missing, extra))
    report["kinds"][slug] = {"sourcePixels": n, "vectorPixels": m, "missingPixels": miss, "extraPixels": over,
                            "coverage": (n-miss)/n if n else None, "missingComponents": components}
    print(kind, "origem", n, "vetor", m, "faltantes", miss, "extras", over)
(data / "surface-audit.json").write_text(json.dumps(report, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
