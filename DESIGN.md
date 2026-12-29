# Oracle Village — design

## World
Broad daylight in a farming valley. god is a dark room and Bridge is a dark
board, so this one is deliberately the opposite: somewhere you would want to
stand, not a console you monitor. When the device is dark, the same valley at
night: lights only where somebody works (warm) or waits (red).

## The one mapping
Status is the crop, and nothing else has to be learned:

| status | crop | villager |
|---|---|---|
| working | green, grows from a sprout to full height in an hour | hoeing, body dipping into each swing |
| blocked | short, red, wilted | upright, arms out, looking around |
| idle | sprouted, pale green | lying on the ground |
| done | gold | lying on the ground |

## Names
Lettered by the page (`world/Names.tsx`), not by the scene: real buttons, for
Tab and screen readers too. None lies over another. Room goes first to whoever is looked at,
then who waits, who works, who has just finished; the rest step aside.

One line under the name says what somebody does, never the footer of a terminal.
The server streams at most sixteen previews, so they go to those who wait and
then to those who work. A mouse passing by asks for nothing.

## Rest
Pictures are drawn on demand. Movement means work or a question, at eight
pictures a second; otherwise the field stands still. Boxes that never move
against each other are one mesh (`world/bodies.ts`). One part that fails stays
out by itself (`world/Part.tsx`).

## Characters
Voxel, every part a box, nothing smoothed, chunky proportions. Each villager is
rigged with real joints — hips, shoulders, neck — because a capsule cannot show
the difference between hoeing and sleeping, and that difference is the whole
interface. Hat colour is the engine: claude, codex, gemini and the rest each get
their own, with a deterministic fallback so an unknown engine still reads.

## Palette
Sky `#bfe3f0`, grass `#8fc14f`, soil `#8d6248`, paper `#fdf6e6`, wood `#a9754a`.
Crops: working `#5fbf4a`, blocked `#e05b3c`, idle `#9fd17a`, done `#f0c24b`.

## Camera
Never tumbling past the horizon — a village has an up. It fits the valley into
the free part of the window, whatever its shape, until the person moves it; from
then on it is theirs. A search flies there and back again.

## Type
Silkscreen for the few words of the header and the legend, JetBrains Mono for anything
a terminal produced, the letters of the system for names and sentences (Thai reads
well in them). Nothing below 12 px.
