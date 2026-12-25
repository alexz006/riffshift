# RIFFSHIFT

RIFFSHIFT is a combat racing game. It operates in a browser with WebGPU.

**Play: https://riffshift.wasd.fly**

**Video: https://youtu.be/3V9nrB10BGI**

![RIFFSHIFT](og.webp)

The game has these functions:

- Campaign: six planets, a car shop, upgrades and bosses.
- Single race.
- Online multiplayer: Quick Race and private rooms.
- Phones and tablets: touch controls.
- Gamepad: you can change the function of each button in Options.

The code makes the tracks, the cars, the visual effects and the engine sounds. The game loads the landscapes, portraits, loading screen, voices, combat sounds, music and fonts from files.

## Screenshots

<p><img src="screenshots/01-khemvii-duel.webp" alt="Two cars side by side on KhemVII" width="49%"> <img src="screenshots/02-drakonix-bend.webp" alt="A bend on Drakonix" width="49%"></p>
<p><img src="screenshots/03-fogmire-moonrise.webp" alt="The start line on Fogmire" width="32.5%"> <img src="screenshots/04-neomojara-crossfire.webp" alt="Laser fire on NeoMojara" width="32.5%"> <img src="screenshots/08-nhx-grid.webp" alt="Four cars on NHX" width="32.5%"></p>
<p><img src="screenshots/05-nhx-leap.webp" alt="A jump on NHX" width="32.5%"> <img src="screenshots/06-infernox-boost.webp" alt="A group of cars on Infernox" width="32.5%"> <img src="screenshots/07-khemvii-stallion.webp" alt="The Stallion on KhemVII" width="32.5%"></p>

## Build

Node.js 22.24 or a newer version is necessary.

1. Do these commands:

   ```
   cd source
   npm install
   npm run build
   ```

2. Open `index.html` in a browser that has WebGPU.

A server is not necessary for the campaign and the single race.

## Size

These are the sizes of the files after the build.

| Part | Files | Size |
| --- | --- | --- |
| The game: `index.html` | 1 | 0.76 MB (0.30 MB with gzip) |
| Voices: `voice.js` | 1 | 1.2 MB |
| Sound effects: `sfx/standard.js` | 1 | 0.56 MB |
| `smaa.js`, `upscale.js`, `sw.js`, `manifest.json` | 4 | 0.03 MB |
| Images, fonts and icons | 10 | 0.9 MB |
| Scenery: `sky/` | 56 | 48.4 MB |
| `lines/` and `names/` | 43 | 0.9 MB |
| All | 116 | 52.7 MB |

The browser gets the scenery of one planet when a race on that planet starts. Thus a player does not download all of `sky/` at the start.

Music is not in this table. Your files in `mp3/` add their own size.

## Multiplayer on your computer

1. Do the build.
2. Do these commands:

   ```
   cd server
   npm install
   npm run stand
   ```

3. Open http://127.0.0.1:18990/index.html.

For the server data, refer to [server/README.md](server/README.md).

## Put the game on a site

The site must use HTTPS.

1. Set your address in the `og:` tags of `source/template.html`.
2. Do the build.
3. Upload these files and folders from the root of the repository. Do not change the folder structure.

   ```
   index.html
   voice.js  smaa.js  upscale.js
   sw.js  manifest.json
   faces.webp  loading.webp  og.webp
   rubik.woff2  teko.woff2
   favicon.svg  icon-180.png  icon-192.png  icon-512.png  icon-mask-512.png
   sky/  lines/  names/  sfx/standard.js
   mp3/            (if you added music)
   ```

Do not upload `source/`, `server/` and `node_modules/`. Other files are not necessary.

These files are sufficient for the campaign and the single race. For multiplayer, the race server is also necessary.

1. Do these commands:

   ```
   cd server
   docker build -t riffshift-server .
   docker run -d --restart unless-stopped -p 127.0.0.1:8790:8790 -v riffshift:/data -e ORIGINS=https://your.site riffshift-server
   ```

2. Set the site to send `/ws` (WebSocket) and `/me` to port 8790.
3. Set the site to send the address of the player in `X-Real-IP`.

These commands start the server without WebRTC. All race data then goes through WebSocket. To set WebRTC, which is better when packets are lost, refer to [server/README.md](server/README.md#service-and-container).

Build the page and the server at the same time. Update them at the same time. They must come from the same build.

If you publish a changed version, the GPL tells you to give the source code to its players.

## Music

The repository does not contain music.

1. Put your `.mp3`, `.ogg` or `.m4a` files into `mp3/`.
2. Do the build again.

## Contributing

You can send ideas, corrections, landscapes, music and voices. Refer to [CONTRIBUTING.md](CONTRIBUTING.md).

## License

The code has the [GPL-3.0-or-later](LICENSE) license. A part of the code comes from [rrr3d](https://github.com/q4a/rrr3d). [NOTICE.md](NOTICE.md) gives a list of the changes.

Copies and changed versions must keep the author line in the Credits of the game. Refer to [NOTICE.md](NOTICE.md#attribution).

For the other files, refer to [CREDITS.md](CREDITS.md).
