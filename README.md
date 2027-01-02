# krrish41.github.io

My portfolio: https://krrish41.github.io/. You ride along a wet road at night, and my projects play on screens beside it. When the sun is up, the road goes on as a road on a map, past the other projects. At its end stands one more screen, and there you can write to me.

![The first view: my name in the sky above the hills, a wet road and the light of a bicycle lamp](docs/home.jpg)

## How it is made

The pages are plain HTML and CSS with a few small scripts, no framework and nothing from other servers.

- **The ride** is a row of pictures, rendered before in Blender. They come as short pieces of video, and the page decodes them itself (WebCodecs), so it can show any picture at any time, also backwards. Browsers without that get every tenth picture as a file. How the road is made stands in [ride/README.md](ride/README.md).
- **The camera** has its own way of following the scroll bar, which works as always. Nearly half of the way to a project it moves only as far as the visitor scrolls. Then it rides on alone to the screen and stays there, and more scrolling lets it go (`site/way.js`). The way back works the same. Whoever scrolls faster than it rides is not kept waiting: the last picture of a way, which is small and loads early, fades in. Each recording is a normal `<video>` that is bent onto its screen. A click on a screen that is still far away is the quick way there.
- **The last screen** is a real form, bent in the same way. What you write opens in your mail program, the page sends nothing itself.
- **The lamp** follows the mouse or the finger. It is drawn over the picture on a canvas and also lights the name in the sky.
- **Grass and leaves** move where the camera stands: a light wind, and whatever the mouse or a finger touches. A shader (WebGL 2) bends the picture, and a second one from Blender tells it what is loose and what is near (`site/breeze.js`). Without a graphics card the picture stands still.
- **The map** measures where pictures and texts stand and lays the road between them, so it fits every window. The hills are drawn by `ride/relief.py`.
- **Without the ride** everything is still there. Visitors who prefer less motion, save data or have a slow connection see one still picture for each project, and a recording starts only when they press play. Without JavaScript, or in a very small window, the page is a simple list with the normal controls of the browser.

A recording is loaded when it comes near and plays by itself, without sound, while it is in view. At most four play at the same time, two on a phone.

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

A recording shows the real program, either the public page or the same program on my computer with sample data. What is in the `note` of a recording stands beside it on the page. Two were recorded on my computer and have no note there:

- **Space Cargo Runner:** the real game on a local server, with sample pilots and a sample wallet. A small script steers, and the middle of the run is skipped.
- **Provenance Protocol:** the real marketplace with a private chain, a test wallet and copies of the nine real pieces. My own seal and the purchase are samples, and the loading is cut out.

Requests that would write to a live server can be held back with `hold`. Wallets in the recordings are made for the test. A project that has no recording yet shows only a still picture, `site/videos/<id>.webp`.

## Tests

`npm test` checks the links inside the site, the length and size of the recordings, and the pages in a real browser from 360 to 1920 pixels: that the ride catches the visitor at each project and lets him go again, that every recording plays by itself when it comes into view, that screen, text and buttons never cover each other, that the road never runs through a text, that whoever comes back to the top sees the name again, that no line shows where the ride ends and the map begins, at any speed, that fast scrolling never leads to an empty last screen, that the last screen stays above the keyboard of a phone, and that the keyboard reaches everything. GitHub Actions runs it on every push and publishes only if it passes.

## License

The code is under the [MIT License](LICENSE). My portrait, the texts about me and the recordings are not. The typeface is Overpass, under the [SIL Open Font License](site/fonts/overpass-license.txt).
