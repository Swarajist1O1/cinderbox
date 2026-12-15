# Cinderbox

A tiny falling-sand alchemy sandbox. Pour sand, water, lava, fire, acid, oil, gunpowder and more into a
procedurally generated world and watch them react.

Everything runs in the browser. There's no build step: open `index.html`.

## Features

- 20 materials that react with each other: lava cools into stone in water, acid eats through sand,
  plants spread through water, seeds grow into flowers, and gunpowder detonates in chain reactions
  that throw debris.
- Seeded worlds built procedurally: 9 landform styles, 3 climates, caves, buried caches, seas and lakes,
  and features such as volcanoes, trees, ruins, floating islands and springs. The same seed always builds
  the same world, so you can share a world by sharing its seed.
- **Fills any screen, at any detail.** A new world matches the window's shape and is sized so each cell is
  about 4 screen pixels (160 to 256 rows), so big screens get finer grain instead of bigger blocks. Terrain,
  trees, explosions and the brush all scale with it, so a world keeps its shape at any detail. Seed links
  include the size (`#seed=abc&w=395&h=255`) so they rebuild the exact same world on any screen.
- **Multiplayer for up to 4 players.** One player hosts a room and the others join with a 5-letter code or
  an invite link. Everyone paints in the same world at the same time and sees each other's cursors.

## Controls

| Key | Action |
| --- | --- |
| `1`–`0`, `q` `w` `e` `r` `t` `y` | pick a material |
| drag / right-drag | paint / erase |
| `[` `]` | brush size |
| `space` | pause |
| `n` | new random world |
| `c` | clear |
| `m` | mute |

## Multiplayer: how it works

- **Peer-to-peer, no game server.** Browsers connect directly over WebRTC using [PeerJS](https://peerjs.com).
  PeerJS's free public server is used only to introduce players to each other.
- **Host-driven lockstep.** The host runs the world at 60 ticks/s. Every player's edits go to the host,
  which applies them at the start of a tick and broadcasts that tick's list of edits. Each client replays the
  same edits and steps on its own copy of the world.
- **Bandwidth.** The simulation is fully deterministic (one seeded PRNG, and no browser-dependent maths
  inside the sim), so roughly 10 KB/s travels per player. The full world is sent only when someone joins
  or a new world starts.
- **Drift check.** Every 90 ticks the host sends a hash of its world. A client whose copy has drifted
  automatically gets a fresh snapshot.
- **The host's tab runs the room.** If the host closes it, the room ends and everyone keeps playing solo
  in the current world. Switching to another tab is fine: a background worker keeps the world ticking.
- **Who controls what.** Only the host can pause. Anyone can paint, clear or start a new world.
- **World shape.** The room uses the host's world size. Players with other screen shapes see it scaled to fit.

**Known limitation:** without a TURN relay server, some strict networks (certain offices, schools or
mobile carriers) can't make direct peer-to-peer connections. Most home networks work.

## Hosting

The game is a static site (`index.html` plus the `vendor/` folder: PeerJS and the Pixelify Sans font). Upload it to any static host or
game platform.

- **itch.io:** zip `index.html` and the `vendor/` folder, create a project with *Kind of project: HTML*,
  upload the zip, and tick *This file will be played in the browser*. A viewport of 1100 × 860 fits well.
  Inside itch's frame the invite button copies the room code instead of a link.
- **Netlify Drop, GitHub Pages and similar hosts:** upload the folder as-is. Invite links (`#room=CODE`)
  and seed links (`#seed=...`) work there.

```sh
zip -r cinderbox.zip index.html vendor
```

## Credits

- [PeerJS](https://peerjs.com) (MIT), `vendor/peerjs.min.js`.
- [Pixelify Sans](https://github.com/eifetx/Pixelify-Sans) by the Pixelify Sans Project Authors, SIL Open Font License 1.1 (`vendor/fonts/`).
