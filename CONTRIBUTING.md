# Contributing

Put ideas and questions in Discussions. Put bugs in Issues. Before a large change, start a discussion.

## Code

- Put one change in each pull request.
- Change the files in `source/src` and `server`.
- The build generates `index.html`, `voice.js`, `sky/`, `sfx/` and `server/sim.mjs`. Keep them out of commits.
- Do the tests for the part that you changed. For example, do `node test/sim.test.mjs` in `source`.
- Before the server tests, do `npm install` in `server`.
- The project accepts code with the GPL-3.0-or-later license.

## Landscapes

- Make a full 360-degree panorama. The proportion is 4:1 and the size is 16384 x 4096.
- Make sure that the left edge and the right edge join.
- Add a link to the full-size picture in the discussion or the pull request.
- Do not commit the initial picture.

To see the landscape in the game:

1. Install Python with numpy, Pillow and scipy.
2. Do this command:

   ```
   python tools/backdrop/pack.py <picture> <name> <sun position 0..1> <horizon height 0..1>
   ```

3. Add the name to `skies` of a planet in `source/src/sim/track.js`.
4. Do the build.

## Music

- Use `.mp3` or `.ogg` files.
- The style is rock or metal. Vocals are not necessary.
- Use your melody, or a melody in the public domain.
- Do not send covers of songs that have copyright.

## Voices

- Send the full set: 17 names in `names/` and 26 lines in `lines/`.
- Do not change the file names.
- The words are in [docs/voices.md](docs/voices.md).
- Use MP3, mono, 48 kHz.
- Do not include music or echo. Do not include long silence at the start and at the end.
- Use your voice or a synthetic voice.
- Do not copy the voice of a person who did not give permission.

## Rights

- Pictures, music and voices must have the CC BY 4.0 license or the CC0 license.
- Tell us who made them and how.
- Add a line to [CREDITS.md](CREDITS.md).
- Send only the material for which you have the rights.
