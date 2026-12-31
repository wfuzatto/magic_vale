"""Prepare reference textures from user-provided images. Requires Pillow and OpenCV."""
from pathlib import Path
import json
import cv2
import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[1]
images = root / "assets" / "images"
data = json.loads((root / "assets/data/park.json").read_text(encoding="utf-8"))
source = Image.open(images / "referencia-implantacao.png").convert("RGB")
if source.size != (1090, 559):
    raise ValueError("A referência deve ter 1090 × 559 pixels")
crop = source.crop((0, 0, 820, 520))
crop.save(images / "implantacao-mapa.png", optimize=True)
rgb = np.array(crop)
mask = np.zeros(rgb.shape[:2], dtype=np.uint8)
for item in data["structures"]:
    cv2.fillPoly(mask, [np.array(item["polygon"], dtype=np.int32)], 255)
for ride in data["rides"]:
    cv2.circle(mask, tuple(ride["center"]), ride["radius"], 255, -1)
mask = cv2.dilate(mask, np.ones((3, 3), np.uint8))
ground = cv2.inpaint(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), mask, 5, cv2.INPAINT_TELEA)
# Add fine surface detail for the ground-level preview. The plan remains unchanged.
factor = 3
ground = cv2.resize(ground, None, fx=factor, fy=factor, interpolation=cv2.INTER_CUBIC)
hh, ww = ground.shape[:2]
path_mask = np.zeros((hh, ww), np.uint8)
for path in data["paths"]:
    pts = np.round(np.array(path["points"]) * factor).astype(np.int32)
    cv2.polylines(path_mask, [pts], False, 255, 7 * factor, cv2.LINE_AA)
yy, xx = np.indices((hh, ww))
tile_x = (xx + ((yy // 8) % 2) * 10) % 20
tile_y = yy % 8
seams = ((tile_x < 1) | (tile_y < 1)).astype(np.float32)
rng = np.random.default_rng(42)
grain = rng.normal(0, 2.2, (hh, ww)).astype(np.float32)
detail = grain - seams * 13 * (path_mask / 255.0)
ground = np.clip(ground.astype(np.float32) + detail[:, :, None], 0, 255).astype(np.uint8)
cv2.imwrite(str(images / "piso-preview.jpg"), ground, [cv2.IMWRITE_JPEG_QUALITY, 92])

# Identify green canopy candidates only inside the visible park footprint.
outline = np.array([[20,120],[48,70],[140,30],[275,12],[330,48],[370,60],
    [405,95],[450,145],[500,175],[540,208],[600,250],[650,255],[675,197],
    [723,146],[742,158],[724,218],[693,274],[667,361],[649,430],[620,423],
    [585,430],[540,400],[480,336],[438,301],[390,300],[344,306],[295,332],
    [245,382],[215,431],[193,447],[163,419],[119,338],[77,241],[48,177]], np.int32)
green = (rgb[:,:,1].astype(float) > rgb[:,:,0]*1.04) & (rgb[:,:,1].astype(float) > rgb[:,:,2]*1.08)
occupied = mask.copy()
for path in data["paths"]:
    cv2.polylines(occupied, [np.array(path["points"], np.int32)], False, 255, 9)
random = np.random.default_rng(17)
trees = []
for v in range(18, 445, 9):
    for u in range(24, 740, 9):
        x, y = u + int(random.integers(-2, 3)), v + int(random.integers(-2, 3))
        if cv2.pointPolygonTest(outline, (x,y), True) < 5 or occupied[y,x]:
            continue
        if green[y-2:y+3,x-2:x+3].mean() > 0.65:
            trees.append([x,y,round(float(random.uniform(2.5,4.0)),2)])
(root / "assets/data/trees.json").write_text(json.dumps(trees), encoding="utf-8")
