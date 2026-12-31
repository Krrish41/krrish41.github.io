# krrish41.github.io

My portfolio: https://krrish41.github.io/. The projects have short recordings, with a list of the steps next to each one. The step that is playing is marked, and a click on a step jumps there.

![The home page with the recording of Space Cargo Runner](docs/home.png)

The pages are plain HTML and CSS with one small script. They work without JavaScript, load a recording only when it comes into view, and play nothing by themselves if the visitor prefers less motion or saves data.

## Run it

You need Node.js 22 or newer.

```bash
npm ci
npm run build
npm run serve
```

The site is then at http://localhost:5370/.

## Change something

The projects are in `content/projects.mjs`, the longer reports in the HTML files beside it. `npm run build` puts everything into `dist/`.

## Record a project

A recording is a script in `recordings/`: the address of the live page and a few steps, each with the sentence that stands in the list. This needs Microsoft Edge and [ffmpeg](https://ffmpeg.org/).

```bash
npm run record -- chameleonshell --rehearse
npm run record -- chameleonshell
node scripts/encode.mjs chameleonshell
```

The first line only checks that every step still works. The second one records, the third one makes an MP4, a WebM and the still picture. Set `BROWSER_CHANNEL=chrome` to use Chrome.

The recordings show the real live pages. ChameleonShell and the BDS vault are opened once before the recording starts, so their first loading time is not in it. In Space Cargo Runner a script steers the ship, and requests to the game's server are held back, so that a recording creates no pilot and no score there. Provenance Protocol is shown with a test wallet that has no money and signs nothing.

## Tests

`npm test` checks the links inside the site, the length and size of the recordings, and the pages in a real browser from 360 to 1920 pixels. GitHub Actions runs it on every push and publishes only if it passes.

## License

The code is under the [MIT License](LICENSE). My portrait, the texts about me and the recordings are not. The typeface is Overpass, under the [SIL Open Font License](site/fonts/overpass-license.txt).
