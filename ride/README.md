# The night ride

The start page scrolls along a wet road at night. The pictures of that road are rendered here, before the site is built. The browser only shows them and lays the recordings onto the screens.

| File | What it does |
| :--- | :--- |
| `route.py` | Where the road runs, where the screens stand, and place, direction and lens of the camera in each frame |
| `materials.py` | Asphalt with puddles, grass, reflectors, screens, haze and sky |
| `scene.py` | Builds everything in Blender and renders the frames with Cycles |
| `encode.py` | Makes WebP pictures and `manifest.json` out of the frames |
| `extras.py` | Masks of the sky for the first frames, so that a title can stand behind the hills, and a still picture of the road in the morning |
| `check_corners.py` | Compares the corners in `manifest.json` with rendered pixels |

Everything in the scene is made by this code. There are no bought models and no photos. The road is invented.

## Run it

You need Blender 5.3 as a Python package (`pip install bpy==5.3.1 pillow`, Python 3.13) and an NVIDIA card with OptiX.

```text
python scene.py --shot wide --out frames/wide
python scene.py --shot tall --out frames/tall
python encode.py --wide frames/wide --tall frames/tall --out ../site/ride
python extras.py --out frames/extras masks
python extras.py --out frames/extras morning
```

`encode.py` also lets the last frames run into the background color of the page, and saves the first frame of each set as a poster. It lowers the quality until the wide set has at most 7 MB and the tall one at most 2.5 MB.

Frames that exist are skipped, so an interrupted run goes on where it stopped. For a quick look, use fewer pixels and samples: `--frames 40-60:5 --width 960 --samples 64`.

## How recording and picture fit together

The screens are black in the frames. For every frame, `manifest.json` holds the four corners of each lit screen in pixels: top left, top right, bottom right, bottom left. The page bends the `<video>` into that shape. A recording can change without rendering again.

The light on the road comes from 8 x 5 mean colors of the still picture in `site/videos/`. If a recording gets quite different colors, render the frames again.

`check_corners.py` renders the screens white and everything else black, measures the edges and stops with an error if one is more than a pixel off or if something stands in front of a screen.
