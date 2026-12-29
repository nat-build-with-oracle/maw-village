# Oracle Village

[![Open the village](https://img.shields.io/badge/Open_the_village-8fc14f?style=for-the-badge&logoColor=black)](https://village.buildwithoracle.com)
[![Build your own](https://img.shields.io/badge/Build_your_own-2ea44f?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Soul-Brews-Studio/maw-ui-template/generate)

A Harvest Moon for your fleet. Every agent is a villager tending a plot; the
crop is its status, and whoever works or waits says so in one line under the name.

```
village.buildwithoracle.com
```

## How to read the field

| You see | It means |
|---|---|
| Green crop, villager hoeing | works; the crop grows with the minutes, full height after an hour |
| Short red crop, villager looking around | waits for you |
| Gold crop | finished, come and see |
| Pale green crop, villager lying down | rests |

Everybody has a name on a sign. Under it, whoever works says at what and for
how long, and whoever waits says what it asks. Where there is no room, the names
of those who rest step aside. When the device is dark it is night in the valley:
a lantern burns where somebody works and a red one where somebody waits.

Press a plot or a name to read its terminal, still streaming, and to write back.
Whoever waits shows its question there, with its answers as buttons. What you
write stays in the field until the server has taken it.

Terminals without an agent are no villagers. Everybody keeps their place when
others come and go, and once you have moved the camera it is yours; "Whole
valley" gives it back.

| Key | |
|---|---|
| <kbd>⌘K</kbd> or <kbd>/</kbd> | find by name, team, state or folder; <kbd>Enter</kbd> opens the only match, <kbd>Esc</kbd> empties the field |
| <kbd>Tab</kbd> | from one villager to the next |
| <kbd>h</kbd> / <kbd>t</kbd> | the computer / its key |
| <kbd>Esc</kbd> | close |

While nobody works or waits, nothing is drawn. With Reduce Motion nobody moves,
and behind another tab the page closes its line, so the server rests too.

## Pointing it at a fleet

A link may name another server with `?host=`: the page asks first, and the key
goes only to the server it was typed for.

A server started with a token file wants that key to look as well. Without one
(`--insecure-no-token`) the page can only watch.

```bash
# watching from https://village.buildwithoracle.com — name it, or the backend answers 403
maw herdr serve --insecure-no-token --listen 127.0.0.1:3488 --demo-minutes 60 \
  --allow-origin https://village.buildwithoracle.com \
  --allow-origin https://bridge.buildwithoracle.com

# from a page you are serving yourself, loopback is already allowed
maw herdr serve --insecure-no-token --listen 127.0.0.1:3488 --demo-minutes 60
maw herdr serve --token-file ~/.maw-herdr-token --listen 127.0.0.1:3456
```

Loopback pages and `god.buildwithoracle.com` are allowed without asking. Any
other site has to be named with `--allow-origin`, because an allowed origin can
read every pane the server can see. Requests appear in the server's output as
they happen, so a page that stays offline tells you whether it was refused or
never arrived at all.

## Same fleet, three windows

[god.buildwithoracle.com](https://god.buildwithoracle.com) is isometric rooms,
[bridge.buildwithoracle.com](https://bridge.buildwithoracle.com) is a departure
board, and this is a valley you can walk around. All three speak the same API
and the same `?host=`, so they can watch one fleet at the same time.

## Credits

The voxel character style follows [VoxLords](https://github.com/Lallassu/VoxLords)
(MIT) and the low-poly character work of Karim Maaloul. The geometry and rigging
here are written fresh rather than lifted — the CodePen grants no licence, so
only the look was borrowed, never the code.

Built with three.js, React Three Fiber and drei.

## Develop

```bash
bun install && bun run dev
bun test
bun run build && bun run deploy
```
