# krrish41.github.io

My portfolio: https://krrish41.github.io/. You ride along a wet road at night, and my projects play on screens beside it. When the sun is up, the road goes on as a road on a map, past the other projects.

![The first view: my name behind the hills, a wet road and the light of a bicycle lamp](docs/home.jpg)

## How it is made

The pages are plain HTML and CSS with a few small scripts, no framework and nothing from other servers.

- **The ride** is a row of pictures, rendered before in Blender. Scrolling chooses the picture, and each recording is a normal `<video>` that is bent onto its screen. How the road is made stands in [ride/README.md](ride/README.md).
- **The lamp** follows the mouse or the finger. It is drawn over the picture on a canvas and also lights the name in the sky.
- **The map** measures where pictures and texts stand and lays the road between them, so it fits every window. The hills are drawn by `ride/relief.py`.
- **Without the ride** everything is still there. Visitors who prefer less motion, save data or have a slow connection see one still picture for each project, and a recording starts only when they press play. Without JavaScript, or in a very small window, the page is a simple list with the normal controls of the browser.

A recording is loaded when it comes near and plays only while it is in view.

## Run it

You need Node.js 22 or newer.

```bash
npm ci
npm run build
npm run serve
```

The site is then at http://localhost:5370/.

## Change something

The projects are in `content/projects.mjs`, the longer reports in the HTML files beside it. `content/moved.mjs` lists the sites that no longer live on GitHub Pages, and their old addresses lead to the new ones. `npm run build` puts everything into `dist/`. After a change of the first view, `node scripts/pictures.mjs` makes the pictures for shared links again.

## Record a project

A recording is a script in `recordings/`: an address and a few steps, each with the sentence that stands beside or below the video. This needs Microsoft Edge and [ffmpeg](https://ffmpeg.org/).

```bash
npm run record -- chameleonshell --rehearse
npm run record -- chameleonshell
node scripts/encode.mjs chameleonshell
```

The first line only checks that every step still works. The second one records, the third one makes an MP4, a WebM if it is smaller, and the still picture. It also saves `.frames/chameleonshell-sheet.jpg` with one picture per second, to look for anything that should not be in the video. Set `BROWSER_CHANNEL=chrome` to use Chrome.

A recording shows the real program, either the public page or the same program on my computer with sample data. If it is the second, the `note` in the recording says so, and the note stands on the page. Requests that would write to a live server can be held back with `hold`. Wallets in the recordings are made for the test. A project that has no recording yet shows only a still picture, `site/videos/<id>.webp`.

## Tests

`npm test` checks the links inside the site, the length and size of the recordings, and the pages in a real browser from 360 to 1920 pixels: that screen, text and buttons never cover each other in the ride, that the road never runs through a text, and that the keyboard reaches everything. GitHub Actions runs it on every push and publishes only if it passes.

## License

The code is under the [MIT License](LICENSE). My portrait, the texts about me and the recordings are not. The typeface is Overpass, under the [SIL Open Font License](site/fonts/overpass-license.txt).
