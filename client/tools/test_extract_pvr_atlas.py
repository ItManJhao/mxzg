"""星盘 PVR 回归。用已知像素合成最小 CCZ，独立检查通道、旋转、原点和透明度。"""
from pathlib import Path
import struct
import tempfile
import unittest
import zlib

from PIL import Image
from extract_pvr_atlas import load_ccz_pvr, slice_frames


def decode(pixels, flags=0x10, bpp=16):
    header = struct.pack("<13I", 52, 2, 2, 0, flags, len(pixels), bpp,
                         0xf000, 0x0f00, 0x00f0, 0x000f, 0x21525650, 1)
    raw = header + pixels
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "tile.pvr.ccz"
        path.write_bytes(struct.pack(">4sHHII", b"CCZ!", 0, 2, 0, len(raw)) + zlib.compress(raw))
        return load_ccz_pvr(path)


class PvrAtlasTest(unittest.TestCase):
    def test_rgba4444_rotated_frame_and_padded_offset(self):
        tile = decode(struct.pack("<4H", 0x1238, 0xfff0, 0xf50f, 0x0000))
        self.assertEqual(tile.getpixel((0, 0)), (17, 34, 51, 136))
        self.assertEqual(tile.getpixel((1, 0)), (255, 255, 255, 0))
        frame = {"textureRect": "{{0,0},{2,1}}", "textureRotated": True,
                 "spriteOffset": "{0.5,0.5}", "spriteSourceSize": "{5,4}"}
        with tempfile.TemporaryDirectory() as folder:
            slice_frames(tile, {"icon.png": frame}, Path(folder), "", pad_source=True)
            with Image.open(Path(folder) / "icon.png") as icon:
                self.assertEqual(icon.size, (5, 4))
                self.assertEqual(icon.getbbox(), (2, 1, 4, 2))
                self.assertEqual(icon.getpixel((2, 1)), (17, 34, 51, 136))
                self.assertEqual(icon.getpixel((3, 1)), (255, 85, 0, 255))

    def test_rgba8888_flip_and_unknown_format(self):
        image = decode(bytes(range(16)), 0x10012, 32)
        self.assertEqual(image.getpixel((0, 0)), (8, 9, 10, 11))
        with self.assertRaisesRegex(ValueError, "unsupported pixfmt"):
            decode(bytes(8), 0x11)


if __name__ == "__main__":
    unittest.main()
