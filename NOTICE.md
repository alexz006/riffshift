# Notice

RIFFSHIFT, Copyright (C) 2026 alexz006. Licensed under GPL-3.0-or-later, without any warranty. Full text: [LICENSE](LICENSE).

## Attribution

Additional term under section 7(b) of the GPL, version 3. It covers the material by alexz006, not the parts taken from rrr3d or the other code listed below.

Every copy of the game, changed or not, must keep this author attribution in the Credits panel of the game, where players can see it:

> RIFFSHIFT by alexz006, https://github.com/alexz006/riffshift

A changed version says "Based on RIFFSHIFT by alexz006" with the same address.

## rrr3d

Parts of the game are a modified port of [rrr3d](https://github.com/q4a/rrr3d) (Rock N Roll Racing Remake Project, Motor Rock), licensed under GPLv3. Ported from commit `13785ec`. Modified in December 2026.

Taken from rrr3d:

- car physics: engine, gearbox, wheels, steering, jumps, wall contacts
- computer drivers
- weapons, mines, road items
- track tiles and rules for laps and respawns
- car, weapon and upgrade numbers, prizes

Changed:

- rewritten from C++ to JavaScript with a fixed time step
- new WebGPU renderer, car models and effects
- generated tracks in place of the original ones
- new car contacts, handling limits, difficulty levels and balance
- added network play with a race server and client prediction
- new names, portraits, voices, menus and sound

Comments with `rrr3d` in `source/src` mark the ported places. No rrr3d models, textures, sounds or music are included.

## Other code

- `smaa.js`: SMAA, its license is in the file
- `upscale.js`: EASU and RCAS shaders, the license is in the file
