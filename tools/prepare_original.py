"""Prepare preview textures from the supplied original plan. Requires OpenCV, NumPy and Pillow."""
from pathlib import Path
import json
import cv2
import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[1]
images = root / "assets/images"
data = json.loads((root / "assets/data/park-original.json").read_text(encoding="utf-8"))
rgb = np.array(Image.open(images / "planta-original.jpeg").convert("RGB"))
h, w = rgb.shape[:2]
assert (w, h) == (1206, 898)
hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
outline = np.array(json.loads((root / "assets/data/plan-outline.json").read_text(encoding="utf-8")), np.int32)
occupied = np.zeros((h, w), np.uint8)
for item in data["structures"]:
    cv2.fillPoly(occupied, [np.array(item["polygon"], np.int32)], 255)
for ride in data["rides"]:
    cv2.circle(occupied, tuple(ride["center"]), ride["radius"] + 3, 255, -1)
for path in data["paths"]:
    cv2.polylines(occupied, [np.array(path["points"], np.int32)], False, 255, 18)
cv2.polylines(occupied, [np.array(data["road"]["points"], np.int32)], True, 255, 22)
for coaster in data["coasters"]:
    cv2.polylines(occupied, [np.array([p[:2] for p in coaster["points"]], np.int32)], True, 255, 15)

water_roi = np.zeros((h, w), np.uint8)
for region in [
    [[472,183],[504,150],[556,122],[602,115],[608,140],[565,171],[533,198],[517,240],[499,279],[492,332],[503,365],[493,393],[479,381],[472,326]],
    [[488,398],[529,387],[564,378],[602,387],[646,396],[692,412],[725,431],[743,473],[724,507],[675,516],[610,510],[557,522],[503,538],[486,516],[496,470]]
]:
    cv2.fillPoly(water_roi, [np.array(region, np.int32)], 255)
blue = cv2.inRange(hsv, np.array([78, 65, 55]), np.array([112, 255, 255]))
water = cv2.bitwise_and(blue, water_roi)
water = cv2.morphologyEx(water, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
count, labels, stats, _ = cv2.connectedComponentsWithStats(water)
clean = np.zeros_like(water)
for i in range(1, count):
    if stats[i, cv2.CC_STAT_AREA] >= 18:
        clean[labels == i] = 255
Image.fromarray(clean).save(images / "agua-original.png", optimize=True)
green = cv2.inRange(hsv, np.array([22, 40, 25]), np.array([95, 255, 255]))
pink = cv2.inRange(hsv, np.array([130, 50, 40]), np.array([175, 255, 255]))
vegetation = cv2.max(green, pink)
vegetation[(occupied > 0) | (clean > 0)] = 0
Image.fromarray(cv2.GaussianBlur(vegetation, (5, 5), 0)).save(images / "vegetacao-original.png", optimize=True)
mix = vegetation.astype(np.float32)[:, :, None] / 255
terrain = np.array([184, 157, 128]) * (1 - mix) + np.array([104, 125, 70]) * mix
rng = np.random.default_rng(42)
noise = cv2.resize(rng.normal(0, 1, (20, 30)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
Image.fromarray(np.clip(terrain + noise[:, :, None] * 5, 0, 255).astype(np.uint8)).save(images / "piso-original.jpg", quality=95)
trees = []
for y in range(35, 850, 12):
    for x in range(155, 1160, 12):
        u, v = x + int(rng.integers(-3, 4)), y + int(rng.integers(-3, 4))
        if cv2.pointPolygonTest(outline, (u, v), True) < 5 or occupied[v, u]:
            continue
        if green[v-2:v+3, u-2:u+3].mean() > 165 and not clean[v, u]:
            trees.append([u, v, round(float(rng.uniform(2.5, 4)), 2)])
(root / "assets/data/trees-original.json").write_text(json.dumps(trees), encoding="utf-8")
