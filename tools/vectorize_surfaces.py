"""Trace visible mask regions as provisional polygons. Requires OpenCV and NumPy."""
from pathlib import Path
import json
import cv2
import numpy as np

root = Path(__file__).resolve().parents[1]
images = root / "assets/images"
original = json.loads((root / "assets/data/plan-outline.json").read_text(encoding="utf-8"))
reference = [[20,120],[48,70],[140,30],[275,12],[330,48],[370,60],[405,95],
    [450,145],[500,175],[540,208],[600,250],[650,255],[675,197],[723,146],
    [742,158],[724,218],[693,274],[667,361],[649,430],[620,423],[585,430],
    [540,400],[480,336],[438,301],[390,300],[344,306],[295,332],[245,382],
    [215,431],[193,447],[163,419],[119,338],[77,241],[48,177]]
for suffix, outline, water, vegetation in [
    ("", reference, "agua-mask.png", "vegetacao-mask.png"),
    ("-original", original, "agua-original.png", "vegetacao-original.png")
]:
    output = []
    for kind, prefix, filename in [("água","AGU",water),("vegetação","VEG",vegetation)]:
        mask = cv2.imread(str(images / filename), cv2.IMREAD_GRAYSCALE)
        if mask is None:
            raise ValueError(filename)
        limit = np.zeros_like(mask)
        cv2.fillPoly(limit, [np.array(outline, np.int32)], 255)
        mask = cv2.bitwise_and(mask, limit)
        mask = np.where(mask >= 100, 255, 0).astype("uint8")
        contours, hierarchy = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
        if hierarchy is None:
            continue
        def ring(i):
            return cv2.approxPolyDP(contours[i], 0.65, True).reshape(-1,2).tolist()
        indices = sorted((i for i in range(len(contours)) if hierarchy[0,i,3] < 0
            and cv2.contourArea(contours[i]) >= 20),
            key=lambda i: (cv2.boundingRect(contours[i])[1], cv2.boundingRect(contours[i])[0]))
        for number, i in enumerate(indices, 1):
            outer = ring(i)
            if len(outer) < 3:
                continue
            holes = []
            child = hierarchy[0,i,2]
            while child >= 0:
                r = ring(child)
                if len(r) >= 3:
                    holes.append(r)
                child = hierarchy[0,child,0]
            output.append({"id":f"{prefix}-{number:03}","name":f"{kind.capitalize()} {number}",
                "kind":kind,"rings":[outer,*holes]})
    (root / f"assets/data/surfaces{suffix}.json").write_text(
        json.dumps(output,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    print(suffix or "implantação",len(output),"regiões provisórias")
