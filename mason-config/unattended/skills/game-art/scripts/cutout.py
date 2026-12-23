"""Separate a subject from a plain background, for image-to-mesh input.

Usage: python cutout.py <in.png> <out-rgb.png> <out-mask.png> [tolerance]

Uses the image's own alpha when it has one. Otherwise it floods inward from the
border over pixels close to the border's median color, and over soft shadows:
smooth, darker areas of the same hue. The subject has to sit on a plain light
background and must not touch the edge of the image.
"""
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

src, out_rgb, out_mask = sys.argv[1:4]
tolerance = float(sys.argv[4]) if len(sys.argv) > 4 else 28.0

image = Image.open(src).convert("RGBA")
pixels = np.asarray(image).astype(np.float32)
rgb, alpha = pixels[..., :3], pixels[..., 3]

if alpha.min() < 250:
    mask = alpha > 127
else:
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    background = np.median(border, axis=0)
    close = np.linalg.norm(rgb - background, axis=-1) < tolerance
    light = rgb.mean(axis=-1)
    smooth = ndimage.gaussian_gradient_magnitude(light, 1.5) < 3.0
    tint = (rgb - light[..., None]) - (background - background.mean())
    darker = light > background.mean() * 0.45
    close |= smooth & darker & (np.linalg.norm(tint, axis=-1) < tolerance * 1.5)
    labels, _ = ndimage.label(close)
    edge = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    mask = ~np.isin(labels, edge[edge > 0])
    mask = ndimage.binary_opening(mask, iterations=2)
    parts, count = ndimage.label(mask)
    if count > 1:
        sizes = ndimage.sum(mask, parts, range(1, count + 1))
        mask = np.isin(parts, 1 + np.flatnonzero(sizes >= sizes.max() * 0.02))

coverage = float(mask.mean())
touching = bool(mask[0].any() or mask[-1].any() or mask[:, 0].any() or mask[:, -1].any())
print(f"subject covers {coverage:.0%} of the image, touches the edge: {touching}")
if touching or not 0.03 < coverage < 0.9:
    sys.exit("cutout failed: use one whole subject, away from the edges, on a plain light background")

Image.fromarray(rgb.astype(np.uint8)).save(out_rgb)
Image.fromarray((mask * 255).astype(np.uint8)).save(out_mask)
