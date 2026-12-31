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
rng = np.random.default_rng(42)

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

# Water is derived from the blue pixels of the supplied plan, within its two
# visible water regions. The outer lake is deliberately outside these regions.
hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
water_roi = np.zeros(rgb.shape[:2], np.uint8)
regions = [
    [[219,77],[263,43],[303,28],[306,57],[272,93],[265,135],[269,178],[249,190],[239,146]],
    [[274,224],[311,202],[354,204],[391,214],[432,233],[439,273],
     [416,287],[372,291],[336,302],[304,316],[278,309],[278,279],[291,252]],
]
for region in regions:
    cv2.fillPoly(water_roi, [np.array(region, np.int32)], 255)
blue = cv2.inRange(hsv, np.array([80,65,65]), np.array([108,255,255]))
water = cv2.bitwise_and(blue, water_roi)
water = cv2.morphologyEx(water, cv2.MORPH_CLOSE, np.ones((3,3), np.uint8))
count, labels, stats, _ = cv2.connectedComponentsWithStats(water)
clean = np.zeros_like(water)
for i in range(1, count):
    if stats[i, cv2.CC_STAT_AREA] >= 12:
        clean[labels == i] = 255
# The existing lake is visible below the park. Retain the connected water
# region containing the reference point, while excluding the shoreline.
lake_region=np.zeros_like(water)
cv2.fillPoly(lake_region,[np.array([[245,438],[300,385],[345,340],[390,315],
    [430,317],[460,341],[500,375],[550,424],[610,482],[640,519],[245,519]],np.int32)],255)
lake_blue=cv2.inRange(hsv,np.array([80,75,65]),np.array([90,145,115]))
lake=cv2.bitwise_and(lake_region,lake_blue)
lake=cv2.morphologyEx(lake,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
_,lake_labels,_,_=cv2.connectedComponentsWithStats(lake)
lake_id=lake_labels[470,400]
if lake_id:
    clean[lake_labels==lake_id]=128
Image.fromarray(clean).save(images / "agua-mask.png", optimize=True)

# Ground-level material colours avoid stretching aerial roofs, labels and
# tree crowns across the floor. The vegetation mask follows visible patches.
green=cv2.inRange(hsv,np.array([22,40,25]),np.array([95,255,255]))
pink=cv2.inRange(hsv,np.array([130,50,40]),np.array([175,255,255]))
vegetation=cv2.max(green,pink)
vegetation[mask>0]=0
vegetation[clean>0]=0
vegetation=cv2.GaussianBlur(vegetation,(5,5),0)
Image.fromarray(vegetation).save(images / "vegetacao-mask.png",optimize=True)
mix=vegetation.astype(np.float32)[:,:,None]/255.0
grass=np.array([104,125,70],np.float32)
soil=np.array([184,157,128],np.float32)
terrain=soil*(1-mix)+grass*mix
noise=cv2.resize(rng.normal(0,1,(16,25)).astype(np.float32),(820,520),interpolation=cv2.INTER_CUBIC)
terrain=np.clip(terrain+noise[:,:,None]*5,0,255).astype(np.uint8)
Image.fromarray(terrain).save(images / "piso-preview.jpg",quality=95)

# The outline follows the visible outer road and access areas in the original
# plan. It is an approximate tracing and remains editable here.
plan = Image.open(images / "planta-original.jpeg").convert("RGBA")
outline_plan = [(155,88),(215,57),(330,37),(470,44),(597,45),(660,57),
    (672,49),(696,40),(724,42),(747,57),(759,84),(752,118),(733,137),
    (756,173),(775,213),(781,275),(799,326),(832,374),(876,421),(921,477),
    (976,519),(1007,537),(1020,526),(1080,474),(1146,437),(1165,452),
    (1130,500),(1080,562),(1030,630),(981,716),(965,775),(960,822),
    (939,853),(889,853),(866,822),(862,786),(843,749),(817,709),
    (791,655),(765,600),(738,567),(701,546),(651,536),(594,537),
    (537,551),(477,579),(415,624),(354,679),(321,720),(298,732),
    (282,719),(256,667),(227,599),(203,523),(185,440),(169,350),
    (153,283),(149,222),(151,166),(165,119),(155,105)]
alpha = Image.new("L", plan.size, 0)
from PIL import ImageDraw
ImageDraw.Draw(alpha).polygon(outline_plan, fill=255)
plan.putalpha(alpha)
plan.save(images / "planta-sobreposicao.png", optimize=True)
(root / "assets/data/plan-outline.json").write_text(json.dumps(outline_plan), encoding="utf-8")
