"""The hills on the map below the ride: soft shading in the colors of the page, lit by a low sun on the upper right.

python relief.py <file.webp>    The site uses site/images/relief.webp.

The picture can be repeated in both directions. The ground is random, it shows no real place.
"""
import sys

import numpy as np
from PIL import Image

PAGE = np.array([0xDF, 0xE8, 0xF6], float)
LIT = np.array([0xF4, 0xF7, 0xFD], float)
SHADE = np.array([0xC0, 0xCF, 0xEA], float)
WIDTH, HEIGHT = 1000, 1500
WIDEST = 520  # pixels from one ridge to the next
SUN = np.array([-0.55, 0.62, 0.56])  # up the page, to the right, above the ground


def noise(seed, widest, falloff):
    """Random waves in all directions, the long ones higher. They fit the picture, so it goes on without a seam."""
    waves = np.fft.rfft2(np.random.default_rng(seed).normal(size=(HEIGHT, WIDTH)))
    length = np.hypot(*np.meshgrid(np.fft.fftfreq(HEIGHT), np.fft.rfftfreq(WIDTH), indexing="ij")) * widest
    result = np.fft.irfft2(waves / (1 + length ** 2) ** (falloff / 2) * (length > 0.3), (HEIGHT, WIDTH))
    return result / result.std()


# Zero lines of the noise become ridges. Small ridges lie on the large ones and leave the valleys flat.
large = np.exp(-np.abs(noise(4, WIDEST, 3.4)) * 1.3)
small = np.exp(-np.abs(noise(9, WIDEST / 4, 3.2)) * 1.1)
land = 95 * large + 26 * small * large
down, right = (np.gradient(np.pad(land, 1, mode="wrap"), axis=axis)[1:-1, 1:-1] for axis in (0, 1))
sun = SUN / np.linalg.norm(SUN)
light = (sun[2] - sun[0] * down - sun[1] * right) / np.sqrt(down ** 2 + right ** 2 + 1) - sun[2]  # 0 on flat ground
light = np.tanh(light * 1.7)[..., None]
grain = np.random.default_rng(1).normal(0, 0.8, (HEIGHT, WIDTH, 1))  # hides the steps between neighboring colors
picture = PAGE + np.where(light > 0, light * (LIT - PAGE), -light * (SHADE - PAGE)) + grain
Image.fromarray(np.clip(picture, 0, 255).round().astype("uint8")).save(sys.argv[1], quality=62, method=6)
