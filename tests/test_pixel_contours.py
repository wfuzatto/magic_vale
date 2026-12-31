import sys
import unittest
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from pixel_contours import trace_mask, rasterize


class PixelContoursTest(unittest.TestCase):
    def test_random_masks_and_holes(self):
        rng = np.random.default_rng(42)
        masks = [(rng.random((20, 30)) > .6).astype(np.uint8) for _ in range(30)]
        hole = np.ones((12, 12), np.uint8)
        hole[2:10, 2:10] = 0
        hole[4:8, 4:8] = 1
        masks.append(hole)
        for mask in masks:
            _, groups = trace_mask(mask)
            result = np.zeros_like(mask)
            for _, rings in groups:
                result = np.maximum(result, rasterize(rings, mask.shape))
            np.testing.assert_array_equal(result > 0, mask > 0)


if __name__ == "__main__":
    unittest.main()
