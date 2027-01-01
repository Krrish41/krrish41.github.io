# The night ride

The start page scrolls along a wet road at night. The pictures of that road are rendered here, before the site is built. The browser only shows them and lays the recordings onto the screens. A second, short way leads from high above the map down to the last screen, on which visitors write.

| File | What it does |
| :--- | :--- |
| `route.py` | Where the road runs, where the screens stand, and place, direction and lens of the camera in each frame |
| `materials.py` | Asphalt with puddles, grass, reflectors, screens, haze and sky |
| `scene.py` | Builds everything in Blender and renders the frames with Cycles |
| `encode.py` | Makes the film, the single pictures and `manifest.json` out of the frames |
| `film.py` | Writes frames as short pieces of AV1 and H.264 in which every picture can be reached quickly |
| `extras.py` | Masks of the sky for the first frames, so that a title can stand behind the hills, and maps that tell where grass and leaves can move |
| `check_corners.py` | Compares the corners in `manifest.json` with rendered pixels |

Everything in the scene is made by this code. There are no bought models and no photos. The road is invented.

## Run it

You need Blender 5.3 as a Python package (`pip install bpy==5.3.1 pillow`, Python 3.13) and an NVIDIA card with OptiX.

```text
python scene.py --shot wide --out frames/wide
python scene.py --shot tall --out frames/tall
python scene.py --shot wide --part letter --out frames/contact-wide
python scene.py --shot tall --part letter --out frames/contact-tall
python extras.py --out frames/extras masks
python extras.py --out frames/extras bend
python encode.py --out ../site/ride wide=frames/wide tall=frames/tall contact-wide=frames/contact-wide contact-tall=frames/contact-tall
```

`encode.py` needs [ffmpeg](https://ffmpeg.org/) with SVT-AV1 and x264. It also lets the last frames of the ride run into the background color of the page, gives the way to the last screen the colors of a cold morning with a warm sun, and saves the first frame as a poster in two sizes. A piece of the film holds twelve pictures and its first one stands alone, so the page reaches any picture after at most twelve steps. With `--every 2` the film gets only every second frame, and the stops. Where the camera stands, a single picture with more detail takes over, from `frames/still-wide` and so on if these folders exist.

At the same places grass and leaves can move. For that, `encode.py` looks for `frames/bend-wide/0000.png` and so on, in the size of the frames: red is how far a point of the grass is above its root, green the same for leaves and thin twigs, blue how near it is. Anything that stands still is black. It becomes `bend-0000.webp`, and `site/breeze.js` reads it.

Frames that exist are skipped, so an interrupted run goes on where it stopped. For a quick look, use fewer pixels and samples: `--frames 40-60:5 --width 960 --samples 16`.

## How recording and picture fit together

The screens are black in the frames. For every frame, `manifest.json` holds the four corners of each lit screen in pixels: top left, top right, bottom right, bottom left. The page bends the `<video>` into that shape. A recording can change without rendering again.

The light on the road comes from 8 x 5 mean colors of the still picture in `site/videos/`. If a recording gets quite different colors, render the frames again. `--stills` takes the pictures from another folder, so that they stay the same during a long render.

`check_corners.py` renders the screens white and everything else black, measures the edges and stops with an error if one is more than a pixel off or if something stands in front of a screen.
